import { createClient } from "@/lib/supabase/server";
import { loadAll } from "@/lib/data";
import { productStats } from "@/lib/advice";
import { Empty, Page } from "@/components/ui";
import { Simulator } from "@/components/simulator";

export default async function SimulatorPage() {
  const { products, history } = await loadAll(await createClient());
  const stats = productStats(products, history)
    .filter((s) => s.monthlyUnits > 0)
    .map((s) => ({
      id: s.id,
      name: s.name,
      units: s.monthlyUnits,
      price: s.monthlyRevenue / s.monthlyUnits,
      unitCost: s.monthlyCost / s.monthlyUnits,
    }));

  return (
    <Page title="Decision Simulator" description="Test a what-if before you decide. Numbers start from your last 3 months.">
      {stats.length === 0 ? <Empty /> : <Simulator products={stats} />}
    </Page>
  );
}
