import { createFileRoute } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/legal")({
  head: () => ({
    meta: [
      { title: "Terms & Tax Compliance — POS For Small Businesses" },
      {
        name: "description",
        content:
          "Terms of service, SLA and compliance with the Spanish anti-fraud invoicing regulation (Veri*factu).",
      },
      { property: "og:title", content: "Terms & Tax Compliance — POS For Small Businesses" },
      {
        property: "og:description",
        content:
          "Terms of service, SLA and compliance with the Spanish anti-fraud invoicing regulation (Veri*factu).",
      },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LegalPage,
});

function LegalPage() {
  const { t } = useI18n();
  const sections = [
    ["legal.s1t", "legal.s1"],
    ["legal.s2t", "legal.s2"],
    ["legal.s3t", "legal.s3"],
    ["legal.s4t", "legal.s4"],
    ["legal.s5t", "legal.s5"],
  ] as const;

  return (
    <div className="container mx-auto max-w-3xl space-y-6 px-4 py-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("legal.title")}</h1>
        <p className="text-muted-foreground">{t("legal.subtitle")}</p>
      </div>
      {sections.map(([title, body]) => (
        <Card key={title}>
          <CardHeader>
            <CardTitle className="text-lg">{t(title)}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            {t(body)}
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-muted-foreground">
        {t("legal.updated")}: {new Date().getFullYear()}
      </p>
    </div>
  );
}
