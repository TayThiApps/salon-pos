import type { BusinessProfile, Transaction } from "@/lib/pelu-api";

export type PaperFormat = "a4" | "t80" | "t58";

const STORAGE_KEY = "pos.print.paper";

export function getPaperFormat(): PaperFormat {
  if (typeof window === "undefined") return "t80";
  const v = window.localStorage.getItem(STORAGE_KEY);
  return v === "a4" || v === "t80" || v === "t58" ? v : "t80";
}

export function setPaperFormat(v: PaperFormat) {
  if (typeof window !== "undefined") window.localStorage.setItem(STORAGE_KEY, v);
}

export interface PrintLabels {
  simplified: string;
  invoice: string;
  rectification: string;
  number: string;
  date: string;
  issuer: string;
  customer: string;
  concept: string;
  base: string;
  vat: string;
  total: string;
  rectifiesRef: string;
  legend: string;
  hash: string;
  qty?: string;
  payment?: string;
  paymentValue?: string;
  provisional?: string;
}

function esc(s: unknown): string {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string,
  );
}

const widths: Record<PaperFormat, string> = {
  a4: "A4",
  t80: "80mm auto",
  t58: "58mm auto",
};

export function buildDocumentHtml(opts: {
  tx: Transaction;
  profile: BusinessProfile | null;
  paper: PaperFormat;
  labels: PrintLabels;
  locale: string;
  currency?: string;
}): string {
  const { tx, profile, paper, labels, locale } = opts;
  const money = (n: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: opts.currency ?? "EUR",
    }).format(n);
  const dt = new Date(tx.issued_at ?? tx.transaction_date);
  const dateStr = new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(dt);

  const isTicket = paper !== "a4";
  const title =
    tx.doc_type === "rectification"
      ? labels.rectification
      : tx.doc_type === "invoice"
        ? labels.invoice
        : labels.simplified;

  const issuer = [
    profile?.business_name || profile?.display_name || "",
    profile?.tax_id ? `${profile.tax_id}` : "",
    profile?.address || "",
    [profile?.postal_code, profile?.city].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .map((l) => `<div>${esc(l)}</div>`)
    .join("");

  const lines = tx.lines ?? [];
  const vatGroups: Array<[number, { net: number; vat: number }]> = (() => {
    const map = new Map<number, { net: number; vat: number }>();
    if (lines.length > 0) {
      for (const l of lines) {
        const g = map.get(l.vat_rate) ?? { net: 0, vat: 0 };
        g.net += l.net_amount;
        g.vat += l.vat_amount;
        map.set(l.vat_rate, g);
      }
    } else {
      map.set(tx.vat_rate ?? 0, { net: tx.net_amount ?? 0, vat: tx.vat_amount ?? 0 });
    }
    return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
  })();

  const body = `
    <div class="doc">
      <div class="head">
        <div class="issuer">${
          profile?.logo_url
            ? `<img class="logo" src="${esc(profile.logo_url)}" alt="" />`
            : ""
        }${issuer || "&nbsp;"}</div>
        <div class="meta">
          <div class="title">${esc(title)}</div>
          <div>${esc(labels.number)}: <strong>${esc(tx.doc_full_number ?? "-")}</strong></div>
          <div>${esc(labels.date)}: ${esc(dateStr)}</div>
          ${
            tx.rectifies_id
              ? `<div>${esc(labels.rectifiesRef)}: #${esc(tx.rectifies_id)}</div>`
              : ""
          }
        </div>
      </div>

      ${
        !isTicket || tx.doc_type !== "simplified"
          ? `<div class="cust"><div class="lbl">${esc(labels.customer)}</div><div>${esc(
              tx.client_name,
            )}</div></div>`
          : ""
      }

      <table>
        <thead>
          <tr><th>${esc(labels.concept)}</th><th class="c">${esc(labels.qty ?? "x")}</th><th class="r">${esc(labels.total)}</th></tr>
        </thead>
        <tbody>
          ${
            lines.length > 0
              ? lines
                  .map(
                    (l) =>
                      `<tr><td>${esc(l.description)}</td><td class="c">${esc(l.quantity)}</td><td class="r">${esc(
                        money(l.amount),
                      )}</td></tr>`,
                  )
                  .join("")
              : `<tr><td>${esc(tx.description || labels.concept)}</td><td class="c">1</td><td class="r">${esc(
                  money(tx.amount),
                )}</td></tr>`
          }
        </tbody>
      </table>

      <div class="totals">
        ${vatGroups
          .map(
            ([rate, g]) =>
              `<div><span>${esc(labels.base)} / ${esc(labels.vat)} ${esc(rate)}%</span><span>${esc(
                money(Math.round(g.net * 100) / 100),
              )} / ${esc(money(Math.round(g.vat * 100) / 100))}</span></div>`,
          )
          .join("")}
        ${
          labels.payment && labels.paymentValue
            ? `<div><span>${esc(labels.payment)}</span><span>${esc(labels.paymentValue)}</span></div>`
            : ""
        }
        <div class="grand"><span>${esc(labels.total)}</span><span>${esc(
          money(tx.amount),
        )}</span></div>
      </div>

      <div class="foot">
        <div>${esc(labels.legend)}</div>
        ${tx.doc_full_number || !labels.provisional ? "" : `<div class="prov">${esc(labels.provisional)}</div>`}
        <div class="hash">${esc(labels.hash)}: ${esc((tx.record_hash ?? "").slice(0, 32))}</div>
      </div>
    </div>`;

  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(tx.doc_full_number ?? title)}</title>
<style>
  @page { size: ${widths[paper]}; margin: ${isTicket ? "3mm" : "18mm"}; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: ${isTicket ? "'Courier New', monospace" : "system-ui, -apple-system, Segoe UI, sans-serif"}; color:#000; font-size:${isTicket ? "11px" : "13px"}; }
  .doc { width: ${paper === "t58" ? "52mm" : paper === "t80" ? "74mm" : "100%"}; }
  .head { display:${isTicket ? "block" : "flex"}; justify-content:space-between; gap:16px; margin-bottom:${isTicket ? "6px" : "20px"}; text-align:${isTicket ? "center" : "left"}; }
  .logo { max-height:${isTicket ? "18mm" : "24mm"}; max-width:100%; object-fit:contain; margin-bottom:4px; }
  .issuer div:first-of-type { font-weight:700; font-size:${isTicket ? "13px" : "18px"}; }
  .meta { margin-top:${isTicket ? "6px" : "0"}; text-align:${isTicket ? "center" : "right"}; }
  .title { font-weight:700; text-transform:uppercase; margin-bottom:2px; }
  .cust { margin:${isTicket ? "6px 0" : "0 0 16px"}; }
  .cust .lbl { font-size:10px; text-transform:uppercase; opacity:.7; }
  table { width:100%; border-collapse:collapse; margin-top:6px; }
  th, td { text-align:left; padding:${isTicket ? "2px 0" : "6px 4px"}; border-bottom:1px ${isTicket ? "dashed" : "solid"} #999; }
  .r { text-align:right; }
  .c { text-align:center; width:12%; }
  .prov { font-weight:700; text-transform:uppercase; }
  .totals { margin-top:6px; }
  .totals div { display:flex; justify-content:space-between; padding:1px 0; }
  .totals .grand { font-weight:700; border-top:1px solid #000; margin-top:4px; padding-top:4px; }
  .foot { margin-top:${isTicket ? "8px" : "24px"}; font-size:9px; text-align:center; line-height:1.35; }
  .hash { word-break:break-all; margin-top:3px; }
</style></head><body>${body}</body></html>`;
}

export function printHtml(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument;
  if (!doc) return;
  doc.open();
  doc.write(html);
  doc.close();
  const run = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    window.setTimeout(() => iframe.remove(), 1000);
  };
  if (doc.readyState === "complete") window.setTimeout(run, 100);
  else iframe.onload = () => window.setTimeout(run, 100);
}
