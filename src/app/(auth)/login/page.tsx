"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, FormError, inputClass } from "@/components/auth-form";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    setLoading(false);
    if (error) {
      setError(error.message);
      return;
    }
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div>
      <h1 className="text-xl font-semibold">Log in</h1>
      <p className="mt-1 text-sm text-neutral-500">Sign in to your BDIS workspace.</p>
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <FormError message={error} />
        <input className={inputClass} type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <input className={inputClass} type="password" placeholder="Password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className={buttonClass} disabled={loading}>
          {loading ? "Signing in..." : "Log in"}
        </button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link href="/forgot-password" className="text-neutral-600 hover:underline">
          Forgot password?
        </Link>
        <Link href="/sign-up" className="text-neutral-600 hover:underline">
          Create account
        </Link>
      </div>
    </div>
  );
}
