import { createFileRoute } from "@tanstack/react-router";
import * as React from "react";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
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
import { Pencil, Trash2 } from "lucide-react";
import {
  createProduct,
  deleteProduct,
  getProducts,
  updateProduct,
  type Product,
} from "@/lib/pelu-api";
import { cacheData } from "@/lib/offline";
import { toast } from "sonner";
import { useFormat, useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/_authenticated/catalog")({
  head: () => ({
    meta: [
      { title: "Catalog — POS For Small Businesses" },
      {
        name: "description",
        content: "Manage the products and services shown as quick buttons on the till.",
      },
      { property: "og:title", content: "Catalog — POS For Small Businesses" },
      {
        property: "og:description",
        content: "Manage the products and services shown as quick buttons on the till.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CatalogPage,
});

function CatalogPage() {
  const { t } = useI18n();
  const { money } = useFormat();
  const [products, setProducts] = React.useState<Product[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editing, setEditing] = React.useState<Product | null>(null);
  const [name, setName] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [vatRate, setVatRate] = React.useState("21");
  const [category, setCategory] = React.useState("");

  const load = React.useCallback(() => {
    setLoading(true);
    getProducts(true)
      .then((p) => {
        setProducts(p);
        cacheData(
          "products",
          p.filter((x) => x.active),
        );
      })
      .catch((e) => toast.error(String(e.message ?? e)))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(load, [load]);

  function reset() {
    setEditing(null);
    setName("");
    setPrice("");
    setVatRate("21");
    setCategory("");
  }

  function startEdit(p: Product) {
    setEditing(p);
    setName(p.name);
    setPrice(String(p.price));
    setVatRate(String(p.vat_rate));
    setCategory(p.category ?? "");
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = parseFloat(price);
    if (!name.trim() || isNaN(value)) return;
    try {
      if (editing) {
        await updateProduct(editing.id, {
          name: name.trim(),
          price: value,
          vat_rate: parseFloat(vatRate),
          category: category.trim() || null,
        });
      } else {
        await createProduct({
          name: name.trim(),
          price: value,
          vat_rate: parseFloat(vatRate),
          category: category.trim() || null,
        });
      }
      toast.success(t("catalog.saved"));
      reset();
      load();
    } catch (e: any) {
      toast.error(e.message ?? t("common.error"));
    }
  }

  async function onDelete(p: Product) {
    if (!window.confirm(t("catalog.confirmDelete", { name: p.name }))) return;
    try {
      await deleteProduct(p.id);
      toast.success(t("catalog.deleted"));
      load();
    } catch {
      await updateProduct(p.id, { active: false });
      toast.success(t("catalog.deactivated"));
      load();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t("catalog.title")}</h1>
        <p className="text-muted-foreground">{t("catalog.subtitle")}</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{editing ? t("catalog.edit") : t("catalog.new")}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="pname">{t("catalog.name")}</Label>
                <Input id="pname" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="pprice">{t("catalog.price")}</Label>
                  <Input
                    id="pprice"
                    type="number"
                    step="0.01"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
                <div className="space-y-2">
                  <Label>{t("sales.vatRate")}</Label>
                  <Select value={vatRate} onValueChange={setVatRate}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">0%</SelectItem>
                      <SelectItem value="4">4%</SelectItem>
                      <SelectItem value="10">10%</SelectItem>
                      <SelectItem value="21">21%</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="pcat">{t("catalog.category")}</Label>
                <Input id="pcat" value={category} onChange={(e) => setCategory(e.target.value)} />
              </div>
              <div className="flex gap-2">
                <Button type="submit" className="flex-1">
                  {t("common.save")}
                </Button>
                {editing && (
                  <Button type="button" variant="outline" onClick={reset}>
                    {t("catalog.cancel")}
                  </Button>
                )}
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("catalog.list")}</CardTitle>
            <CardDescription>{t("catalog.count", { n: products.length })}</CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="py-8 text-center text-muted-foreground">{t("common.loading")}</div>
            ) : products.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">{t("catalog.empty")}</div>
            ) : (
              <div className="divide-y">
                {products.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {p.name}
                        {!p.active && (
                          <span className="ml-2 text-xs text-muted-foreground">
                            ({t("catalog.inactive")})
                          </span>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {money(p.price)} · {t("sales.vat")} {p.vat_rate}%
                        {p.category ? ` · ${p.category}` : ""}
                      </div>
                    </div>
                    <Button size="icon" variant="ghost" onClick={() => startEdit(p)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => onDelete(p)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
