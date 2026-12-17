import { createServerFn } from "@tanstack/react-start";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const ADMIN_EMAIL = "admin@pos.local";

const profileSchema = z.object({
  display_name: z.string().trim().max(100).optional().nullable(),
  business_name: z.string().trim().max(150).optional().nullable(),
  tax_id: z.string().trim().max(50).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  postal_code: z.string().trim().max(20).optional().nullable(),
});

function matches(input: string, expected: string) {
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

async function assertAdmin(ctx: { supabase: any; userId: string }) {
  const { data, error } = await ctx.supabase.rpc("has_role", {
    _user_id: ctx.userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("Forbidden");
}

/** Password gate for the hidden admin area. Provisions the admin account on first use. */
export const adminGate = createServerFn({ method: "POST" })
  .inputValidator((d: { password: string }) => z.object({ password: z.string().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const expected = process.env["ADMIN_PASSWORD"];
    if (!expected || !matches(data.password, expected)) {
      return { ok: false as const };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: list } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    let admin = list?.users.find((u) => u.email === ADMIN_EMAIL) ?? null;

    if (!admin) {
      const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
        email: ADMIN_EMAIL,
        password: data.password,
        email_confirm: true,
        user_metadata: { display_name: "Administrador", business_name: "Administración" },
      });
      if (error) throw error;
      admin = created.user;
    } else {
      await supabaseAdmin.auth.admin.updateUserById(admin.id, { password: data.password });
    }

    await (supabaseAdmin as any)
      .from("user_roles")
      .upsert({ user_id: admin!.id, role: "admin" }, { onConflict: "user_id,role" });

    return { ok: true as const, email: ADMIN_EMAIL };
  });

export const listUsers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: list, error } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 1000,
    });
    if (error) throw error;
    const { data: profiles } = await (supabaseAdmin as any).from("profiles").select("*");
    const byId = new Map<string, any>((profiles ?? []).map((p: any) => [p.id, p]));

    return list.users.map((u) => {
      const p = byId.get(u.id) ?? {};
      return {
        id: u.id,
        email: u.email ?? "",
        created_at: u.created_at,
        display_name: p.display_name ?? null,
        business_name: p.business_name ?? null,
        tax_id: p.tax_id ?? null,
        address: p.address ?? null,
        city: p.city ?? null,
        postal_code: p.postal_code ?? null,
        is_admin: u.email === ADMIN_EMAIL,
      };
    });
  });

export const createUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    profileSchema
      .extend({
        email: z.string().trim().email().max(255),
        password: z.string().min(6).max(72),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { email, password, ...profile } = data;

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: profile,
    });
    if (error) throw new Error(error.message);

    await (supabaseAdmin as any)
      .from("profiles")
      .upsert({ id: created.user.id, ...profile }, { onConflict: "id" });

    return { id: created.user.id };
  });

export const updateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    profileSchema
      .extend({
        id: z.string().uuid(),
        email: z.string().trim().email().max(255),
        password: z.string().max(72).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context as any);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, email, password, ...profile } = data;

    const attrs: { email: string; password?: string } = { email };
    if (password && password.length >= 6) attrs.password = password;
    const { error } = await supabaseAdmin.auth.admin.updateUserById(id, attrs);
    if (error) throw new Error(error.message);

    await (supabaseAdmin as any).from("profiles").upsert({ id, ...profile }, { onConflict: "id" });
    return { ok: true };
  });

export const deleteUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context as any);
    if (data.id === (context as any).userId) throw new Error("Cannot delete the current admin");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
