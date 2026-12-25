import type { RequestKind, Status } from "./types";

export const rupees = (paise: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100);

export const feeLabel = (f: { name: string; kind: "percent" | "flat"; value: number }) => (f.kind === "percent" ? `${f.name} (${Number(f.value)}%)` : f.name);

/** Discounts show as money off. */
export const signed = (f: { type: "fee" | "discount"; amount: number }) => (f.type === "discount" ? `-${rupees(f.amount)}` : rupees(f.amount));

export const minutesSince = (iso: string, now = Date.now()) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
export const ago = (iso: string, now = Date.now()) => {
  const m = minutesSince(iso, now);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${m % 60} min`;
  return `${Math.floor(m / 1440)} d`;
};
export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

export const isBilled = (s: Status) => s === "accepted" || s === "cooking" || s === "ready" || s === "served";
export const isGone = (s: Status) => s === "rejected" || s === "cancelled";

export const STATUS: Record<Status, { guest: string; staff: string; chip: string; dot: string }> = {
  placed: { guest: "Sent", staff: "New", chip: "bg-chilli text-white", dot: "bg-chilli" },
  accepted: { guest: "Accepted", staff: "Accepted", chip: "bg-marigold text-ink", dot: "bg-marigold" },
  cooking: { guest: "Cooking", staff: "Cooking", chip: "bg-[#ffd9c2] text-[#8a3200]", dot: "bg-ember" },
  ready: { guest: "On its way", staff: "Ready", chip: "bg-leaf text-white", dot: "bg-leaf" },
  served: { guest: "Served", staff: "Served", chip: "bg-line text-ink", dot: "bg-[#b9a8c1]" },
  rejected: { guest: "Not available", staff: "Rejected", chip: "bg-white text-chilli ring-1 ring-chilli", dot: "bg-line" },
  cancelled: { guest: "Cancelled", staff: "Cancelled", chip: "bg-white text-soft ring-1 ring-line", dot: "bg-line" },
};
/** What a tap does next, in the kitchen and on the floor. */
export const NEXT: Partial<Record<Status, { to: Status; verb: string; all: string }>> = {
  placed: { to: "accepted", verb: "Accept", all: "Accept all" },
  accepted: { to: "cooking", verb: "Start cooking", all: "Start cooking all" },
  cooking: { to: "ready", verb: "Mark ready", all: "Mark all ready" },
  ready: { to: "served", verb: "Mark served", all: "Mark all served" },
};

export const REQUESTS: Record<RequestKind, { emoji: string; ask: string; staff: string }> = {
  water: { emoji: "💧", ask: "Water", staff: "wants water" },
  cutlery: { emoji: "🍴", ask: "Cutlery", staff: "wants cutlery" },
  waiter: { emoji: "🙋", ask: "Someone to come over", staff: "is calling for you" },
  bill: { emoji: "🧾", ask: "Printed bill", staff: "wants a printed bill" },
};

export const AVATARS = ["🦊", "🐼", "🐯", "🦚", "🐸", "🐙", "🦁", "🐨", "🦄", "🐵", "🐧", "🐘"];
