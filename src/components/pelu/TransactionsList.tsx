import * as React from "react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { PrintDocumentDialog } from "./PrintDocumentDialog";
import { RectifyDialog } from "./RectifyDialog";
import { getTransactions, type Transaction } from "@/lib/pelu-api";
import { useFormat, useI18n } from "@/lib/i18n";

export function TransactionsList() {
  const { t } = useI18n();
  const { money, time } = useFormat();
  const [txs, setTxs] = React.useState<Transaction[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [printing, setPrinting] = React.useState<Transaction | null>(null);
  const [rectifying, setRectifying] = React.useState<Transaction | null>(null);
  const [printOpen, setPrintOpen] = React.useState(false);
  const [rectOpen, setRectOpen] = React.useState(false);

  const load = React.useCallback(() => {
    setLoading(true);
    const today = new Date().toISOString().split("T")[0];
    getTransactions({ date: today })
      .then(setTxs)
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(load, [load]);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t("sales.todayTx")}</CardTitle>
          <CardDescription>{t("sales.todayTxDesc")}</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-8 text-center text-muted-foreground">
              {t("common.loading")}
            </div>
          ) : txs.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">{t("sales.empty")}</div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("table.doc")}</TableHead>
                    <TableHead>{t("table.time")}</TableHead>
                    <TableHead>{t("table.client")}</TableHead>
                    <TableHead>{t("table.description")}</TableHead>
                    <TableHead className="text-right">{t("table.base")}</TableHead>
                    <TableHead className="text-right">{t("table.vat")}</TableHead>
                    <TableHead className="text-right">{t("table.total")}</TableHead>
                    <TableHead className="text-right">{t("table.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {txs.map((tx) => (
                    <TableRow key={tx.id}>
                      <TableCell className="whitespace-nowrap font-mono text-xs">
                        {tx.doc_full_number ?? "-"}
                        {tx.doc_type === "rectification" && (
                          <span className="ml-1 rounded bg-destructive/10 px-1 text-[10px] uppercase text-destructive">
                            R
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {time(tx.transaction_date)}
                      </TableCell>
                      <TableCell className="font-medium">{tx.client_name}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {tx.description || t("table.noDescription")}
                      </TableCell>
                      <TableCell className="text-right">{money(tx.net_amount)}</TableCell>
                      <TableCell className="text-right">{money(tx.vat_amount)}</TableCell>
                      <TableCell className="text-right font-semibold text-primary">
                        {money(tx.amount)}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setPrinting(tx);
                              setPrintOpen(true);
                            }}
                          >
                            {t("common.print")}
                          </Button>
                          {tx.doc_type !== "rectification" && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() => {
                                setRectifying(tx);
                                setRectOpen(true);
                              }}
                            >
                              {t("rect.action")}
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <PrintDocumentDialog
        transaction={printing}
        open={printOpen}
        onOpenChange={setPrintOpen}
      />
      <RectifyDialog
        transaction={rectifying}
        open={rectOpen}
        onOpenChange={setRectOpen}
        onRectified={load}
      />
    </>
  );
}
