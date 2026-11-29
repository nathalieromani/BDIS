"use client";

import { useState } from "react";
import { Card, Stat, money } from "@/components/ui";

type P = { id: string; name: string; units: number; price: number; unitCost: number };

export function Simulator({ products }: { products: P[] }) {
  const [id, setId] = useState(products[0].id);
  const [priceChange, setPriceChange] = useState(10);
  const [costChange, setCostChange] = useState(0);
  const [elasticity, setElasticity] = useState(-1.2);

  const p = products.find((x) => x.id === id)!;
  const newPrice = p.price * (1 + priceChange / 100);
  const newUnitCost = p.unitCost * (1 + costChange / 100);
  const newUnits = Math.max(0, p.units * (1 + (elasticity * priceChange) / 100));

  const before = p.units * (p.price - p.unitCost);
  const after = newUnits * (newPrice - newUnitCost);
  const delta = after - before;
  const revBefore = p.units * p.price;
  const revAfter = newUnits * newPrice;

  const verdict =
    delta > 0
      ? "Likely good: monthly profit rises even though volume changes."
      : "Likely bad: monthly profit falls. Reconsider this change.";

  const inputCls = "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm";

  return (
    <div className="space-y-4">
      <Card title="Your decision">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            Product
            <select className={inputCls} value={id} onChange={(e) => setId(e.target.value)}>
              {products.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Price change (%)
            <input className={inputCls} type="number" value={priceChange} onChange={(e) => setPriceChange(Number(e.target.value))} />
          </label>
          <label className="text-sm">
            Unit cost change (%)
            <input className={inputCls} type="number" value={costChange} onChange={(e) => setCostChange(Number(e.target.value))} />
          </label>
          <label className="text-sm">
            Customer sensitivity to price (elasticity)
            <input className={inputCls} type="number" step="0.1" value={elasticity} onChange={(e) => setElasticity(Number(e.target.value))} />
          </label>
        </div>
        <p className="mt-2 text-xs text-neutral-500">
          Elasticity -1.2 means a 10% price rise loses about 12% of sales. It is an assumption you can change.
        </p>
      </Card>

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Monthly units" value={money(p.units) + " → " + money(newUnits)} />
        <Stat label="Monthly revenue" value={money(revBefore) + " → " + money(revAfter)} />
        <Stat label="Monthly profit" value={money(before) + " → " + money(after)} sub={(delta >= 0 ? "+" : "") + money(delta) + " per month"} />
      </div>

      <Card title="Advice">
        <p className="text-sm text-neutral-700">{verdict}</p>
      </Card>
    </div>
  );
}
