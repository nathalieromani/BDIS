export function PageShell({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-5xl">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description && <p className="mt-1 text-sm text-neutral-500">{description}</p>}
      <div className="mt-6 rounded-lg border border-dashed border-neutral-300 p-8 text-sm text-neutral-500">
        {children ?? "Placeholder: this page is not built yet."}
      </div>
    </div>
  );
}
