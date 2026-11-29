import { createClient } from "@/lib/supabase/server";
import { loadAll } from "@/lib/data";
import { managerStats, productStats, risks } from "@/lib/advice";
import { Badge, Card, Page } from "@/components/ui";

export default async function RisksPage() {
  const { products, history, work } = await loadAll(await createClient());
  const list = risks(productStats(products, history), managerStats(work), work);

  return (
    <Page title="Risk & Early Warnings" description="Problems to act on, ranked by urgency.">
      {list.length === 0 ? (
        <Card>
          <p className="text-sm text-neutral-600">No warnings right now. Everything looks on track.</p>
        </Card>
      ) : (
        <div className="space-y-3">
          {list.map((r, i) => (
            <Card key={i}>
              <div className="flex items-center justify-between gap-2">
                <div className="font-medium">{r.title}</div>
                <Badge text={r.level} />
              </div>
              <p className="mt-1 text-sm text-neutral-600">{r.detail}</p>
            </Card>
          ))}
        </div>
      )}
    </Page>
  );
}
