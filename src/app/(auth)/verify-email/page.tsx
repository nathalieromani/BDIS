import Link from "next/link";

export default function VerifyEmailPage() {
  return (
    <div>
      <h1 className="text-xl font-semibold">Check your email</h1>
      <p className="mt-2 text-sm text-neutral-600">
        We sent you a confirmation link. Click it to verify your email address, then log in.
      </p>
      <Link href="/login" className="mt-4 inline-block text-sm underline">
        Go to log in
      </Link>
    </div>
  );
}
