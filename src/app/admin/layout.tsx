import { Sidebar } from "@/components/sidebar";
import { adminNav } from "@/lib/nav";

// TODO: only allow internal super-admins here
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen">
      <Sidebar sections={adminNav} brand="BDIS Admin" />
      <main className="flex-1 overflow-y-auto p-6">{children}</main>
    </div>
  );
}
