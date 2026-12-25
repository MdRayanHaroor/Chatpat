"use client";
import { AnimatePresence, motion } from "motion/react";
import { Maximize, X } from "lucide-react";
import { useState } from "react";
import { useLive } from "@/components/admin/live";
import { Button, DietMark, Loading } from "@/components/ui";
import { minutesSince, NEXT, STATUS } from "@/lib/format";
import { useFullscreen, useNow, useStayAwake } from "@/lib/hooks";
import type { Order, Status } from "@/lib/types";

const COLUMNS = [
  { status: "placed", title: "New", empty: "No new orders" },
  { status: "accepted", title: "To cook", empty: "Nothing waiting" },
  { status: "cooking", title: "Cooking", empty: "Stoves are free" },
  { status: "ready", title: "Ready", empty: "Nothing on the pass" },
] satisfies { status: Status; title: string; empty: string }[];

export default function KitchenPage() {
  const { live, setStatus, kitchenMode, setKitchenMode } = useLive();
  const full = useFullscreen();
  useStayAwake(kitchenMode);
  const now = useNow(10000);
  const [picked, setTab] = useState<Status | null>(null);
  if (!live) return <Loading label="Heating the tandoor" />;
  const orders = live.sessions.flatMap((s) => s.orders.map((o) => ({ ...o, table: s.table_label, guest: s.guests.find((g) => g.id === o.guest_id) }))).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const tickets = (status: Status) => orders.map((o) => ({ ...o, items: o.items.filter((i) => i.status === status) })).filter((o) => o.items.length);

  const tab = picked ?? COLUMNS.find((c) => tickets(c.status).length)?.status ?? "placed";

  return (
    <main className="p-4 sm:p-6 lg:flex lg:h-dvh lg:flex-col">
      <div className="flex min-h-11 items-center gap-2">
        <h1 className="mr-auto text-3xl font-extrabold">Kitchen</h1>
        {!kitchenMode && <Button small tone="plain" onClick={() => { full.enter(); setKitchenMode(true); }}><Maximize className="size-4" />Kitchen mode</Button>}
        {kitchenMode && full.possible && !full.on && <Button small tone="plain" onClick={full.enter}><Maximize className="size-4" />Full screen</Button>}
        {kitchenMode && <Button small tone="ink" onClick={() => { full.leave(); setKitchenMode(false); }}><X className="size-4" />Exit</Button>}
      </div>
      <div className="mt-4 grid grid-cols-4 gap-1.5 md:hidden" role="group" aria-label="Stage">
        {COLUMNS.map((c) => <button key={c.status} type="button" aria-pressed={tab === c.status} onClick={() => setTab(c.status)} className={`min-h-14 rounded-2xl text-sm font-semibold ${tab === c.status ? "bg-ink text-white" : "bg-white"}`}><b className="block font-display text-xl leading-none">{tickets(c.status).length}</b>{c.title}</button>)}
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-4 lg:min-h-0 lg:flex-1">
        {COLUMNS.map((c) => {
          const list = tickets(c.status);
          return (
            <section key={c.status} className={`${tab === c.status ? "" : "hidden"} rounded-3xl bg-[#efe5f1] p-3 md:block lg:overflow-y-auto`}>
              <h2 className="mb-3 hidden items-center gap-2 px-1 text-xl font-bold md:flex"><span className={`size-4 rounded-full ${STATUS[c.status].dot}`} />{c.title}<span className="ml-auto text-soft">{list.length}</span></h2>
              <div className="space-y-3">
                <AnimatePresence mode="popLayout" initial={false}>
                  {list.map((o) => <Ticket key={o.id} order={o} status={c.status} now={now} setStatus={setStatus} />)}
                </AnimatePresence>
                {!list.length && <p className="py-10 text-center text-soft">{c.empty}</p>}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}

function Ticket({ order, status, now, setStatus, ref }: { order: Order & { table: string; guest?: { name: string; avatar: string } }; status: Status; now: number; setStatus: (ids: string[], s: Status) => Promise<boolean>; ref?: React.Ref<HTMLElement> }) {
  const next = NEXT[status]!;
  const age = minutesSince(order.created_at, now);
  return (
    <motion.article ref={ref} layout initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, x: 60 }} className="rounded-3xl bg-white p-4">
      <div className="flex items-center gap-2"><h3 className="text-2xl font-extrabold">Table {order.table}</h3><span className={`ml-auto rounded-full px-2.5 py-0.5 text-sm font-semibold tabular-nums ${age >= 20 ? "bg-chilli text-white" : age >= 10 ? "bg-marigold" : "bg-ground"}`}>{age} min</span></div>
      <p className="text-soft">{order.guest?.avatar} {order.guest?.name}</p>
      {order.note && <p className="mt-2 rounded-xl bg-chilli/10 px-3 py-2 font-semibold text-chilli-deep">{order.note}</p>}
      <ul className="mt-2">
        {order.items.map((i) => (
          <li key={i.id}><button type="button" disabled={order.items.length === 1} onClick={() => setStatus([i.id], next.to)} aria-label={`${next.verb}: ${i.qty} ${i.name}`} className="flex min-h-12 w-full items-center gap-2.5 rounded-xl px-1 text-left enabled:hover:bg-ground"><b className="font-display text-xl">{i.qty}×</b><span className="text-xl" aria-hidden>{i.emoji}</span><span className="flex-1 font-semibold leading-tight">{i.name}</span><DietMark diet={i.diet} /></button></li>
        ))}
      </ul>
      <Button small className="mt-2 w-full" tone={status === "placed" ? "chilli" : status === "ready" ? "leaf" : "brand"} onClick={() => setStatus(order.items.map((i) => i.id), next.to)}>{order.items.length > 1 ? next.all : next.verb}</Button>
    </motion.article>
  );
}
