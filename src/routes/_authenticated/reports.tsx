import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getTransactions, type Transaction } from "@/lib/pelu-api";
import { toast } from "sonner";
import { useFormat, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/reports")({
  head: () => ({
    meta: [
      { title: "Reports — POS For Small Businesses" },
      { name: "description", content: "Daily, monthly and yearly sales reports with VAT." },
      { property: "og:title", content: "Reports — POS For Small Businesses" },
      {
        property: "og:description",
        content: "Daily, monthly and yearly sales reports with VAT.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReportsPage,
});

function Summary({ txs }: { txs: Transaction[] }) {
  const { t } = useI18n();
  const { money } = useFormat();
  const totals = txs.reduce(
    (a, tx) => {
      a.total += tx.amount;
      a.net += tx.net_amount ?? 0;
      a.vat += tx.vat_amount ?? 0;
      return a;
    },
    { total: 0, net: 0, vat: 0 },
  );
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>{t("reports.transactions")}</CardDescription>
          <CardTitle className="text-3xl">{txs.length}</CardTitle>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>{t("reports.netBase")}</CardDescription>
          <CardTitle className="text-3xl">{money(totals.net)}</CardTitle>
        </CardHeader>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardDescription>{t("table.vat")}</CardDescription>
          <CardTitle className="text-3xl">{money(totals.vat)}</CardTitle>
        </CardHeader>
      </Card>
      <Card className="border-primary">
        <CardHeader className="pb-2">
          <CardDescription>{t("table.total")}</CardDescription>
          <CardTitle className="text-3xl text-primary">{money(totals.total)}</CardTitle>
        </CardHeader>
      </Card>
    </div>
  );
}

function TxTable({ txs }: { txs: Transaction[] }) {
  const { t } = useI18n();
  const { money, date } = useFormat();
  if (txs.length === 0)
    return (
      <div className="py-8 text-center text-muted-foreground">{t("reports.empty")}</div>
    );
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("table.date")}</TableHead>
            <TableHead>{t("table.client")}</TableHead>
            <TableHead>{t("table.description")}</TableHead>
            <TableHead className="text-right">{t("table.base")}</TableHead>
            <TableHead className="text-right">{t("table.vat")}</TableHead>
            <TableHead className="text-right">{t("table.total")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {txs.map((tx) => (
            <TableRow key={tx.id}>
              <TableCell>{date(tx.transaction_date)}</TableCell>
              <TableCell className="font-medium">{tx.client_name}</TableCell>
              <TableCell className="text-muted-foreground">{tx.description || "-"}</TableCell>
              <TableCell className="text-right">{money(tx.net_amount ?? 0)}</TableCell>
              <TableCell className="text-right">{money(tx.vat_amount ?? 0)}</TableCell>
              <TableCell className="text-right font-semibold text-primary">
                {money(tx.amount)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DailyReport() {
  const { t } = useI18n();
  const [date, setDate] = React.useState(new Date().toISOString().split("T")[0]);
  const [txs, setTxs] = React.useState<Transaction[]>([]);
  const [loading, setLoading] = React.useState(false);
  const load = React.useCallback(() => {
    setLoading(true);
    getTransactions({ date })
      .then(setTxs)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [date]);
  React.useEffect(load, [load]);
  return (
    <div className="space-y-4">
      <div className="flex items-end gap-2">
        <div className="space-y-2">
          <Label>{t("table.date")}</Label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <Button variant="outline" onClick={() => window.print()}>
          {t("common.print")}
        </Button>
      </div>
      <Summary txs={txs} />
      <Card>
        <CardHeader>
          <CardTitle>{t("reports.detail")}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-8 text-center">{t("common.loading")}</div>
          ) : (
            <TxTable txs={txs} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MonthlyReport() {
  const { t, months } = useI18n();
  const now = new Date();
  const [month, setMonth] = React.useState(String(now.getMonth() + 1));
  const [year, setYear] = React.useState(String(now.getFullYear()));
  const [txs, setTxs] = React.useState<Transaction[]>([]);
  const [loading, setLoading] = React.useState(false);
  const load = React.useCallback(() => {
    setLoading(true);
    getTransactions({ month: +month, year: +year })
      .then(setTxs)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [month, year]);
  React.useEffect(load, [load]);

  const years: string[] = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 5; y--) years.push(String(y));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-2">
          <Label>{t("reports.month")}</Label>
          <Select value={month} onValueChange={setMonth}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((m, i) => (
                <SelectItem key={i} value={String(i + 1)}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>{t("reports.year")}</Label>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={y}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => window.print()}>
          {t("common.print")}
        </Button>
      </div>
      <Summary txs={txs} />
      <Card>
        <CardHeader>
          <CardTitle>{t("reports.detail")}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-8 text-center">{t("common.loading")}</div>
          ) : (
            <TxTable txs={txs} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function YearlyReport() {
  const { t, months } = useI18n();
  const { money } = useFormat();
  const now = new Date();
  const [year, setYear] = React.useState(String(now.getFullYear()));
  const [txs, setTxs] = React.useState<Transaction[]>([]);
  const [loading, setLoading] = React.useState(false);
  const load = React.useCallback(() => {
    setLoading(true);
    getTransactions({ year: +year })
      .then(setTxs)
      .catch((e) => toast.error(e.message))
      .finally(() => setLoading(false));
  }, [year]);
  React.useEffect(load, [load]);

  const perMonth = React.useMemo(() => {
    const m = Array.from({ length: 12 }, () => ({ total: 0, net: 0, vat: 0, count: 0 }));
    for (const tx of txs) {
      const d = new Date(tx.transaction_date);
      const idx = d.getUTCMonth();
      m[idx].total += tx.amount;
      m[idx].net += tx.net_amount ?? 0;
      m[idx].vat += tx.vat_amount ?? 0;
      m[idx].count += 1;
    }
    return m;
  }, [txs]);

  const years: string[] = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 5; y--) years.push(String(y));

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-2">
        <div className="space-y-2">
          <Label>{t("reports.year")}</Label>
          <Select value={year} onValueChange={setYear}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((y) => (
                <SelectItem key={y} value={y}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button variant="outline" onClick={() => window.print()}>
          {t("common.print")}
        </Button>
      </div>
      <Summary txs={txs} />
      <Card>
        <CardHeader>
          <CardTitle>{t("reports.monthlyBreakdown")}</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-8 text-center">{t("common.loading")}</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("reports.month")}</TableHead>
                  <TableHead className="text-right">{t("reports.count")}</TableHead>
                  <TableHead className="text-right">{t("table.base")}</TableHead>
                  <TableHead className="text-right">{t("table.vat")}</TableHead>
                  <TableHead className="text-right">{t("table.total")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perMonth.map((m, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{months[i]}</TableCell>
                    <TableCell className="text-right">{m.count}</TableCell>
                    <TableCell className="text-right">{money(m.net)}</TableCell>
                    <TableCell className="text-right">{money(m.vat)}</TableCell>
                    <TableCell className="text-right font-semibold text-primary">
                      {money(m.total)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function ReportsPage() {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("reports.title")}</h1>
        <p className="text-muted-foreground">{t("reports.subtitle")}</p>
      </div>
      <Tabs defaultValue="daily">
        <TabsList>
          <TabsTrigger value="daily">{t("reports.daily")}</TabsTrigger>
          <TabsTrigger value="monthly">{t("reports.monthly")}</TabsTrigger>
          <TabsTrigger value="yearly">{t("reports.yearly")}</TabsTrigger>
        </TabsList>
        <TabsContent value="daily" className="pt-4">
          <DailyReport />
        </TabsContent>
        <TabsContent value="monthly" className="pt-4">
          <MonthlyReport />
        </TabsContent>
        <TabsContent value="yearly" className="pt-4">
          <YearlyReport />
        </TabsContent>
      </Tabs>
    </div>
  );
}
