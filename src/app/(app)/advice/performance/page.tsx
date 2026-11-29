import { createClient } from "@/lib/supabase/server";
import { loadAll } from "@/lib/data";
import { managerStats, pct } from "@/lib/advice";
import { Card, Empty, Page } from "@/components/ui";

export default async function PerformancePage() {
  const { work, history } = await loadAll(await createClient());
  const mgrs = managerStats(work);

  const months = Array.from(new Set(history.map((h) => h.period.slice(0, 7)))).sort();
  const revByMonth = months.map((m) => ({
    m,
    v: history.filter((h) => h.period.startsWith(m)).reduce((a, h) => a + Number(h.revenue ?? 0), 0),
  }));
  const max = Math.max(1, ...revByMonth.map((r) => r.v));

  return (
    <Page title="Performance Insights" description="How each manager is delivering, and how the company's revenue is trending.">
      {work.length === 0 && history.length === 0 ? (
        <Empty />
      ) : (
        <>
          <Card title="Managers">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-neutral-400">
                  <tr>
                    <th className="py-2">Manager</th>
                    <th>Completed</th>
                    <th>Open</th>
                    <th>Overdue</th>
                    <th>On-time rate</th>
                    <th>Avg days</th>
                    <th>Insight</th>
                  </tr>
                </thead>
                <tbody>
                  {mgrs.map((m) => {
                    let insight = "Steady.";
                    if (m.onTimeRate !== null && m.onTimeRate >= 0.8 && m.overdue === 0) insight = "Working well: delivers on time.";
                    else if (m.overdue >= 2 || (m.onTimeRate !== null && m.onTimeRate < 0.5)) insight = "Slipping: frequent delays. Check workload and blockers.";
                    return (
                      <tr key={m.name} className="border-t border-neutral-100">
                        <td className="py-2 font-medium">{m.name}</td>
                        <td>{m.completed}</td>
                        <td>{m.open}</td>
                        <td>{m.overdue}</td>
                        <td>{m.onTimeRate === null ? "n/a" : pct(m.onTimeRate)}</td>
                        <td>{m.avgDays === null ? "n/a" : m.avgDays.toFixed(0)}</td>
                        <td className="text-neutral-600">{insight}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
          <Card title="Revenue by month">
            <div className="flex h-40 items-end gap-2">
              {revByMonth.map((r) => (
                <div key={r.m} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <div className="w-full rounded-t bg-neutral-800" style={{ height: (r.v / max) * 85 + "%" }} title={String(Math.round(r.v))} />
                  <div className="text-[10px] text-neutral-400">{r.m.slice(5)}</div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </Page>
  );
}
