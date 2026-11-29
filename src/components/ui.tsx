export function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-neutral-200 bg-white p-4">
      {title && <h2 className="mb-3 text-sm font-semibold text-neutral-700">{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4">
      <div className="text-xs uppercase tracking-wide text-neutral-400">{label}</div>
      <div className="mt-1 text-2xl font-semibold">{value}</div>
      {sub && <div className="mt-1 text-xs text-neutral-500">{sub}</div>}
    </div>
  );
}

const colors: Record<string, string> = {
  Push: "bg-green-100 text-green-800",
  Maintain: "bg-neutral-100 text-neutral-700",
  Fix: "bg-amber-100 text-amber-800",
  "Retire / review": "bg-red-100 text-red-800",
  High: "bg-red-100 text-red-800",
  Medium: "bg-amber-100 text-amber-800",
  Low: "bg-neutral-100 text-neutral-700",
};

export function Badge({ text }: { text: string }) {
  return (
    <span className={"rounded-full px-2 py-0.5 text-xs font-medium " + (colors[text] ?? colors.Low)}>
      {text}
    </span>
  );
}

export function Page({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-neutral-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}

export function Empty() {
  return (
    <div className="rounded-lg border border-dashed border-neutral-300 p-8 text-center text-sm text-neutral-500">
      No data yet. Add products and history under Company data, or import a CSV file.
    </div>
  );
}

export const money = (n: number) => Math.round(n).toLocaleString("en-US");
