"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavSection } from "@/lib/nav";

export function Sidebar({ sections, brand }: { sections: NavSection[]; brand: string }) {
  const pathname = usePathname();
  return (
    <aside className="hidden w-60 shrink-0 overflow-y-auto border-r border-neutral-200 bg-neutral-50 p-4 md:block">
      <div className="mb-6 text-lg font-bold">{brand}</div>
      {sections.map((s) => (
        <div key={s.title} className="mb-5">
          <div className="mb-1 px-2 text-xs font-semibold uppercase tracking-wide text-neutral-400">
            {s.title}
          </div>
          {s.items.map((i) => {
            const active = pathname === i.href;
            return (
              <Link
                key={i.href}
                href={i.href}
                className={
                  "block rounded-md px-2 py-1.5 text-sm " +
                  (active
                    ? "bg-neutral-900 font-medium text-white"
                    : "text-neutral-700 hover:bg-neutral-200")
                }
              >
                {i.label}
              </Link>
            );
          })}
        </div>
      ))}
    </aside>
  );
}
