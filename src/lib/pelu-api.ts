import { supabase } from "@/integrations/supabase/client";

export interface Client {
  id: number;
  name: string;
  phone: string | null;
  email: string | null;
  created_at: string;
}

export interface Product {
  id: number;
  name: string;
  price: number;
  vat_rate: number;
  category: string | null;
  color: string | null;
  sort_order: number;
  active: boolean;
}

export interface TransactionLine {
  id?: number;
  product_id?: number | null;
  description: string;
  quantity: number;
  unit_price: number;
  vat_rate: number;
  amount: number;
  net_amount: number;
  vat_amount: number;
}

export type PaymentMethod = "cash" | "card" | "transfer";

export interface Transaction {
  id: number;
  client_id: number;
  amount: number;
  net_amount: number | null;
  vat_rate: number | null;
  vat_amount: number | null;
  description: string | null;
  transaction_date: string;
  client_name: string;
  client_tax_id?: string | null;
  series: string | null;
  doc_number: number | null;
  doc_full_number: string | null;
  doc_type: "simplified" | "invoice" | "rectification" | string;
  rectifies_id: number | null;
  record_hash: string | null;
  prev_hash: string | null;
  issued_at: string | null;
  payment_method: PaymentMethod;
  lines: TransactionLine[];
  pending?: boolean;
}

export interface BusinessProfile {
  id: string;
  display_name: string | null;
  business_name: string | null;
  tax_id: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  logo_url: string | null;
}

export interface Totals {
  total: number;
  net_total: number;
  vat_total: number;
  count: number;
}

const num = (v: unknown): number => (v == null ? 0 : Number(v));

async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error("NOT_AUTHENTICATED");
  return data.user.id;
}

export function computeVat(gross: number, vatRate: number) {
  const net = Math.round((gross / (1 + vatRate / 100)) * 100) / 100;
  const vat = Math.round((gross - net) * 100) / 100;
  return { net, vat };
}

// -------- Clients --------
export async function getClients(): Promise<Client[]> {
  const { data, error } = await (supabase as any)
    .from("clients")
    .select("*")
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Client[];
}

export async function createClient(input: {
  name: string;
  phone?: string | null;
  email?: string | null;
}) {
  const { data, error } = await (supabase as any)
    .from("clients")
    .insert({
      user_id: await currentUserId(),
      name: input.name,
      phone: input.phone || null,
      email: input.email || null,
    })
    .select()
    .single();
  if (error) throw error;
  return data as Client;
}

