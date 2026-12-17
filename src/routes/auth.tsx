import { createFileRoute, useNavigate } from "@tanstack/react-router";
import * as React from "react";
import { z } from "zod";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useI18n } from "@/lib/i18n";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — POS For Small Businesses" },
      {
        name: "description",
        content: "Secure sign in to your point of sale for small businesses.",
      },
      { property: "og:title", content: "Sign in — POS For Small Businesses" },
      {
        property: "og:description",
        content: "Secure sign in to your point of sale for small businesses.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

const credsSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(72),
});

function AuthPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) navigate({ to: "/sales", replace: true });
    });
  }, [navigate]);

  async function onSignIn(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = credsSchema.safeParse({
      email: fd.get("email"),
      password: fd.get("password"),
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? t("common.error"));
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword(parsed.data);
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t("auth.welcome"));
    navigate({ to: "/sales", replace: true });
  }

  async function onSignUp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const parsed = credsSchema.safeParse({
      email: fd.get("email"),
      password: fd.get("password"),
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? t("common.error"));
      return;
    }
    setLoading(true);
    const str = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max);
    const { data, error } = await supabase.auth.signUp({
      ...parsed.data,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          display_name: str("display_name", 100),
          business_name: str("business_name", 150),
          tax_id: str("tax_id", 50),
          address: str("address", 200),
          city: str("city", 100),
          postal_code: str("postal_code", 20),
        },
      },
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    if (data.session) {
      navigate({ to: "/sales", replace: true });
    } else {
      toast.success(t("auth.checkEmail"));
    }
  }

  return (
    <div className="mx-auto max-w-md py-10">
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <Logo size={56} />
        <h1 className="text-2xl font-bold tracking-tight">{t("app.name")}</h1>
        <p className="text-sm text-muted-foreground">{t("auth.subtitle")}</p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{t("auth.title")}</CardTitle>
          <CardDescription>{t("app.tagline")}</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs defaultValue="signin">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="signin">{t("auth.signInTab")}</TabsTrigger>
              <TabsTrigger value="signup">{t("auth.signUpTab")}</TabsTrigger>
            </TabsList>

            <TabsContent value="signin" className="pt-4">
              <form onSubmit={onSignIn} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="si-email">{t("auth.email")}</Label>
                  <Input id="si-email" name="email" type="email" required maxLength={255} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="si-password">{t("auth.password")}</Label>
                  <Input
                    id="si-password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={72}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? t("auth.working") : t("auth.signIn")}
                </Button>
              </form>
            </TabsContent>

            <TabsContent value="signup" className="pt-4">
              <form onSubmit={onSignUp} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="su-name">{t("auth.displayName")}</Label>
                  <Input id="su-name" name="display_name" maxLength={100} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="su-business">{t("auth.businessName")}</Label>
                  <Input id="su-business" name="business_name" maxLength={150} />
                </div>
                <p className="pt-2 text-xs font-medium text-muted-foreground">
                  {t("auth.businessInfo")}
                </p>
                <div className="space-y-2">
                  <Label htmlFor="su-taxid">{t("auth.taxId")}</Label>
                  <Input id="su-taxid" name="tax_id" maxLength={50} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="su-address">{t("auth.address")}</Label>
                  <Input id="su-address" name="address" maxLength={200} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="su-city">{t("auth.city")}</Label>
                    <Input id="su-city" name="city" maxLength={100} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="su-zip">{t("auth.postalCode")}</Label>
                    <Input id="su-zip" name="postal_code" maxLength={20} />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="su-email">{t("auth.email")}</Label>
                  <Input id="su-email" name="email" type="email" required maxLength={255} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="su-password">{t("auth.password")}</Label>
                  <Input
                    id="su-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={6}
                    maxLength={72}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? t("auth.working") : t("auth.signUp")}
                </Button>
              </form>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}
