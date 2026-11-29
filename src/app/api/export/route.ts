import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return new Response("Unauthorized", { status: 401 });

  const [{ data: products }, { data: history }] = await Promise.all([
    supabase.from("products").select("id,name"),
    supabase.from("product_history").select("*").order("period"),
  ]);
  const names = new Map((products ?? []).map((p) => [p.id, p.name]));
  const lines = ["product,period,units_sold,revenue,cost"];
  for (const h of history ?? []) {
    const name = String(names.get(h.product_id) ?? "").replace(/,/g, " ");
    lines.push([name, h.period, h.units_sold, h.revenue, h.cost].join(","));
  }
  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv",
      "Content-Disposition": "attachment; filename=product-history.csv",
    },
  });
}
