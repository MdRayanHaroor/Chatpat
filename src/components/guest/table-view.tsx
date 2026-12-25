"use client";
import { motion } from "motion/react";
import { Button, Empty, StatusChip } from "@/components/ui";
import { ago, isGone } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import type { Status, TableState } from "@/lib/types";

const STEPS: Status[] = ["placed", "accepted", "cooking", "ready", "served"];

export function TableView({ state, onMenu, onCancel }: { state: TableState; onMenu: () => void; onCancel: (id: string) => unknown }) {
  const now = useNow();
  const guests = new Map(state.guests.map((g) => [g.id, g]));
  if (!state.orders.length) return <Empty emoji="🍽️" title="Nothing ordered yet"><p>Everything your table orders shows up here, with live status.</p><Button className="mt-5" onClick={onMenu}>Browse the menu</Button></Empty>;
  return (
    <div className="space-y-4 p-4">
      <h2 className="text-2xl font-bold">What we ordered</h2>
      {state.orders.map((o) => {
        const g = guests.get(o.guest_id);
        const mine = o.guest_id === state.me;
        return (
          <motion.section layout key={o.id} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="rounded-3xl bg-ground p-4">
            <div className="flex items-center gap-2"><span className="text-2xl" aria-hidden>{g?.avatar}</span><h3 className="flex-1 text-lg font-bold">{mine ? "You" : g?.name}</h3><span className="text-sm text-soft">{ago(o.created_at, now)}</span></div>
            <ul className="mt-2 space-y-3">
              {o.items.map((i) => {
                const step = STEPS.indexOf(i.status);
                return (
                  <li key={i.id} className="rounded-2xl bg-white p-3">
                    <div className="flex items-center gap-2.5">
                      <span className="relative text-3xl" aria-hidden>{i.emoji}{i.status === "cooking" && <span className="steam absolute -top-2 left-2 text-sm">♨️</span>}</span>
                      <p className={`min-w-0 flex-1 font-semibold leading-tight ${isGone(i.status) ? "text-soft line-through" : ""}`}>{i.qty} × {i.name}</p>
                      <StatusChip status={i.status} side="guest" />
                    </div>
                    {!isGone(i.status) && (
                      <div className="mt-3 flex gap-1" aria-hidden>
                        {STEPS.map((s, n) => (
                          <span key={s} className="h-2 flex-1 overflow-hidden rounded-full bg-line"><motion.span className={`block h-full rounded-full ${step === 4 ? "bg-leaf" : "bg-ember"}`} initial={false} animate={{ width: n <= step ? "100%" : "0%" }} /></span>
                        ))}
                      </div>
                    )}
                    {mine && i.status === "placed" && <button type="button" onClick={() => onCancel(i.id)} className="-mb-2 mt-1 min-h-11 font-semibold text-chilli underline underline-offset-4">Cancel this</button>}
                  </li>
                );
              })}
            </ul>
            {o.note && <p className="mt-2 text-soft">Note: {o.note}</p>}
          </motion.section>
        );
      })}
    </div>
  );
}
