import { createClient } from "@/lib/supabase/server";
import { loadAll } from "@/lib/data";
import { managerStats, pct } from "@/lib/advice";
import { Card, Empty, Page } from "@/components/ui";

export default async function WorkloadPage() {
  const { work } = await loadAll(await createClient());
  const mgrs = managerStats(work).filter((m) => m.name !== "Unassigned");
  const maxOpen = Math.max(1, ...mgrs.map((m) => m.open));
  const ranked = [...mgrs].sort((a, b) => {
    const scoreA = a.open - (a.onTimeRate ?? 0.5) * 2;
    const scoreB = b.open - (b.onTimeRate ?? 0.5) * 2;
    return scoreA - scoreB;
  });
  const best = ranked[0];
  const busiest = [...mgrs].sort((a, b) => b.open - a.open)[0];

  return (
    <Page title="Resource & Workload Planner" description="Who has capacity, and who should take the next piece of work.">
      {mgrs.length === 0 ? (
        <Empty />
      ) : (
        <>
          <Card title="Recommendation">
            <p className="text-sm text-neutral-700">
              Give the next new task to <strong>{best.name}</strong>: {best.open} open {best.open === 1 ? "item" : "items"}
              {best.onTimeRate !== null ? " and " + pct(best.onTimeRate) + " on-time delivery" : ""}.
              {busiest && busiest.name !== best.name && busiest.open >= 4
                ? " Consider moving work away from " + busiest.name + " (" + busiest.open + " open items)."
                : ""}
            </p>
          </Card>
          <Card title="Current load">
            <div className="space-y-3">
              {mgrs.map((m) => (
                <div key={m.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium">{m.name}</span>
                    <span className="text-neutral-500">{m.open} open, {m.overdue} overdue</span>
                  </div>
                  <div className="h-2 rounded bg-neutral-100">
                    <div className={"h-2 rounded " + (m.open >= 4 ? "bg-red-500" : "bg-neutral-800")} style={{ width: (m.open / maxOpen) * 100 + "%" }} />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </Page>
  );
}
