import * as React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card";
import { getTotals, type Totals } from "@/lib/pelu-api";
import { useFormat, useI18n } from "@/lib/i18n";

export function DailyTotal() {
  const { t, lang } = useI18n();
  const { money } = useFormat();
  const [data, setData] = React.useState<Totals | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    const today = new Date().toISOString().split("T")[0];
    getTotals({ date: today })
      .then(setData)
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("sales.today")}</CardTitle>
        <CardDescription>{new Date().toLocaleDateString(lang)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <div className="text-center text-muted-foreground">{t("common.loading")}</div>
        ) : (
          <>
            <div className="text-center">
              <div className="text-4xl font-bold text-primary">{money(data?.total ?? 0)}</div>
              <p className="mt-1 text-sm text-muted-foreground">
                {t("sales.txCount", { n: data?.count ?? 0 })}
              </p>
            </div>
            <div className="space-y-2 border-t pt-4 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("sales.net")}</span>
                <span className="font-medium">{money(data?.net_total ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">{t("table.vat")}:</span>
                <span className="font-medium">{money(data?.vat_total ?? 0)}</span>
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
