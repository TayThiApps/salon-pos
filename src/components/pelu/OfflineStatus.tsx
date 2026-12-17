import * as React from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isOnline, listPending, onOfflineChange, syncPending, type PendingSale } from "@/lib/offline";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

interface Props {
  onSynced?: () => void;
}

export function OfflineStatus({ onSynced }: Props) {
  const { t } = useI18n();
  const [online, setOnline] = React.useState(true);
  const [pending, setPending] = React.useState<PendingSale[]>([]);
  const [busy, setBusy] = React.useState(false);

  const refresh = React.useCallback(() => {
    listPending()
      .then(setPending)
      .catch(() => undefined);
  }, []);

  const sync = React.useCallback(async () => {
    setBusy(true);
    try {
      const n = await syncPending();
      if (n > 0) {
        toast.success(t("offline.synced"));
        onSynced?.();
      }
    } finally {
      setBusy(false);
      refresh();
    }
  }, [onSynced, refresh, t]);

  React.useEffect(() => {
    setOnline(isOnline());
    refresh();
    const unsub = onOfflineChange(refresh);
    const goOnline = () => {
      setOnline(true);
      void sync();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    void sync();
    const id = window.setInterval(() => {
      if (isOnline()) void sync();
    }, 60000);
    return () => {
      unsub();
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.clearInterval(id);
    };
  }, [refresh, sync]);

  const hasPending = pending.length > 0;
  if (online && !hasPending) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Cloud className="h-4 w-4" />
        {t("offline.online")}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed px-3 py-2 text-sm">
      {online ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4 text-destructive" />}
      <span className={online ? "" : "font-medium text-destructive"}>
        {online ? t("offline.online") : t("offline.offline")}
      </span>
      {hasPending && (
        <>
          <span className="text-muted-foreground">
            · {t("offline.pending", { n: pending.length })}
          </span>
          <Button size="sm" variant="outline" disabled={busy || !online} onClick={sync}>
            <RefreshCw className={`mr-1 h-3 w-3 ${busy ? "animate-spin" : ""}`} />
            {t("offline.syncNow")}
          </Button>
        </>
      )}
    </div>
  );
}
