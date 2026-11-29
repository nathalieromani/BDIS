import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { loadAll, loadCompany } from "@/lib/data";
import { isOverdue, managerStats, pct, productStats, risks } from "@/lib/advice";
import { Badge, Card, Empty, Page, Stat, money } from "@/components/ui";

export default async function DashboardPage() {
  const supabase = await createClient();
  const company = await loadCompany(supabase);
  const { products, history, work } = await loadAll(supabase);
  const stats = productStats(products, history);
  const mgrs = managerStats(work);
  const rs = risks(stats, mgrs, work);

  const recent = stats.reduce((a, s) => a + s.recentRevenue, 0);
  const prev = stats.reduce((a, s) => a + s.previousRevenue, 0);
  const growth = prev > 0 ? (recent - prev) / prev : null;
  const open = work.filter((w) => w.status !== "done" && !w.completed_on).length;
  const overdue = work.filter(isOverdue).length;
  const top = stats.filter((s) => s.verdict === "Push")[0];
  const worst = stats.filter((s) => s.verdict === "Retire / review" || s.verdict === "Fix")[0];

  return (
    <Page title={"Welcome, " + (company?.name ?? "")} description="Your company at a glance, with the advice that matters most right now.">
      {products.length === 0 ? (
        <Empty />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Revenue (last 3 months)" value={money(recent)} sub={growth === null ? undefined : (growth >= 0 ? "+" : "") + pct(growth) + " vs previous 3 months"} />
            <Stat label="Products" value={String(products.length)} />
            <Stat label="Open work items" value={String(open)} />
            <Stat label="Overdue" value={String(overdue)} sub={overdue > 0 ? "Needs attention" : "All on track"} />
          </div>

          <Card title="Top advice for the manager">
            <ul className="space-y-2 text-sm">
              {top && (
                <li>
                  <Badge text="Push" /> <strong>{top.name}</strong>: {top.reason}
                </li>
              )}
              {worst && (
                <li>
                  <Badge text={worst.verdict} /> <strong>{worst.name}</strong>: {worst.reason}
                </li>
              )}
              {rs[0] && (
                <li>
                  <Badge text={rs[0].level} /> <strong>{rs[0].title}</strong>: {rs[0].detail}
                </li>
              )}
            </ul>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["/advice/performance", "Performance Insights"],
              ["/advice/portfolio", "Product Portfolio Advice"],
              ["/advice/risks", "Risk & Early Warnings"],
              ["/advice/workload", "Workload Planner"],
              ["/advice/simulator", "Decision Simulator"],
            ].map(([href, label]) => (
              <Link key={href} href={href} className="rounded-lg border border-neutral-200 bg-white p-4 text-sm font-medium hover:bg-neutral-50">
                {label} →
              </Link>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
