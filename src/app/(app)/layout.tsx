import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { appNav } from "@/lib/nav";

// TODO: add a route guard here that redirects logged-out users to /login
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen">
      <Sidebar sections={appNav} brand="BDIS" />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
