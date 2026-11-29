"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, FormError, FormNotice } from "@/components/auth-form";
import { Card } from "@/components/ui";

export function CsvImport({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      const header = lines[0].split(",").map((h) => h.trim().toLowerCase());
      const idx = (n: string) => header.indexOf(n);
      for (const need of ["product", "period", "units_sold", "revenue", "cost"]) {
        if (idx(need) < 0) throw new Error("Missing column: " + need);
      }
      const rows = lines.slice(1).map((l) => l.split(",").map((c) => c.trim()));
      const supabase = createClient();

      const { data: existing } = await supabase.from("products").select("id,name");
      const map = new Map<string, string>((existing ?? []).map((p) => [p.name.toLowerCase(), p.id]));
      const names = Array.from(new Set(rows.map((r) => r[idx("product")])));
      for (const name of names) {
        if (!map.has(name.toLowerCase())) {
          const { data, error } = await supabase
            .from("products")
            .insert({ company_id: companyId, name })
            .select("id")
            .single();
          if (error) throw error;
          map.set(name.toLowerCase(), data.id);
        }
      }
      const records = rows.map((r) => {
        const period = r[idx("period")];
        return {
          company_id: companyId,
          product_id: map.get(r[idx("product")].toLowerCase()),
          period: period.length === 7 ? period + "-01" : period,
          units_sold: Number(r[idx("units_sold")]),
          revenue: Number(r[idx("revenue")]),
          cost: Number(r[idx("cost")]),
        };
      });
      const { error } = await supabase.from("product_history").insert(records);
      if (error) throw error;
      setNotice("Imported " + records.length + " rows.");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
    setBusy(false);
    e.target.value = "";
  }

  return (
    <Card title="Import product history (CSV)">
      <p className="mb-3 text-sm text-neutral-600">
        Columns required: <code>product, period, units_sold, revenue, cost</code>. The period can be 2026-03 or 2026-03-01.
        Products that do not exist yet are created automatically.
      </p>
      <FormError message={error} />
      <FormNotice message={notice} />
      <label className={buttonClass + " block cursor-pointer text-center"}>
        {busy ? "Importing..." : "Choose CSV file"}
        <input type="file" accept=".csv" className="hidden" onChange={onFile} disabled={busy} />
      </label>
    </Card>
  );
}
