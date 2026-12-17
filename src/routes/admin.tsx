import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { adminGate, listUsers, createUser, updateUser, deleteUser } from "@/lib/admin.functions";

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Administration — POS For Small Businesses" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "description", content: "Restricted administration area." },
      { property: "og:title", content: "Administration — POS For Small Businesses" },
      { property: "og:description", content: "Restricted administration area." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

type UserRow = Awaited<ReturnType<typeof listUsers>>[number];

const EMPTY = {
  id: "",
  email: "",
  password: "",
  display_name: "",
  business_name: "",
  tax_id: "",
  address: "",
  city: "",
  postal_code: "",
};

function AdminPage() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const gate = useServerFn(adminGate);
  const fetchUsers = useServerFn(listUsers);
  const addUser = useServerFn(createUser);
  const editUser = useServerFn(updateUser);
  const removeUser = useServerFn(deleteUser);

  const [unlocked, setUnlocked] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [form, setForm] = React.useState({ ...EMPTY });
  const [open, setOpen] = React.useState(false);

  const usersQuery = useQuery({
    queryKey: ["admin-users"],
    queryFn: () => fetchUsers({ data: undefined as never }),
    enabled: unlocked,
  });

  async function onUnlock(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    setBusy(true);
    try {
      const res = await gate({ data: { password } });
      if (!res.ok) {
        toast.error(t("admin.badPassword"));
        return;
      }
      const { error } = await supabase.auth.signInWithPassword({ email: res.email, password });
      if (error) throw error;
      setUnlocked(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        email: form.email,
        display_name: form.display_name || null,
        business_name: form.business_name || null,
        tax_id: form.tax_id || null,
        address: form.address || null,
        city: form.city || null,
        postal_code: form.postal_code || null,
      };
      if (form.id) {
        await editUser({ data: { ...payload, id: form.id, password: form.password || null } });
      } else {
        await addUser({ data: { ...payload, password: form.password } });
      }
    },
    onSuccess: () => {
      toast.success(t("admin.saved"));
      setOpen(false);
      setForm({ ...EMPTY });
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => removeUser({ data: { id } }),
    onSuccess: () => {
      toast.success(t("admin.deleted"));
      qc.invalidateQueries({ queryKey: ["admin-users"] });
    },
    onError: (e: unknown) => toast.error(e instanceof Error ? e.message : t("common.error")),
  });

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-sm py-16">
        <Card>
          <CardHeader>
            <CardTitle>{t("admin.title")}</CardTitle>
            <CardDescription>{t("admin.desc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onUnlock} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="admin-pw">{t("admin.password")}</Label>
                <Input
                  id="admin-pw"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={200}
                />
              </div>
              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? t("auth.working") : t("admin.enter")}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    );
  }

  const users: UserRow[] = usersQuery.data ?? [];

  return (
    <div className="space-y-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("admin.users")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.desc")}</p>
        </div>
        <Button
          onClick={() => {
            setForm({ ...EMPTY });
            setOpen(true);
          }}
        >
          {t("admin.newUser")}
        </Button>
      </div>

      <Card>
        <CardContent className="pt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("auth.email")}</TableHead>
                <TableHead>{t("auth.displayName")}</TableHead>
                <TableHead>{t("auth.businessName")}</TableHead>
                <TableHead>{t("auth.taxId")}</TableHead>
                <TableHead className="text-right">{t("table.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.email}</TableCell>
                  <TableCell>{u.display_name ?? "—"}</TableCell>
                  <TableCell>{u.business_name ?? "—"}</TableCell>
                  <TableCell>{u.tax_id ?? "—"}</TableCell>
                  <TableCell className="space-x-2 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setForm({
                          id: u.id,
                          email: u.email,
                          password: "",
                          display_name: u.display_name ?? "",
                          business_name: u.business_name ?? "",
                          tax_id: u.tax_id ?? "",
                          address: u.address ?? "",
                          city: u.city ?? "",
                          postal_code: u.postal_code ?? "",
                        });
                        setOpen(true);
                      }}
                    >
                      {t("common.edit")}
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      disabled={u.is_admin || deleteMutation.isPending}
                      onClick={() => {
                        if (confirm(t("admin.confirmDelete", { email: u.email })))
                          deleteMutation.mutate(u.id);
                      }}
                    >
                      {t("common.delete")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {users.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-center text-muted-foreground">
                    {t("admin.empty")}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{form.id ? t("admin.editUser") : t("admin.newUser")}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <Field
              label={t("auth.email")}
              value={form.email}
              onChange={(v) => setForm((f) => ({ ...f, email: v }))}
              type="email"
              required
            />
            <Field
              label={form.id ? t("admin.newPassword") : t("auth.password")}
              value={form.password}
              onChange={(v) => setForm((f) => ({ ...f, password: v }))}
              type="password"
              required={!form.id}
            />
            <Field
              label={t("auth.displayName")}
              value={form.display_name}
              onChange={(v) => setForm((f) => ({ ...f, display_name: v }))}
            />
            <Field
              label={t("auth.businessName")}
              value={form.business_name}
              onChange={(v) => setForm((f) => ({ ...f, business_name: v }))}
            />
            <Field
              label={t("auth.taxId")}
              value={form.tax_id}
              onChange={(v) => setForm((f) => ({ ...f, tax_id: v }))}
            />
            <Field
              label={t("auth.address")}
              value={form.address}
              onChange={(v) => setForm((f) => ({ ...f, address: v }))}
            />
            <div className="grid grid-cols-2 gap-3">
              <Field
                label={t("auth.city")}
                value={form.city}
                onChange={(v) => setForm((f) => ({ ...f, city: v }))}
              />
              <Field
                label={t("auth.postalCode")}
                value={form.postal_code}
                onChange={(v) => setForm((f) => ({ ...f, postal_code: v }))}
              />
            </div>
            <Button type="submit" className="w-full" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? t("auth.working") : t("common.save")}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
}) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        value={value}
        required={required}
        maxLength={255}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
