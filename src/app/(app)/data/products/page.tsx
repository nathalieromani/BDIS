import { createClient } from "@/lib/supabase/server";
import { loadAll, loadCompany } from "@/lib/data";
import { pct, productStats } from "@/lib/advice";
import { Badge, Card, Page, money } from "@/components/ui";
import { ProductForms } from "@/components/product-forms";

export default async function ProductsPage() {
  const supabase = await createClient();
  const company = await loadCompany(supabase);
  const { products, history } = await loadAll(supabase);
  const stats = productStats(products, history);

  return (
    <Page title="Product History" description="Your products and their monthly sales, costs and results.">
      {company && <ProductForms companyId={company.companyId} products={products.map((p) => ({ id: p.id, name: p.name }))} />}
      <Card title={"Products (" + products.length + ")"}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-400">
              <tr>
                <th className="py-2">Name</th>
                <th>Category</th>
                <th>Revenue (3 mo)</th>
                <th>Growth</th>
                <th>Margin</th>
                <th>Advice</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.id} className="border-t border-neutral-100">
                  <td className="py-2 font-medium">{s.name}</td>
                  <td>{s.category}</td>
                  <td>{money(s.recentRevenue)}</td>
                  <td>{s.growth === null ? "n/a" : pct(s.growth)}</td>
                  <td>{s.margin === null ? "n/a" : pct(s.margin)}</td>
                  <td>
                    <Badge text={s.verdict} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </Page>
  );
}
