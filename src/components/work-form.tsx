"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, FormError, inputClass } from "@/components/auth-form";
import { Card } from "@/components/ui";

export function WorkForm({ companyId }: { companyId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const completed = String(f.get("completed") || "") || null;
    const { error } = await createClient().from("manager_work").insert({
      company_id: companyId,
      manager_name: String(f.get("manager")),
      title: String(f.get("title")),
      kind: String(f.get("kind")),
      status: completed ? "done" : "open",
      start_date: String(f.get("start") || "") || null,
      due_date: String(f.get("due") || "") || null,
      completed_on: completed,
      outcome: String(f.get("outcome") || "") || null,
    });
    if (error) setError(error.message);
    else {
      setError(null);
      (e.target as HTMLFormElement).reset();
      router.refresh();
    }
  }

  return (
    <Card title="Add manager work">
      <form onSubmit={onSubmit} className="grid gap-2 sm:grid-cols-2">
        <input name="manager" required placeholder="Manager name" className={inputClass} />
        <input name="title" required placeholder="Project / task / decision" className={inputClass} />
        <select name="kind" className={inputClass}>
          <option value="project">Project</option>
          <option value="task">Task</option>
          <option value="decision">Decision</option>
        </select>
        <input name="outcome" placeholder="Outcome (optional)" className={inputClass} />
        <label className="text-xs text-neutral-500">
          Start
          <input name="start" type="date" className={inputClass} />
        </label>
        <label className="text-xs text-neutral-500">
          Due
          <input name="due" type="date" className={inputClass} />
        </label>
        <label className="text-xs text-neutral-500">
          Completed on (leave empty if still open)
          <input name="completed" type="date" className={inputClass} />
        </label>
        <div className="flex items-end">
          <button className={buttonClass}>Add</button>
        </div>
        <div className="sm:col-span-2">
          <FormError message={error} />
        </div>
      </form>
    </Card>
  );
}
