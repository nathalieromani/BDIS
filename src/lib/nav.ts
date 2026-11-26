export type NavItem = { label: string; href: string };
export type NavSection = { title: string; items: NavItem[] };

export const appNav: NavSection[] = [
  {
    title: "Core",
    items: [
      { label: "Dashboard", href: "/dashboard" },
      { label: "Search", href: "/search" },
      { label: "Notifications", href: "/notifications" },
    ],
  },
  {
    title: "Advice",
    items: [
      { label: "Performance Insights", href: "/advice/performance" },
      { label: "Product Portfolio", href: "/advice/portfolio" },
      { label: "Risks & Warnings", href: "/advice/risks" },
      { label: "Workload Planner", href: "/advice/workload" },
      { label: "Decision Simulator", href: "/advice/simulator" },
    ],
  },
  {
    title: "Company data",
    items: [
      { label: "Product History", href: "/data/products" },
      { label: "Manager Work", href: "/data/manager-work" },
      { label: "Import / Export", href: "/data-management" },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Profile", href: "/profile" },
      { label: "Settings", href: "/settings" },
      { label: "Security", href: "/security" },
      { label: "Billing", href: "/billing" },
      { label: "Team", href: "/team" },
      { label: "Integrations", href: "/integrations" },
      { label: "Activity Log", href: "/activity-log" },
    ],
  },
  {
    title: "Support",
    items: [
      { label: "Help & FAQ", href: "/help" },
      { label: "Contact", href: "/contact" },
    ],
  },
];

export const adminNav: NavSection[] = [
  {
    title: "Admin",
    items: [
      { label: "Admin Panel", href: "/admin" },
      { label: "Users", href: "/admin/users" },
      { label: "Content & Data", href: "/admin/data" },
    ],
  },
  { title: "Back", items: [{ label: "Back to app", href: "/dashboard" }] },
];
