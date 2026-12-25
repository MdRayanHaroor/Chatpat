"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLive } from "@/components/admin/live";
import { useAction } from "@/components/providers";
import { Avatars, Button, Empty, Loading, Sheet, StatusChip } from "@/components/ui";
import { feeLabel, isBilled, plural, rupees, signed } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { rpc, run, supabase } from "@/lib/supabase";
import type { Bill, Guest, OrderItem } from "@/lib/types";

type Row = {
  id: string; table_label: string; status: "open" | "closed"; opened_at: string; closed_at: string | null; closed_by: string;
  method: "upi" | "cash" | "card" | "none" | null; payer: string | null; guests: Guest[]; dishes: number; bill: Bill;
};
type Item = OrderItem & { order_id: string };
type Order = { id: string; guest_id: string; note: string; created_at: string };
type State = "all" | "open" | "paid" | "unpaid";
const METHOD = { upi: "UPI", cash: "Cash", card: "Card", none: "Not paid" };
const PERIODS = [["today", "Today"], ["yesterday", "Yesterday"], ["week", "Last 7 days"], ["month", "Last 30 days"], ["custom", "Pick dates"]] as const;
type Period = (typeof PERIODS)[number][0];

const DAY = 86400000;
const midnight = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d; };
const inputDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const stateOf = (r: Row): Exclude<State, "all"> => (r.status === "open" ? "open" : r.method === "none" ? "unpaid" : "paid");
const LOOK = { open: ["In progress", "bg-marigold text-ink"], paid: ["Paid", "bg-leaf text-white"], unpaid: ["Not paid", "bg-chilli text-white"] } as const;
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const lasted = (ms: number) => { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const pill = (on: boolean) => `min-h-11 shrink-0 rounded-full px-4 font-semibold ${on ? "bg-ink text-white" : "bg-white"}`;

export default function BillsPage() {
  const { restaurant, live } = useLive();
  const now = useNow();
  const [period, setPeriod] = useState<Period>("today");
  const [from, setFrom] = useState(() => inputDate(midnight()));
  const [to, setTo] = useState(() => inputDate(midnight()));
  const [state, setState] = useState<State>("all");
  const [method, setMethod] = useState("");
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const end = midnight(1);
    const range = {
      today: [midnight(), end], yesterday: [midnight(-1), midnight()], week: [midnight(-6), end], month: [midnight(-29), end],
      custom: [new Date(`${from}T00:00`), new Date(new Date(`${to}T00:00`).getTime() + DAY)],
    }[period];
    if (range.some((d) => Number.isNaN(d.getTime()))) return;
    try { setRows(await rpc<Row[]>("staff_bills", { p_restaurant: restaurant.id, p_from: range[0].toISOString(), p_to: range[1].toISOString() })); setError(""); }
    catch (e) { setError((e as Error).message); }
  }, [restaurant.id, period, from, to]);
  // live changes whenever an order, payment or table does, so open bills stay current
  useEffect(() => { void load(); }, [load, live]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((r) => (state === "all" || stateOf(r) === state) && (!method || r.method === method)
      && (!q || r.table_label.toLowerCase() === q || `table ${r.table_label}`.toLowerCase() === q || r.guests.some((g) => g.name.toLowerCase().includes(q))));
  }, [rows, state, method, query]);

  if (!rows) return error ? <Empty emoji="📡" title="Could not load bills"><p>{error}</p><Button className="mt-4" onClick={load}>Try again</Button></Empty> : <Loading />;
  const paid = shown.filter((r) => stateOf(r) === "paid"), open = shown.filter((r) => stateOf(r) === "open");
  const taken = paid.reduce((n, r) => n + r.bill.total, 0);
  const stay = paid.length ? paid.reduce((n, r) => n + (new Date(r.closed_at!).getTime() - new Date(r.opened_at).getTime()), 0) / paid.length : 0;
  const days = new Map<string, Row[]>();
  for (const r of shown) { const d = r.status === "open" ? "In progress" : new Date(r.closed_at!).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }); days.set(d, [...(days.get(d) ?? []), r]); }
  const picked = rows.find((r) => r.id === openId) ?? null;
  const count = (s: State) => (s === "all" ? rows.length : rows.filter((r) => stateOf(r) === s).length);
  const filtered = state !== "all" || method || query;

  return (
    <main className="mx-auto max-w-4xl p-4 sm:p-6">
      <h1 className="text-3xl font-extrabold">Bills</h1>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 mt-4" role="group" aria-label="Period">{PERIODS.map(([p, label]) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={pill(period === p)}>{label}</button>)}</div>
      {period === "custom" && (
        <div className="mt-3 flex flex-wrap items-center gap-2"><input type="date" aria-label="From" className="field !w-auto" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /><span>to</span><input type="date" aria-label="To" className="field !w-auto" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Received", rupees(taken)], ["Still to pay", rupees(open.reduce((n, r) => n + r.bill.total, 0))], ["Average bill", paid.length ? rupees(Math.round(taken / paid.length / 100) * 100) : "None yet"], ["Average stay", paid.length ? lasted(stay) : "None yet"]].map(([k, v]) => (
          <div key={k} className="rounded-3xl bg-white p-4"><dt className="text-soft">{k}</dt><dd className="font-display text-2xl font-extrabold tabular-nums">{v}</dd></div>
        ))}
      </dl>

      <div className="mt-5 flex-wrap items-center gap-2 space-y-2 sm:flex sm:space-y-0">
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Status">
          {([["all", "All"], ["open", "In progress"], ["paid", "Paid"], ["unpaid", "Not paid"]] as const).map(([s, label]) => <button key={s} type="button" aria-pressed={state === s} onClick={() => setState(s)} className={pill(state === s)}>{label} <span className="tabular-nums opacity-75">{count(s)}</span></button>)}</div>
        <div className="flex flex-1 gap-2"><select className="field !w-auto" aria-label="Payment method" value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Any payment</option><option value="upi">UPI</option><option value="cash">Cash</option><option value="card">Card</option></select>
        <label className="relative min-w-0 flex-1 sm:min-w-48"><span className="sr-only">Search by guest or table</span><Search className="absolute left-3.5 top-3.5 size-5 text-soft" aria-hidden /><input type="search" className="field !pl-11" placeholder="Guest name or table" value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
      </div>

      {!shown.length && <Empty emoji="🧾" title={filtered && rows.length ? "Nothing matches" : "No bills in this period"}>{filtered && rows.length ? <Button className="mt-3" tone="plain" onClick={() => { setState("all"); setMethod(""); setQuery(""); }}>Clear filters</Button> : <p>Tables show up here from their first order.</p>}</Empty>}
      {[...days].map(([day, list]) => (
        <section key={day} className="mt-6"><h2 className="text-xl font-bold">{day}</h2>
          <ul className="mt-2 space-y-2">
            {list.map((r) => {
              const [label, look] = LOOK[stateOf(r)];
              return (
                <li key={r.id}><button type="button" onClick={() => setOpenId(r.id)} className="flex w-full items-center gap-3 rounded-3xl bg-white p-4 text-left hover:ring-2 hover:ring-line">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><b className="font-display text-xl leading-none">Table {r.table_label}</b><span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${look}`}>{label}</span></p>
                    <p className="mt-1.5 truncate">{r.guests.map((g) => g.name).join(", ")}</p>
                    <p className="text-sm text-soft">{time(r.opened_at)}{r.closed_at ? ` to ${time(r.closed_at)}` : ""}, {lasted((r.closed_at ? new Date(r.closed_at).getTime() : now) - new Date(r.opened_at).getTime())}, {plural(Number(r.dishes), "dish", "dishes")}</p>
                  </div>
                  <span className="hidden sm:block"><Avatars guests={r.guests} max={4} /></span>
                  <div className="text-right"><p className="font-display text-xl font-bold tabular-nums">{rupees(r.bill.total)}</p>{r.method && r.method !== "none" && <p className="text-sm text-soft">{METHOD[r.method]}</p>}</div>
                </button></li>
              );
            })}
          </ul></section>
      ))}
      <Sheet open={Boolean(picked)} onClose={() => setOpenId(null)} title={picked ? `Table ${picked.table_label}` : ""}>{picked && <BillDetail key={picked.id} row={picked} now={now} />}</Sheet>
    </main>
  );
}

function BillDetail({ row: r, now }: { row: Row; now: number }) {
  const { restaurant, live } = useLive();
  const act = useAction();
  const [data, setData] = useState<{ orders: Order[]; items: Item[] } | null>(null);
  useEffect(() => {
    let on = true;
    void act(async () => {
      const [orders, items] = await Promise.all([run(supabase.from("orders").select("*").eq("session_id", r.id).order("created_at")), run(supabase.from("order_items").select("*").eq("session_id", r.id).order("name"))]);
      if (on) setData({ orders: orders as Order[], items: items as Item[] });
    });
    return () => { on = false; };
  }, [act, r.id, r.bill.total, r.bill.waiting]);
  const table = r.status === "open" ? live?.sessions.find((s) => s.id === r.id)?.table_id : null;
  const facts = [
    ["Sat down", new Date(r.opened_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })],
    ...(data?.orders[0] ? [["First order", `${time(data.orders[0].created_at)}, after ${lasted(new Date(data.orders[0].created_at).getTime() - new Date(r.opened_at).getTime())}`]] : []),
    ...(r.closed_at ? [["Left", time(r.closed_at)]] : []),
    [r.closed_at ? "Stayed" : "Here for", lasted((r.closed_at ? new Date(r.closed_at).getTime() : now) - new Date(r.opened_at).getTime())],
    ["Payment", r.status === "open" ? (r.method ? `${METHOD[r.method]}, waiting for you to confirm` : "Not yet") : METHOD[r.method ?? "none"]],
    ...(r.payer ? [["Paid by", r.payer]] : []),
    ...(r.closed_by ? [["Closed by", r.closed_by]] : []),
  ];
  return (
    <div className="space-y-5 pb-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-soft">{k}</dt><dd className="font-semibold [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>
      {table && <Link href={`/admin/${restaurant.id}?table=${table}`} className="flex min-h-12 items-center justify-center rounded-2xl bg-brand font-display text-lg font-bold text-on-brand shadow-[0_4px_0_var(--color-brand-deep)]">Open on the floor</Link>}
      {!data ? <p className="py-6 text-center text-soft">Loading the order</p> : r.guests.map((g) => {
        const orders = data.orders.filter((o) => o.guest_id === g.id);
        const items = data.items.filter((i) => orders.some((o) => o.id === i.order_id));
        const own = items.filter((i) => isBilled(i.status)).reduce((n, i) => n + i.price * i.qty, 0);
        return (
          <section key={g.id} className="rounded-3xl bg-ground p-4">
            <h3 className="flex items-center gap-2 text-lg font-bold"><span aria-hidden>{g.avatar}</span>{g.name}<span className="ml-auto font-sans text-base font-normal tabular-nums">{own ? rupees(own) : "Didn't order"}</span></h3>
            <ul>{items.map((i) => <li key={i.id} className="flex items-center gap-2 py-1.5"><span aria-hidden>{i.emoji}</span><span className={`min-w-0 flex-1 ${isBilled(i.status) || i.status === "placed" ? "" : "text-soft line-through"}`}>{i.qty} × {i.name}</span>{i.status !== "served" && (r.status === "open" || !isBilled(i.status)) && <StatusChip status={i.status} side="staff" />}<span className="tabular-nums">{rupees(i.price * i.qty)}</span></li>)}</ul>
            {orders.filter((o) => o.note).map((o) => <p key={o.id} className="text-soft">Note: {o.note}</p>)}
          </section>
        );
      })}
      <div className="border-t-2 border-dashed border-line pt-3">
        <div className="flex justify-between"><span>Food</span><span className="tabular-nums">{rupees(r.bill.subtotal)}</span></div>
        {r.bill.fees.filter((f) => f.on).map((f) => <div key={f.id} className={`flex justify-between ${f.type === "discount" ? "font-semibold text-leaf" : ""}`}><span>{feeLabel(f)}</span><span className="tabular-nums">{signed(f)}</span></div>)}
        <div className="flex items-baseline justify-between font-display text-2xl font-extrabold"><span>Total</span><span className="tabular-nums">{rupees(r.bill.total)}</span></div>
      </div>
    </div>
  );
}
