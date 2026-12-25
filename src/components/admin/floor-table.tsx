"use client";
import { motion } from "motion/react";
import type { DiningTable, LiveSession } from "@/lib/types";
import { isGone, minutesSince } from "@/lib/format";
import { allItems, MOODS, moodOf } from "./live";

export const sizeOf = (t: Pick<DiningTable, "shape" | "seats">) =>
  t.shape === "long" ? { w: Math.min(110 + Math.ceil(t.seats / 2) * 22, 260), h: 88 } : { w: t.seats > 4 ? 124 : 104, h: t.seats > 4 ? 124 : 104 };

function chairs(t: DiningTable, turned: boolean) {
  const { w, h } = sizeOf(t), gap = 17;
  return Array.from({ length: t.seats }, (_, i) => {
    if (t.shape === "round") { const a = (i / t.seats) * Math.PI * 2 - Math.PI / 2; return { x: Math.cos(a) * (w / 2 + gap), y: Math.sin(a) * (h / 2 + gap) }; }
    if (t.shape === "long" || t.seats <= 2 || t.seats > 8) { const top = Math.ceil(t.seats / 2), up = i % 2 === 0, n = up ? top : t.seats - top, k = Math.floor(i / 2); return { x: ((k + 0.5) / n - 0.5) * w, y: (up ? -1 : 1) * (h / 2 + gap) }; }
    const side = i % 4, n = Math.ceil((t.seats - side) / 4), p = ((Math.floor(i / 4) + 0.5) / n - 0.5) * w;
    return [{ x: p, y: -h / 2 - gap }, { x: w / 2 + gap, y: p }, { x: p, y: h / 2 + gap }, { x: -w / 2 - gap, y: p }][side];
  }).map((c) => (turned ? { x: -c.y, y: c.x } : c));
}

/** One table seen from above: chairs fill with guests, dishes land on the top. `turned` is the phone view, where the whole floor is rotated upright. */
export function FloorTable({ table, session, now, selected, turned }: { turned: boolean; table: DiningTable; session?: LiveSession; now: number; selected: boolean }) {
  const flat = sizeOf(table), w = turned ? flat.h : flat.w, h = turned ? flat.w : flat.h;
  const mood = moodOf(session), look = MOODS[mood];
  const items = session ? allItems(session).filter((i) => !isGone(i.status)) : [];
  const waiting = items.filter((i) => i.status === "placed").reduce((n, i) => n + i.qty, 0);
  const dishes = items.filter((i) => i.status !== "placed").slice(-(table.shape === "long" && !turned ? 5 : 3));
  return (
    <div className="relative" style={{ width: w, height: h }}>
      {chairs(table, turned).map((c, i) => {
        const g = session?.guests[i];
        return (
          <span key={i} className="absolute grid size-8 place-items-center rounded-[11px] bg-[#7d5a3c]" style={{ left: w / 2 + c.x - 16, top: h / 2 + c.y - 16 }}>
            {g && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", damping: 9 }} className="text-[25px] leading-none">{g.avatar}</motion.span>}
          </span>
        );
      })}
      <div className={`absolute inset-0 ${mood === "new" ? "wobble" : ""}`}>
        <motion.div animate={{ backgroundColor: look.color, color: look.text }} initial={false}
          className={`flex size-full flex-col items-center justify-center shadow-[0_6px_0_rgb(42_21_51/.22)] ${table.shape === "round" ? "rounded-full" : "rounded-[22px]"} ${selected ? "outline-4 outline-offset-2 outline-ink" : ""}`}>
          <span className={`max-w-full truncate px-2 ${turned ? "text-[34px]" : "text-[26px]"} font-display font-extrabold leading-none`}>{table.label}</span>
          {dishes.length > 0 && <span className="mt-1 flex -space-x-1 text-[22px] leading-none">{dishes.map((d) => <motion.span key={d.id} initial={{ y: -40, opacity: 0 }} animate={{ y: 0, opacity: d.status === "served" ? 0.6 : 1 }}>{d.emoji}</motion.span>)}</span>}
          <span className={`mt-1 font-semibold leading-none ${turned ? "text-[18px]" : "text-[13px]"} ${turned && table.shape === "round" && dishes.length ? "hidden" : ""}`}>{session ? (turned || table.shape === "round" ? look.label : `${look.label} · ${minutesSince(session.opened_at, now)}m`) : `${table.seats} seats`}</span>
        </motion.div>
      </div>
      {mood === "cooking" && <span className="steam absolute left-1/2 top-0 text-xl">♨️</span>}
      {waiting > 0 && <span className="absolute -right-3 -top-3 grid h-9 min-w-9 place-items-center rounded-full border-[3px] border-white bg-ink px-1.5 font-display text-lg font-bold text-white">{waiting}</span>}
      {!!session?.requests.length && <span className="absolute -left-3 -top-4 rounded-full bg-white px-1.5 py-1 text-xl leading-none shadow-md">{session.requests.map((r) => ({ water: "💧", cutlery: "🍴", waiter: "🙋", bill: "🧾" })[r.kind]).join("")}</span>}
    </div>
  );
}
