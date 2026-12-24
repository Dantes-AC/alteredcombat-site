/** Pay as crew see it. Nothing is shown until the title has an hourly rate. */
export const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;

export type PayBits = { base_cents: number | null; bump_cents: number | null; title_name: string | null; role_name: string | null };

export function payLine(p: PayBits): { rate: string; why: string } | null {
  if (p.base_cents == null) return null;
  const bump = p.bump_cents ?? 0;
  return {
    rate: `${money(p.base_cents + bump)} an hour`,
    why: bump ? `${money(p.base_cents)} for ${p.title_name ?? "this title"}, plus ${money(bump)} for ${p.role_name ?? "this role"}` : "",
  };
}

/** "18" or "18.50" or "$18.50" to cents. Empty means not set. */
export function parseMoney(raw: string): number | null | "bad" {
  const v = raw.replace(/[$,\s]/g, "");
  if (!v) return null;
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(v)) return "bad";
  return Math.round(Number(v) * 100);
}

