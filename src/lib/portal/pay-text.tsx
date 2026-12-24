import { payLine, type PayBits } from "@/lib/portal/pay";

/** One line of pay for crew: the hourly rate, and why it's higher when the role adds to it. Nothing until a rate is set. */
export function PayText({ p }: { p: Partial<PayBits> }) {
  const line = payLine({ base_cents: p.base_cents ?? null, bump_cents: p.bump_cents ?? null, title_name: p.title_name ?? null, role_name: p.role_name ?? null });
  if (!line) return null;
  return (
    <p className="text-sm text-[#41C8F5]">
      Pay: {line.rate}{line.why && <span className="text-gray-300"> ({line.why})</span>}
    </p>
  );
}
