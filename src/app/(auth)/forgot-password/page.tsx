"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, FormError, FormNotice, inputClass } from "@/components/auth-form";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + "/auth/callback?next=/reset-password",
    });
    setLoading(false);
    if (error) setError(error.message);
    else setNotice("If that email has an account, a reset link is on its way.");
  }

  return (
    <div>
      <h1 className="text-xl font-semibold">Forgot password</h1>
      <p className="mt-1 text-sm text-neutral-500">We will email you a reset link.</p>
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <FormError message={error} />
        <FormNotice message={notice} />
        <input className={inputClass} type="email" placeholder="Email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <button className={buttonClass} disabled={loading}>
          {loading ? "Sending..." : "Send reset link"}
        </button>
      </form>
      <Link href="/login" className="mt-4 inline-block text-sm text-neutral-600 hover:underline">
        Back to log in
      </Link>
    </div>
  );
}
