"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { buttonClass, FormError, inputClass } from "@/components/auth-form";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.updateUser({ password });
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
      <h1 className="text-xl font-semibold">Reset password</h1>
      <p className="mt-1 text-sm text-neutral-500">Choose a new password.</p>
      <form onSubmit={onSubmit} className="mt-4 space-y-3">
        <FormError message={error} />
        <input className={inputClass} type="password" placeholder="New password (8+ characters)" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <button className={buttonClass} disabled={loading}>
          {loading ? "Saving..." : "Save new password"}
        </button>
      </form>
    </div>
  );
}