export async function updateClient(
  id: number,
  input: { name: string; phone?: string | null; email?: string | null },
) {
  const { error } = await (supabase as any)
    .from("clients")
    .update({
      name: input.name,
      phone: input.phone || null,
      email: input.email || null,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deleteClient(id: number) {
  const { count, error: cErr } = await (supabase as any)
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("client_id", id);
  if (cErr) throw cErr;
  if ((count ?? 0) > 0) {
    const err = new Error("CLIENT_HAS_TRANSACTIONS") as Error & {
      hasTransactions?: boolean;
    };
    err.hasTransactions = true;
    throw err;
  }

  const { error } = await (supabase as any).from("clients").delete().eq("id", id);
  if (error) throw error;
}

// -------- Products (catalog) --------
function mapProduct(row: any): Product {
  return {
    id: row.id,
    name: row.name,
    price: num(row.price),
    vat_rate: num(row.vat_rate),
    category: row.category ?? null,
    color: row.color ?? null,
    sort_order: row.sort_order ?? 0,
    active: row.active ?? true,
  };
}

export async function getProducts(includeInactive = false): Promise<Product[]> {
  let q = (supabase as any)
    .from("products")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (!includeInactive) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map(mapProduct);
}

export async function createProduct(input: {
  name: string;
  price: number;
  vat_rate: number;
  category?: string | null;
  sort_order?: number;
}): Promise<Product> {
  const { data, error } = await (supabase as any)
    .from("products")
    .insert({
      user_id: await currentUserId(),
      name: input.name,
      price: input.price,
      vat_rate: input.vat_rate,
      category: input.category || null,
      sort_order: input.sort_order ?? 0,
    })
    .select()
    .single();
  if (error) throw error;
  return mapProduct(data);
}

export async function updateProduct(
  id: number,
  input: Partial<{
    name: string;
    price: number;
    vat_rate: number;
    category: string | null;
    sort_order: number;
    active: boolean;
  }>,
) {
  const { error } = await (supabase as any).from("products").update(input).eq("id", id);
  if (error) throw error;
}

export async function deleteProduct(id: number) {
  const { error } = await (supabase as any).from("products").delete().eq("id", id);
  if (error) throw error;
}

// -------- Transactions --------
function mapLine(row: any): TransactionLine {
  return {
    id: row.id,
    product_id: row.product_id ?? null,
    description: row.description ?? "",
    quantity: num(row.quantity),
    unit_price: num(row.unit_price),
    vat_rate: num(row.vat_rate),
    amount: num(row.amount),
    net_amount: num(row.net_amount),
    vat_amount: num(row.vat_amount),
  };
}

function mapTx(row: any): Transaction {
  return {
    id: row.id,
    client_id: row.client_id,
    amount: num(row.amount),
    net_amount: row.net_amount == null ? null : num(row.net_amount),
    vat_rate: row.vat_rate == null ? null : num(row.vat_rate),
    vat_amount: row.vat_amount == null ? null : num(row.vat_amount),
    description: row.description ?? null,
    transaction_date: row.transaction_date,
    client_name: row.clients?.name ?? "",
    series: row.series ?? null,
    doc_number: row.doc_number ?? null,
    doc_full_number: row.doc_full_number ?? null,
    doc_type: row.doc_type ?? "simplified",
    rectifies_id: row.rectifies_id ?? null,
    record_hash: row.record_hash ?? null,
    prev_hash: row.prev_hash ?? null,
    issued_at: row.issued_at ?? null,
    payment_method: (row.payment_method ?? "cash") as PaymentMethod,
    lines: (row.transaction_lines ?? []).map(mapLine),
  };
}

// -------- Business profile (issuer data for receipts/invoices) --------
export async function getMyProfile(): Promise<BusinessProfile | null> {
  const { data, error } = await (supabase as any)
    .from("profiles")
    .select("id, display_name, business_name, tax_id, address, city, postal_code, logo_url")
    .eq("id", await currentUserId())
    .maybeSingle();
  if (error) throw error;
  return (data ?? null) as BusinessProfile | null;
}

export async function updateMyProfile(
  input: Partial<Omit<BusinessProfile, "id">>,
): Promise<void> {
  const { error } = await (supabase as any)
    .from("profiles")
    .update(input)
    .eq("id", await currentUserId());
  if (error) throw error;
}

export async function getTransactions(opts: {
  date?: string; // YYYY-MM-DD
  month?: number;
  year?: number;
}): Promise<Transaction[]> {
  let q = (supabase as any)
    .from("transactions")
    .select("*, clients(name), transaction_lines(*)")
    .order("transaction_date", { ascending: false });

  if (opts.date) {
    const start = new Date(opts.date + "T00:00:00");
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    q = q.gte("transaction_date", start.toISOString()).lt("transaction_date", end.toISOString());
  } else if (opts.month && opts.year) {
    const start = new Date(Date.UTC(opts.year, opts.month - 1, 1));
    const end = new Date(Date.UTC(opts.year, opts.month, 1));
    q = q
      .gte("transaction_date", start.toISOString())
      .lt("transaction_date", end.toISOString());
  } else if (opts.year) {
    const start = new Date(Date.UTC(opts.year, 0, 1));
    const end = new Date(Date.UTC(opts.year + 1, 0, 1));
    q = q
      .gte("transaction_date", start.toISOString())
      .lt("transaction_date", end.toISOString());
  }
  const { data, error } = await q.limit(5000);
  if (error) throw error;
  return (data ?? []).map(mapTx);
}

export interface SaleLineInput {
  product_id?: number | null;
  description: string;
  quantity: number;
  unit_price: number; // gross, per unit
  vat_rate: number;
}

export interface SaleInput {
  client_id: number;
  description?: string | null;
  transaction_date: string;
  doc_type?: "simplified" | "invoice";
  payment_method?: PaymentMethod;
  lines: SaleLineInput[];
  client_uuid: string;
  offline_created_at?: string | null;
}

export function summarizeLines(lines: SaleLineInput[]) {
  const detailed = lines.map((l) => {
    const amount = Math.round(l.unit_price * l.quantity * 100) / 100;
    const { net, vat } = computeVat(amount, l.vat_rate);
    return { ...l, amount, net_amount: net, vat_amount: vat };
  });
  const amount = Math.round(detailed.reduce((s, l) => s + l.amount, 0) * 100) / 100;
  const net = Math.round(detailed.reduce((s, l) => s + l.net_amount, 0) * 100) / 100;
  const vat = Math.round(detailed.reduce((s, l) => s + l.vat_amount, 0) * 100) / 100;
  const rates = Array.from(new Set(detailed.map((l) => l.vat_rate)));
  return {
    detailed,
    amount,
    net,
    vat,
    vat_rate: rates.length === 1 ? (rates[0] ?? 0) : null,
  };
}

/** Insert a sale with its lines. Idempotent through client_uuid. */
export async function createSale(input: SaleInput): Promise<Transaction> {
  const { data, error } = await (supabase as any).rpc("create_sale_atomic", {
    p_client_id: input.client_id,
    p_description: input.description || null,
    p_transaction_date: input.transaction_date,
    p_doc_type: input.doc_type ?? "simplified",
    p_payment_method: input.payment_method ?? "cash",
    p_client_uuid: input.client_uuid,
    p_offline_created_at: input.offline_created_at ?? null,
    p_lines: input.lines.map((line) => ({
      product_id: line.product_id ?? null,
      description: line.description,
      quantity: line.quantity,
      unit_price: line.unit_price,
      vat_rate: line.vat_rate,
    })),
  });

  if (error) throw error;
  if (!data) throw new Error("SALE_CREATION_FAILED");

  return mapTx(data);
}


/**
 * Spanish anti-fraud law (Veri*factu): issued documents are immutable.
 * Corrections are made by issuing a corrective (rectificative) invoice that
 * reverses the original document, never by editing or deleting it.
 */
export async function createRectification(
  original: Transaction,
  reason?: string | null,
): Promise<Transaction> {
  const { data, error } = await (supabase as any).rpc(
    "create_rectification_atomic",
    {
      p_original_id: original.id,
      p_reason: reason ?? null,
    },
  );

  if (error) throw error;
  if (!data) throw new Error("RECTIFICATION_CREATION_FAILED");

  return mapTx(data);
}


// -------- Reports --------
export async function getTotals(opts: {
  date?: string;
  month?: number;
  year?: number;
}): Promise<Totals> {
  const rows = await getTransactions(opts);
  return rows.reduce<Totals>(
    (acc, r) => {
      acc.total += r.amount;
      acc.net_total += r.net_amount ?? 0;
      acc.vat_total += r.vat_amount ?? 0;
      acc.count += 1;
      return acc;
    },
    { total: 0, net_total: 0, vat_total: 0, count: 0 },
  );
}
