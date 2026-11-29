import { createClient } from "@/lib/supabase/server";
import { loadAll } from "@/lib/data";
import { pct, productStats } from "@/lib/advice";
import { Badge, Card, Empty, Page, money } from "@/components/ui";

export default async function PortfolioPage() {
  const { products, history } = await loadAll(await createClient());
  const stats = productStats(products, history);
  const order = { Push: 0, Fix: 1, "Retire / review": 2, Maintain: 3 } as const;
  stats.sort((a, b) => order[a.verdict] - order[b.verdict]);

  return (
    <Page title="Product Portfolio Advice" description="Which products to push, fix or retire, based on the last 3 months compared with the 3 before.">
      {stats.length === 0 ? (
        <Empty />
      ) : (
        <div className="space-y-3">
          {stats.map((s) => (
            <Card key={s.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-medium">
                  {s.name} <span className="text-xs text-neutral-400">{s.category}</span>
                </div>
                <Badge text={s.verdict} />
              </div>
              <p className="mt-2 text-sm text-neutral-600">{s.reason}</p>
              <div className="mt-2 flex flex-wrap gap-4 text-xs text-neutral-500">
                <span>Revenue (3 mo): {money(s.recentRevenue)}</span>
                <span>Growth: {s.growth === null ? "n/a" : pct(s.growth)}</span>
                <span>Margin: {s.margin === null ? "n/a" : pct(s.margin)}</span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </Page>
  );
}
