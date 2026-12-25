"use client";
import Link from "next/link";
import { useState } from "react";
import { useAction } from "@/components/providers";
import { Button, ConfirmButton, StatusChip } from "@/components/ui";
import { ago, feeLabel, isBilled, isGone, NEXT, REQUESTS, rupees, signed } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import type { DiningTable, LiveSession, PayMethod, Status } from "@/lib/types";
import { allItems, useLive } from "./live";

/** Everything about one table: requests, orders, bill. */
export function TablePanel({ table, session, now }: { table: DiningTable; session?: LiveSession; now: number }) {
  const { live, refresh, setStatus, finishRequest, restaurant, isOwner } = useLive();
  const act = useAction();
  const [moving, setMoving] = useState(false);
  if (!session) return (
    <div className="py-8 text-center"><div className="text-5xl" aria-hidden>🪑</div><p className="mt-3 font-semibold">Free, with {table.seats} seats</p><p className="text-soft">Orders appear here once someone scans the sticker.</p>
      {isOwner && <Link href={`/admin/${restaurant.id}/qr`} className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">See its QR code</Link>}</div>
  );
  const guest = (id: string | null) => session.guests.find((g) => g.id === id);
  const items = allItems(session);
  const ids = (s: Status) => items.filter((i) => i.status === s).map((i) => i.id);
  const waiting = ids("placed"), ready = ids("ready");
  const { bill, payment } = session;
  const taken = new Set(live?.sessions.map((s) => s.table_id));
  const free = live?.tables.filter((t) => !taken.has(t.id)) ?? [];
  const settle = (method: PayMethod | "none") => act(async () => { await rpc("close_session", { p_session: session.id, p_method: method, p_expected: bill.total }); await refresh(); }, method === "none" ? `Table ${table.label} cleared` : `${rupees(bill.total)} received. Table ${table.label} is free`);

  return (
    <div className="space-y-5 pb-2">
      <p className="text-soft">{ago(session.opened_at, now) === "just now" ? "Just sat down" : `Here for ${ago(session.opened_at, now)}`} · {session.guests.map((g) => `${g.avatar} ${g.name}`).join(", ")}</p>

      {session.requests.map((r) => (
        <div key={r.id} className="flex items-center gap-3 rounded-2xl bg-brand/35 p-3"><span className="text-2xl" aria-hidden>{REQUESTS[r.kind].emoji}</span><p className="flex-1 font-semibold">{guest(r.guest_id)?.name} {REQUESTS[r.kind].staff}</p><Button small tone="ink" onClick={() => finishRequest(r.id)}>Done</Button></div>
      ))}
      {waiting.length > 0 && <Button tone="chilli" className="w-full" onClick={() => setStatus(waiting, "accepted")}>Accept all new items ({waiting.length})</Button>}
      {ready.length > 0 && <Button tone="leaf" className="w-full" onClick={() => setStatus(ready, "served")}>All ready food served ({ready.length})</Button>}

      {!session.orders.length && <p className="rounded-2xl bg-ground p-4 text-center">Still looking at the menu.</p>}
      {[...session.orders].reverse().map((o) => (
        <section key={o.id} className="rounded-3xl bg-ground p-3">
          <h3 className="flex items-center gap-2 text-lg font-bold"><span aria-hidden>{guest(o.guest_id)?.avatar}</span>{guest(o.guest_id)?.name}<span className="ml-auto font-sans text-sm font-normal text-soft">{ago(o.created_at, now)}</span></h3>
          {o.note && <p className="mt-1 rounded-xl bg-white px-3 py-1.5 font-semibold text-chilli">{o.note}</p>}
          <ul className="mt-2 space-y-2">
            {o.items.map((i) => {
              const next = NEXT[i.status];
              return (
                <li key={i.id} className="rounded-2xl bg-white p-3">
                  <div className="flex items-center gap-2"><span className="text-xl" aria-hidden>{i.emoji}</span><span className={`min-w-0 flex-1 font-semibold leading-tight ${isGone(i.status) ? "text-soft line-through" : ""}`}>{i.qty} × {i.name}</span><StatusChip status={i.status} side="staff" /></div>
                  {!isGone(i.status) && (
                    <div className="mt-2.5 flex items-center gap-2">
                      {next && <Button small tone={i.status === "placed" ? "chilli" : "brand"} onClick={() => setStatus([i.id], next.to)}>{next.verb}</Button>}
                      {i.status !== "served" && <ConfirmButton small confirm="Tap again to reject" onConfirm={() => setStatus([i.id], "rejected")}>Reject</ConfirmButton>}
                      <span className="ml-auto tabular-nums text-soft">{rupees(i.price * i.qty)}</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {items.some((i) => isBilled(i.status)) && (
        <section className="rounded-3xl border-2 border-dashed border-line p-4">
          <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{rupees(bill.subtotal)}</span></div>
          {bill.fees.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-2"><span className={!f.on ? "text-soft" : f.type === "discount" ? "font-semibold text-leaf" : ""}>{feeLabel(f)}</span>
              <span className="flex items-center gap-3">{f.optional && <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => act(async () => { await rpc("staff_fee", { p_session: session.id, p_fee: f.id, p_on: !f.on }); await refresh(); })}>{f.on ? "Remove" : f.type === "discount" ? "Give discount" : "Add if asked"}</button>}
                <span className={`tabular-nums ${f.on ? "" : "text-soft line-through"}`}>{signed(f)}</span></span></div>
          ))}
          <div className="flex items-baseline justify-between font-display text-2xl font-extrabold"><span>Total</span><span className="tabular-nums">{rupees(bill.total)}</span></div>
          {payment?.status === "claimed" && (
            <p className="mt-3 rounded-2xl bg-ink p-3 font-semibold text-white">
              {payment.method === "upi" ? `${guest(payment.guest_id)?.name ?? "A guest"} says they paid ${rupees(payment.amount)} by UPI. Check your UPI app before you confirm.` : `${guest(payment.guest_id)?.name ?? "A guest"} wants to pay by ${payment.method}.`}
              {payment.amount !== bill.total && ` The bill has changed since then.`}
            </p>
          )}
          {bill.waiting > 0 ? <p className="mt-3 text-soft">Accept or reject the new items before taking payment.</p> : (
            <><p className="mb-2 mt-4 font-semibold">Money received by</p>
              <div className="grid grid-cols-3 gap-2">
                {(["upi", "cash", "card"] as const).map((m) => <ConfirmButton key={m} small tone={payment?.method === m ? "leaf" : "plain"} confirm="Sure?" onConfirm={() => settle(m)}>{m === "upi" ? "UPI" : m === "cash" ? "Cash" : "Card"}</ConfirmButton>)}
              </div></>
          )}
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button small tone="plain" onClick={() => setMoving(!moving)} aria-expanded={moving}>Move to another table</Button>
        <ConfirmButton small confirm={bill.total ? `Clear without taking ${rupees(bill.total)}?` : "Tap again to clear"} onConfirm={() => settle("none")}>Clear without payment</ConfirmButton>
      </div>
      {moving && (
        <div className="rounded-3xl bg-ground p-3"><p className="mb-2 font-semibold">Move everyone to</p>
          <div className="flex flex-wrap gap-2">{free.map((t) => <button key={t.id} type="button" onClick={() => act(async () => { await rpc("move_session", { p_session: session.id, p_table: t.id }); setMoving(false); await refresh(); }, `Moved to table ${t.label}`)} className="min-h-11 min-w-11 rounded-xl bg-white px-3 font-display text-lg font-bold hover:bg-line">{t.label}</button>)}{!free.length && <p>No free tables.</p>}</div></div>
      )}
    </div>
  );
}
