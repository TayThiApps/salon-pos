import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Logo } from "@/components/Logo";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "POS For Small Businesses — Sales, clients & VAT reports" },
      {
        name: "description",
        content:
          "A simple, secure point of sale for small businesses: record sales, manage clients and print VAT reports.",
      },
      {
        property: "og:title",
        content: "POS For Small Businesses — Sales, clients & VAT reports",
      },
      {
        property: "og:description",
        content:
          "A simple, secure point of sale for small businesses: record sales, manage clients and print VAT reports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  const { t } = useI18n();
  const features = [
    { title: t("landing.f1.title"), desc: t("landing.f1.desc") },
    { title: t("landing.f2.title"), desc: t("landing.f2.desc") },
    { title: t("landing.f3.title"), desc: t("landing.f3.desc") },
  ];
  return (
    <div className="space-y-12 py-8">
      <section className="mx-auto max-w-2xl text-center">
        <div className="mb-6 flex justify-center">
          <Logo size={96} />
        </div>
        <h1 className="text-4xl font-bold tracking-tight">{t("landing.title")}</h1>
        <p className="mt-4 text-muted-foreground">{t("landing.subtitle")}</p>
        <div className="mt-8">
          <Button size="lg" asChild>
            <Link to="/auth">{t("landing.cta")}</Link>
          </Button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {features.map((f) => (
          <Card key={f.title}>
            <CardHeader>
              <CardTitle className="text-lg">{f.title}</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">{f.desc}</CardContent>
          </Card>
        ))}
      </section>
    </div>
  );
}
