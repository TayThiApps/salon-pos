import * as React from "react";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Minus, Plus, Trash2 } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  getClients,
  getProducts,
  summarizeLines,
  type Client,
  type Product,
  type SaleLineInput,
  type PaymentMethod,
} from "@/lib/pelu-api";
import { cacheData, isOnline, newUuid, readCache, submitSale } from "@/lib/offline";
import { toast } from "sonner";
import { useFormat, useI18n } from "@/lib/i18n";

interface Props {
  onTransactionAdded: () => void;
}

interface CartLine extends SaleLineInput {
  key: string;
}

export function PosTerminal({ onTransactionAdded }: Props) {
  const { t } = useI18n();
  const { money } = useFormat();
  const [clients, setClients] = React.useState<Client[]>([]);
  const [products, setProducts] = React.useState<Product[]>([]);
  const [selectedClientId, setSelectedClientId] = React.useState<string>("");
  const [lines, setLines] = React.useState<CartLine[]>([]);
  const [transactionDate, setTransactionDate] = React.useState(
    new Date().toISOString().split("T")[0],
  );
  const [paymentMethod, setPaymentMethod] = React.useState<PaymentMethod>("cash");
  const [manualName, setManualName] = React.useState("");
  const [manualPrice, setManualPrice] = React.useState("");
  const [manualVat, setManualVat] = React.useState("21");
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const cachedClients = readCache<Client[]>("clients");
    const cachedProducts = readCache<Product[]>("products");
    if (cachedClients?.length) setClients(cachedClients);
    if (cachedProducts?.length) setProducts(cachedProducts);
    if (cachedClients?.[0]) setSelectedClientId(String(cachedClients[0].id));

    getClients()
      .then((c) => {
        setClients(c);
        cacheData("clients", c);
        setSelectedClientId((prev) =>
          prev && c.some((x) => String(x.id) === prev) ? prev : c[0] ? String(c[0].id) : "",
        );
      })
      .catch(() => {
        if (isOnline()) toast.error(t("common.error"));
      });

    getProducts()
      .then((p) => {
        setProducts(p);
        cacheData("products", p);
      })
      .catch(() => undefined);
  }, [t]);

  const totals = React.useMemo(() => summarizeLines(lines), [lines]);

  const vatGroups = React.useMemo(() => {
    const map = new Map<number, { net: number; vat: number }>();
    for (const l of totals.detailed) {
      const g = map.get(l.vat_rate) ?? { net: 0, vat: 0 };
      g.net += l.net_amount;
      g.vat += l.vat_amount;
      map.set(l.vat_rate, g);
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  }, [totals]);

  function addProduct(p: Product) {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product_id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx]!, quantity: next[idx]!.quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          key: newUuid(),
          product_id: p.id,
          description: p.name,
          quantity: 1,
          unit_price: p.price,
          vat_rate: p.vat_rate,
        },
      ];
    });
  }

  function addManual() {
    const price = parseFloat(manualPrice);
    if (!manualName.trim() || !price || isNaN(price)) return;
    setLines((prev) => [
      ...prev,
      {
        key: newUuid(),
        product_id: null,
        description: manualName.trim(),
        quantity: 1,
        unit_price: price,
        vat_rate: parseFloat(manualVat),
      },
    ]);
    setManualName("");
    setManualPrice("");
  }

  function changeQty(key: string, delta: number) {
    setLines((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0),
    );
  }

  function removeLine(key: string) {
    setLines((prev) => prev.filter((l) => l.key !== key));
  }

  async function checkout() {
    if (!selectedClientId || lines.length === 0) return;
    setLoading(true);
    try {
      const clientName = clients.find((c) => String(c.id) === selectedClientId)?.name ?? "";
      const { queued } = await submitSale(
        {
          client_id: parseInt(selectedClientId),
          description: lines.map((l) => `${l.quantity}x ${l.description}`).join(", "),
          transaction_date: new Date(transactionDate + "T12:00:00").toISOString(),
          doc_type: "simplified",
          payment_method: paymentMethod,
          client_uuid: newUuid(),
          offline_created_at: new Date().toISOString(),
          lines: lines.map(({ key: _key, ...rest }) => rest),
        },
        clientName,
      );
      setLines([]);
      setPaymentMethod("cash");
      setTransactionDate(new Date().toISOString().split("T")[0]!);
      toast.success(queued ? t("offline.queued") : t("sales.added"));
      onTransactionAdded();
    } catch (e: any) {
      toast.error(e.message ?? t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>{t("pos.catalogTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {products.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              {t("pos.noProducts")}{" "}
              <Link to="/catalog" className="text-primary underline">
                {t("nav.catalog")}
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {products.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => addProduct(p)}
                  className="flex h-20 flex-col items-start justify-between rounded-md border bg-card p-3 text-left transition-colors hover:bg-accent"
                >
                  <span className="line-clamp-2 text-sm font-medium">{p.name}</span>
                  <span className="text-sm text-muted-foreground">{money(p.price)}</span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2 rounded-md border p-3">
            <Label>{t("pos.manualLine")}</Label>
            <div className="flex flex-wrap gap-2">
              <Input
                className="min-w-40 flex-1"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder={t("pos.manualNamePh")}
              />
              <Input
                className="w-28"
                type="number"
                step="0.01"
                value={manualPrice}
                onChange={(e) => setManualPrice(e.target.value)}
                placeholder="0.00"
              />
              <Select value={manualVat} onValueChange={setManualVat}>
                <SelectTrigger className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">0%</SelectItem>
                  <SelectItem value="4">4%</SelectItem>
                  <SelectItem value="10">10%</SelectItem>
                  <SelectItem value="21">21%</SelectItem>
                </SelectContent>
              </Select>
              <Button type="button" variant="secondary" onClick={addManual}>
                {t("pos.addLine")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>{t("pos.ticket")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>{t("sales.client")}</Label>
              <Select value={selectedClientId} onValueChange={setSelectedClientId}>
                <SelectTrigger>
                  <SelectValue placeholder={t("sales.selectClient")} />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="transactionDate">{t("sales.date")}</Label>
              <Input
                id="transactionDate"
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                max={new Date().toISOString().split("T")[0]}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>{t("pay.method")}</Label>
            <Select
              value={paymentMethod}
              onValueChange={(v) => setPaymentMethod(v as PaymentMethod)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">{t("pay.cash")}</SelectItem>
                <SelectItem value="card">{t("pay.card")}</SelectItem>
                <SelectItem value="transfer">{t("pay.transfer")}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {lines.length === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              {t("pos.emptyCart")}
            </div>
          ) : (
            <div className="space-y-2">
              {lines.map((l) => (
                <div key={l.key} className="flex items-center gap-2 rounded-md border p-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{l.description}</div>
                    <div className="text-xs text-muted-foreground">
                      {money(l.unit_price)} · {t("sales.vat")} {l.vat_rate}%
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => changeQty(l.key, -1)}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-6 text-center text-sm">{l.quantity}</span>
                    <Button
                      type="button"
                      size="icon"
                      variant="outline"
                      className="h-7 w-7"
                      onClick={() => changeQty(l.key, 1)}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                  <div className="w-20 text-right text-sm font-medium">
                    {money(Math.round(l.unit_price * l.quantity * 100) / 100)}
                  </div>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    onClick={() => removeLine(l.key)}
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {lines.length > 0 && (
            <div className="space-y-1 rounded-md border bg-muted p-3 text-sm">
              {vatGroups.map(([rate, g]) => (
                <div key={rate} className="flex justify-between text-muted-foreground">
                  <span>
                    {t("sales.net")} {rate}% / {t("sales.vat")}
                  </span>
                  <span>
                    {money(Math.round(g.net * 100) / 100)} ·{" "}
                    {money(Math.round(g.vat * 100) / 100)}
                  </span>
                </div>
              ))}
              <div className="mt-2 flex justify-between border-t pt-2 text-base font-semibold">
                <span>{t("sales.total")}</span>
                <span>{money(totals.amount)}</span>
              </div>
            </div>
          )}

          <Button
            className="h-12 w-full text-base"
            disabled={loading || !selectedClientId || lines.length === 0}
            onClick={checkout}
          >
            {loading ? t("sales.adding") : `${t("pos.checkout")} · ${money(totals.amount)}`}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
