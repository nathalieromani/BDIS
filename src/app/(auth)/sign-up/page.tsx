export default function Page() {
  return (
    <div>
      <h1 className="text-xl font-semibold">Create your account</h1>
      <p className="mt-1 text-sm text-neutral-500">Register a new account for your company.</p>
      <form className="mt-2 space-y-3">
        <input className="w-full rounded-md border border-neutral-300 px-3 py-2 text-sm" placeholder="Email" type="email" />
        <button type="button" className="w-full rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white">
          Continue
        </button>
      </form>
    </div>
  );
}
