import type { History, Product, Work } from "@/lib/data";

export type Verdict = "Push" | "Maintain" | "Fix" | "Retire / review";

export type ProductStat = {
  id: string;
  name: string;
  category: string | null;
  recentRevenue: number;
  previousRevenue: number;
  growth: number | null;
  margin: number | null;
  monthlyUnits: number;
  monthlyRevenue: number;
  monthlyCost: number;
  verdict: Verdict;
  reason: string;
};

function sum(rows: History[], key: "revenue" | "cost" | "units_sold") {
  return rows.reduce((a, r) => a + Number(r[key] ?? 0), 0);
}

export function productStats(products: Product[], history: History[]): ProductStat[] {
  return products.map((p) => {
    const rows = history
      .filter((h) => h.product_id === p.id)
      .sort((a, b) => a.period.localeCompare(b.period));
    const recent = rows.slice(-3);
    const previous = rows.slice(-6, -3);
    const recentRevenue = sum(recent, "revenue");
    const previousRevenue = sum(previous, "revenue");
    const recentCost = sum(recent, "cost");
    const growth = previousRevenue > 0 ? (recentRevenue - previousRevenue) / previousRevenue : null;
    const margin = recentRevenue > 0 ? (recentRevenue - recentCost) / recentRevenue : null;
    const n = Math.max(recent.length, 1);

    let verdict: Verdict = "Maintain";
    let reason = "Stable results. Keep going and watch the trend.";
    if (rows.length < 3) {
      reason = "Not enough history yet (need at least 3 months).";
    } else if (growth !== null && margin !== null) {
      if (growth < -0.1 && margin < 0.4) {
        verdict = "Retire / review";
        reason = "Sales fell " + pct(-growth) + " and margin is only " + pct(margin) + ". Consider phasing it out or a major rethink.";
      } else if (growth < -0.05) {
        verdict = "Fix";
        reason = "Sales are declining (" + pct(growth) + "). Find out why before investing more.";
      } else if (margin < 0.3) {
        verdict = "Fix";
        reason = "Margin is low (" + pct(margin) + "). Review pricing or cut costs.";
      } else if (growth > 0.05) {
        verdict = "Push";
        reason = "Sales grew " + pct(growth) + " with a healthy " + pct(margin) + " margin. Worth more marketing and stock.";
      }
    }
    return {
      id: p.id,
      name: p.name,
      category: p.category,
      recentRevenue,
      previousRevenue,
      growth,
      margin,
      monthlyUnits: sum(recent, "units_sold") / n,
      monthlyRevenue: recentRevenue / n,
      monthlyCost: recentCost / n,
      verdict,
      reason,
    };
  });
}

export function pct(x: number) {
  return (x * 100).toFixed(1) + "%";
}

const today = () => new Date().toISOString().slice(0, 10);
export const isDone = (w: Work) => w.status === "done" || !!w.completed_on;
export const isOverdue = (w: Work) => !isDone(w) && !!w.due_date && w.due_date < today();

export type ManagerStat = {
  name: string;
  open: number;
  overdue: number;
  completed: number;
  onTimeRate: number | null;
  avgDays: number | null;
};

export function managerStats(work: Work[]): ManagerStat[] {
  const names = Array.from(new Set(work.map((w) => w.manager_name || "Unassigned")));
  return names.map((name) => {
    const mine = work.filter((w) => (w.manager_name || "Unassigned") === name);
    const done = mine.filter(isDone);
    const withDates = done.filter((w) => w.due_date && w.completed_on);
    const onTime = withDates.filter((w) => w.completed_on! <= w.due_date!).length;
    const durations = done
      .filter((w) => w.start_date && w.completed_on)
      .map((w) => (new Date(w.completed_on!).getTime() - new Date(w.start_date!).getTime()) / 86400000);
    return {
      name,
      open: mine.filter((w) => !isDone(w)).length,
      overdue: mine.filter(isOverdue).length,
      completed: done.length,
      onTimeRate: withDates.length ? onTime / withDates.length : null,
      avgDays: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    };
  });
}

export type Risk = { level: "High" | "Medium" | "Low"; score: number; title: string; detail: string };

export function risks(products: ProductStat[], managers: ManagerStat[], work: Work[]): Risk[] {
  const out: Risk[] = [];
  for (const w of work.filter(isOverdue)) {
    const days = Math.floor((Date.now() - new Date(w.due_date!).getTime()) / 86400000);
    out.push({
      level: days > 14 ? "High" : "Medium",
      score: days > 14 ? 80 + Math.min(days, 19) : 50 + days,
      title: "Delayed: " + w.title,
      detail: (w.manager_name || "Unassigned") + " is " + days + " days past the due date.",
    });
  }
  for (const m of managers) {
    if (m.open >= 4) {
      out.push({
        level: m.open >= 6 ? "High" : "Medium",
        score: 60 + m.open * 3,
        title: "Overloaded: " + m.name,
        detail: m.name + " has " + m.open + " open items. Consider moving some work to someone with capacity.",
      });
    }
  }
  for (const p of products) {
    if (p.growth !== null && p.growth < -0.1) {
      out.push({
        level: p.growth < -0.2 ? "High" : "Medium",
        score: 55 + Math.round(-p.growth * 100),
        title: "Falling sales: " + p.name,
        detail: "Revenue is down " + pct(-p.growth) + " compared with the previous 3 months.",
      });
    }
    if (p.margin !== null && p.margin < 0.2 && p.recentRevenue > 0) {
      out.push({
        level: "Medium",
        score: 50,
        title: "Thin margin: " + p.name,
        detail: "Margin is only " + pct(p.margin) + ". Small cost increases could make it lose money.",
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}
