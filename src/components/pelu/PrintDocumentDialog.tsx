import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getMyProfile, type BusinessProfile, type Transaction } from "@/lib/pelu-api";
import {
  buildDocumentHtml,
  getPaperFormat,
  printHtml,
  setPaperFormat,
  type PaperFormat,
} from "@/lib/print";
import { useI18n } from "@/lib/i18n";

interface Props {
  transaction: Transaction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function PrintDocumentDialog({ transaction, open, onOpenChange }: Props) {
  const { t, lang } = useI18n();
  const [paper, setPaper] = React.useState<PaperFormat>("t80");
  const [profile, setProfile] = React.useState<BusinessProfile | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setPaper(getPaperFormat());
    getMyProfile()
      .then(setProfile)
      .catch(() => setProfile(null));
  }, [open]);

  const html = React.useMemo(() => {
    if (!transaction) return "";
    return buildDocumentHtml({
      tx: transaction,
      profile,
      paper,
      locale: lang,
      labels: {
        simplified: t("print.simplified"),
        invoice: t("print.invoice"),
        rectification: t("print.rectification"),
        number: t("print.number"),
        date: t("print.date"),
        issuer: t("print.issuer"),
        customer: t("print.customer"),
        concept: t("print.concept"),
        base: t("print.base"),
        vat: t("print.vat"),
        total: t("print.total"),
        rectifiesRef: t("print.rectifiesRef"),
        legend: t("print.legend"),
        hash: t("print.hash"),
        qty: t("table.qty"),
        payment: t("print.payment"),
        paymentValue: t(`pay.${transaction.payment_method}` as never),
      },
    });
  }, [transaction, profile, paper, lang, t]);

  if (!transaction) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t("print.title")}</DialogTitle>
          <DialogDescription>
            {transaction.doc_full_number ?? ""} · {t("print.legend")}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label>{t("print.paper")}</Label>
          <Select
            value={paper}
            onValueChange={(v) => {
              setPaper(v as PaperFormat);
              setPaperFormat(v as PaperFormat);
            }}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="a4">{t("print.a4")}</SelectItem>
              <SelectItem value="t80">{t("print.t80")}</SelectItem>
              <SelectItem value="t58">{t("print.t58")}</SelectItem>
            </SelectContent>
          </Select>
          {!profile?.business_name && (
            <p className="text-xs text-muted-foreground">{t("print.noProfile")}</p>
          )}
        </div>

        <div className="rounded-md border bg-muted/40 p-2">
          <div className="mb-1 text-xs text-muted-foreground">{t("print.preview")}</div>
          <iframe
            title={t("print.preview")}
            srcDoc={html}
            className="h-[380px] w-full rounded bg-white"
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.close")}
          </Button>
          <Button onClick={() => printHtml(html)}>{t("common.print")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
