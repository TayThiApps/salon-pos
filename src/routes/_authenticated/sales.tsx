import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PosTerminal } from "@/components/pelu/PosTerminal";
import { OfflineStatus } from "@/components/pelu/OfflineStatus";
import { DailyTotal } from "@/components/pelu/DailyTotal";
import { TransactionsList } from "@/components/pelu/TransactionsList";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/sales")({
  head: () => ({
    meta: [
      { title: "Sales — POS For Small Businesses" },
      { name: "description", content: "Record daily sales with automatic VAT breakdown." },
      { property: "og:title", content: "Sales — POS For Small Businesses" },
      {
        property: "og:description",
        content: "Record daily sales with automatic VAT breakdown.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SalesPage,
});

function SalesPage() {
  const { t } = useI18n();
  const [refresh, setRefresh] = useState(0);
  const bump = () => setRefresh((n) => n + 1);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">{t("sales.title")}</h1>
          <p className="text-muted-foreground">{t("sales.subtitle")}</p>
        </div>
        <OfflineStatus onSynced={bump} />
      </div>
      <PosTerminal onTransactionAdded={bump} />
      <DailyTotal key={`total-${refresh}`} />
      <TransactionsList key={`list-${refresh}`} />
    </div>
  );
}
