"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-5xl font-bold">500</p>
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="text-sm text-neutral-500">An unexpected error happened. Please try again.</p>
      <button onClick={() => reset()} className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white">
        Try again
      </button>
    </main>
  );
}
