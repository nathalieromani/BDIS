export const inputClass =
  "w-full rounded-md border border-neutral-300 px-3 py-2 text-sm outline-none focus:border-neutral-900";
export const buttonClass =
  "w-full rounded-md bg-neutral-900 px-3 py-2 text-sm font-medium text-white disabled:opacity-50";

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{message}</p>;
}

export function FormNotice({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="rounded-md bg-green-50 p-2 text-sm text-green-700">{message}</p>;
}
