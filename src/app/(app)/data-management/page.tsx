import { createClient } from "@/lib/supabase/server";
import { loadCompany } from "@/lib/data";
import { Card, Page } from "@/components/ui";
import { CsvImport } from "@/components/csv-import";

export default async function DataManagementPage() {
  const company = await loadCompany(await createClient());
  return (
    <Page title="Data Management" description="Import your company's history, or download it.">
      {company && <CsvImport companyId={company.companyId} />}
      <Card title="Export">
        <a href="/api/export" className="inline-block rounded-md bg-neutral-900 px-4 py-2 text-sm font-medium text-white">
          Download product history (CSV)
        </a>
      </Card>
    </Page>
  );
}
