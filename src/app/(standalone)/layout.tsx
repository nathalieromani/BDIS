export default function StandaloneLayout({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto min-h-screen max-w-3xl p-6">{children}</main>;
}
