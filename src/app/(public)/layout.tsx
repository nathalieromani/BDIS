import Link from "next/link";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen">
      <header className="flex h-14 items-center justify-between border-b border-neutral-200 px-6">
        <Link href="/" className="font-bold">
          BDIS
        </Link>
        <nav className="flex gap-4 text-sm">
          <Link href="/help">Help</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      </header>
      <main className="p-6">{children}</main>
    </div>
  );
}
