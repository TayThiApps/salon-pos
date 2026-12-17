import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createRectification, type Transaction } from "@/lib/pelu-api";
import { toast } from "sonner";
import { useFormat, useI18n } from "@/lib/i18n";

interface Props {
  transaction: Transaction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRectified: () => void;
}

export function RectifyDialog({ transaction, open, onOpenChange, onRectified }: Props) {
  const { t } = useI18n();
  const { money } = useFormat();
  const [reason, setReason] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) setReason("");
  }, [open]);

  if (!transaction) return null;

  async function onSubmit() {
    setLoading(true);
    try {
      await createRectification(transaction!, reason);
      toast.success(t("rect.created"));
      onRectified();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message ?? t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("rect.title")}</DialogTitle>
          <DialogDescription>
            {t("rect.desc", {
              doc: transaction.doc_full_number ?? `#${transaction.id}`,
              amount: money(transaction.amount),
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="reason">{t("rect.reason")}</Label>
          <Input
            id="reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={t("rect.reasonPh")}
          />
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            {t("common.cancel")}
          </Button>
          <Button onClick={onSubmit} disabled={loading}>
            {loading ? t("auth.working") : t("rect.create")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
