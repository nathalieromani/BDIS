import Link from "next/link";
import { LogoutButton } from "@/components/logout-button";
import { createClient } from "@/lib/supabase/server";

export async function Topbar() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <header className="flex h-14 items-center justify-between border-b border-neutral-200 px-6">
      <div className="text-sm text-neutral-500">{user?.email ?? "Your company"}</div>
      <div className="flex items-center gap-4 text-sm">
        <Link href="/notifications" className="hover:underline">
          Notifications
        </Link>
        <Link href="/profile" className="hover:underline">
          Profile
        </Link>
        <LogoutButton />
      </div>
    </header>
  );
}
