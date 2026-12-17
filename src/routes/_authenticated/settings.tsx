import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getMyProfile, updateMyProfile, type BusinessProfile } from "@/lib/pelu-api";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({
    meta: [
      { title: "Business details — POS For Small Businesses" },
      {
        name: "description",
        content: "Set your business data and logo shown on receipts and invoices.",
      },
      { property: "og:title", content: "Business details — POS For Small Businesses" },
      {
        property: "og:description",
        content: "Set your business data and logo shown on receipts and invoices.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
});

const MAX_BYTES = 2 * 1024 * 1024;

function resizeToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("READ_ERROR"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("IMAGE_ERROR"));
      img.onload = () => {
        const maxW = 480;
        const scale = Math.min(1, maxW / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("CANVAS_ERROR"));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/png"));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

function SettingsPage() {
  const { t } = useI18n();
  const [profile, setProfile] = React.useState<BusinessProfile | null>(null);
  const [saving, setSaving] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    getMyProfile()
      .then(setProfile)
      .catch(() => toast.error(t("common.error")));
  }, [t]);

  function set<K extends keyof BusinessProfile>(key: K, value: BusinessProfile[K]) {
    setProfile((p) => (p ? { ...p, [key]: value } : p));
  }

  async function onPickLogo(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type) || file.size > MAX_BYTES) {
      toast.error(t("settings.badImage"));
      return;
    }
    try {
      set("logo_url", await resizeToDataUrl(file));
    } catch {
      toast.error(t("settings.badImage"));
    }
  }

  async function save() {
    if (!profile) return;
    setSaving(true);
    try {
      await updateMyProfile({
        display_name: profile.display_name,
        business_name: profile.business_name,
        tax_id: profile.tax_id,
        address: profile.address,
        city: profile.city,
        postal_code: profile.postal_code,
        logo_url: profile.logo_url,
      });
      toast.success(t("settings.saved"));
    } catch {
      toast.error(t("common.error"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("settings.title")}</h1>
        <p className="text-muted-foreground">{t("settings.subtitle")}</p>
      </div>

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t("auth.businessInfo")}</CardTitle>
          <CardDescription>{t("settings.logoHelp")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t("settings.logo")}</Label>
            <div className="flex flex-wrap items-center gap-3">
              {profile?.logo_url ? (
                <img
                  src={profile.logo_url}
                  alt={profile.business_name ?? t("settings.logo")}
                  className="h-16 w-auto max-w-40 rounded border bg-card object-contain p-1"
                />
              ) : null}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg"
                className="hidden"
                onChange={onPickLogo}
              />
              <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
                {t("settings.upload")}
              </Button>
              {profile?.logo_url ? (
                <Button type="button" variant="ghost" onClick={() => set("logo_url", null)}>
                  {t("settings.remove")}
                </Button>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="business_name">{t("auth.businessName")}</Label>
              <Input
                id="business_name"
                value={profile?.business_name ?? ""}
                onChange={(e) => set("business_name", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tax_id">{t("auth.taxId")}</Label>
              <Input
                id="tax_id"
                value={profile?.tax_id ?? ""}
                onChange={(e) => set("tax_id", e.target.value)}
              />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="address">{t("auth.address")}</Label>
              <Input
                id="address"
                value={profile?.address ?? ""}
                onChange={(e) => set("address", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="city">{t("auth.city")}</Label>
              <Input
                id="city"
                value={profile?.city ?? ""}
                onChange={(e) => set("city", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="postal_code">{t("auth.postalCode")}</Label>
              <Input
                id="postal_code"
                value={profile?.postal_code ?? ""}
                onChange={(e) => set("postal_code", e.target.value)}
              />
            </div>
          </div>

          <Button onClick={save} disabled={saving || !profile}>
            {saving ? t("auth.working") : t("common.save")}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
