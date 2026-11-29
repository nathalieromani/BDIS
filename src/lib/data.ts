import type { SupabaseClient } from "@supabase/supabase-js";

export type Product = {
  id: string;
  name: string;
  category: string | null;
  status: string;
  launched_on: string | null;
};
export type History = {
  product_id: string;
  period: string;
  units_sold: number | null;
  revenue: number | null;
  cost: number | null;
};
export type Work = {
  id: string;
  manager_name: string | null;
  title: string;
  kind: string;
  status: string;
  start_date: string | null;
  due_date: string | null;
  completed_on: string | null;
  outcome: string | null;
};

export async function loadCompany(supabase: SupabaseClient) {
  const { data } = await supabase
    .from("memberships")
    .select("company_id, role, companies(name)")
    .limit(1);
  const m = data?.[0] as
    | { company_id: string; role: string; companies: { name: string } | { name: string }[] | null }
    | undefined;
  if (!m) return null;
  const name = Array.isArray(m.companies) ? m.companies[0]?.name : m.companies?.name;
  return { companyId: m.company_id, role: m.role, name: name ?? "Your company" };
}

export async function loadAll(supabase: SupabaseClient) {
  const [p, h, w] = await Promise.all([
    supabase.from("products").select("*").order("name"),
    supabase.from("product_history").select("*").order("period"),
    supabase.from("manager_work").select("*").order("due_date"),
  ]);
  const history = ((h.data ?? []) as History[]).map((r) => ({
    ...r,
    units_sold: Number(r.units_sold ?? 0),
    revenue: Number(r.revenue ?? 0),
    cost: Number(r.cost ?? 0),
  }));
  return {
    products: (p.data ?? []) as Product[],
    history,
    work: (w.data ?? []) as Work[],
  };
}
