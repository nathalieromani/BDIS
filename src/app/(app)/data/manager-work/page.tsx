import { createClient } from "@/lib/supabase/server";
import { loadAll, loadCompany } from "@/lib/data";
import { isDone, isOverdue } from "@/lib/advice";
import { Badge, Card, Page } from "@/components/ui";
import { WorkForm } from "@/components/work-form";

export default async function ManagerWorkPage() {
  const supabase = await createClient();
  const company = await loadCompany(supabase);
  const { work } = await loadAll(supabase);

  return (
    <Page title="Manager Work" description="Projects, tasks and decisions, with their dates and outcomes.">
      {company && <WorkForm companyId={company.companyId} />}
      <Card title={"Work items (" + work.length + ")"}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs uppercase text-neutral-400">
              <tr>
                <th className="py-2">Title</th>
                <th>Manager</th>
                <th>Type</th>
                <th>Due</th>
                <th>Status</th>
                <th>Outcome</th>
              </tr>
            </thead>
            <tbody>
              {work.map((w) => (
                <tr key={w.id} className="border-t border-neutral-100">
                  <td className="py-2 font-medium">{w.title}</td>
                  <td>{w.manager_name}</td>
                  <td>{w.kind}</td>
                  <td>{w.due_date}</td>
                  <td>{isDone(w) ? <Badge text="Maintain" /> : isOverdue(w) ? <Badge text="High" /> : <Badge text="Low" />}</td>
                  <td className="text-neutral-600">{w.outcome}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </Page>
  );
}
