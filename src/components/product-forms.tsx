"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, FormError, inputClass } from "@/components/auth-form";
import { Card } from "@/components/ui";

export function ProductForms({
  companyId,
  products,
}: {
  companyId: string;
  products: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function addProduct(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { error } = await createClient().from("products").insert({
      company_id: companyId,
      name: String(f.get("name")),
      category: String(f.get("category") || "") || null,
    });
    if (error) setError(error.message);
    else {
      setError(null);
      (e.target as HTMLFormElement).reset();
      router.refresh();
    }
  }

  async function addRecord(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const { error } = await createClient().from("product_history").insert({
      company_id: companyId,
      product_id: String(f.get("product")),
      period: String(f.get("period")) + "-01",
      units_sold: Number(f.get("units")),
      revenue: Number(f.get("revenue")),
      cost: Number(f.get("cost")),
    });
    if (error) setError(error.message);
    else {
      setError(null);
      (e.target as HTMLFormElement).reset();
      router.refresh();
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title="Add a product">
        <form onSubmit={addProduct} className="space-y-2">
          <input name="name" required placeholder="Product name" className={inputClass} />
          <input name="category" placeholder="Category (optional)" className={inputClass} />
          <button className={buttonClass}>Add product</button>
        </form>
      </Card>
      <Card title="Add a monthly record">
        <form onSubmit={addRecord} className="space-y-2">
          <select name="product" required className={inputClass}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input name="period" type="month" required className={inputClass} />
          <input name="units" type="number" required placeholder="Units sold" className={inputClass} />
          <input name="revenue" type="number" required placeholder="Revenue" className={inputClass} />
          <input name="cost" type="number" required placeholder="Cost" className={inputClass} />
          <button className={buttonClass}>Add record</button>
        </form>
      </Card>
      <div className="md:col-span-2">
        <FormError message={error} />
      </div>
    </div>
  );
}
