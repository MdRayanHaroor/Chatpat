"use client";
import { useCallback, useEffect, useState } from "react";
import { useLive } from "@/components/admin/live";
import { Button, Empty, Loading, Sheet } from "@/components/ui";
import { isBilled, plural, rupees } from "@/lib/format";
import { run, supabase } from "@/lib/supabase";
import type { OrderItem } from "@/lib/types";

type Closed = { id: string; table_label: string; closed_at: string; total: number; paid_method: string; tax_percent: number };
const METHOD: Record<string, string> = { upi: "UPI", cash: "Cash", card: "Card", none: "Not paid" };
const PAGE = 100;

export default function BillsPage() {
  const { restaurant, live } = useLive();
  const [rows, setRows] = useState<Closed[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState<Closed | null>(null);
  const [items, setItems] = useState<OrderItem[] | null>(null);
  const visits = live?.today.visits;

  const load = useCallback(async (before?: string) => {
    try {
      let q = supabase.from("sessions").select("*").eq("restaurant_id", restaurant.id).eq("status", "closed").gt("total", 0).order("closed_at", { ascending: false }).limit(PAGE);
      if (before) q = q.lt("closed_at", before);
      const next = (await run(q)) as Closed[];
      setRows((r) => (before && r ? [...r, ...next] : next)); setMore(next.length === PAGE); setError("");
    } catch (e) { setError((e as Error).message); }
  }, [restaurant.id]);
  useEffect(() => { void load(); }, [load, visits]);
  useEffect(() => {
    if (!open) return;
    let on = true;
    setItems(null);
    run(supabase.from("order_items").select("*").eq("session_id", open.id).order("name")).then((r) => { if (on) setItems(r as OrderItem[]); }, (e) => { if (on) { setError(e.message); setOpen(null); } });
    return () => { on = false; };
  }, [open]);

  if (!rows) return error ? <Empty emoji="📡" title="Could not load bills"><p>{error}</p><Button className="mt-4" onClick={() => load()}>Try again</Button></Empty> : <Loading />;
  const days = new Map<string, Closed[]>();
  for (const r of rows) { const d = new Date(r.closed_at).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }); days.set(d, [...(days.get(d) ?? []), r]); }

  return (
    <main className="mx-auto max-w-3xl p-4 sm:p-6">
      <h1 className="text-3xl font-extrabold">Bills</h1>
      <p className="mt-1 text-soft">Today: <b className="tabular-nums text-ink">{rupees(live?.today.total ?? 0)}</b> from {plural(live?.today.visits ?? 0, "table")}</p>
      {!rows.length && <Empty emoji="🧾" title="No bills yet"><p>Every table you settle is saved here.</p></Empty>}
      {[...days].map(([day, list]) => (
        <section key={day} className="mt-6"><h2 className="text-xl font-bold">{day}</h2>
          <ul className="mt-2 divide-y divide-line rounded-3xl bg-white px-4">
            {list.map((r) => <li key={r.id}><button type="button" onClick={() => setOpen(r)} className="flex min-h-14 w-full items-center gap-4 text-left"><b className="font-display text-lg">Table {r.table_label}</b><span className="text-soft">{new Date(r.closed_at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span><span className={`ml-auto ${r.paid_method === "none" ? "font-semibold text-chilli" : "text-soft"}`}>{METHOD[r.paid_method]}</span><span className="min-w-20 text-right font-semibold tabular-nums">{rupees(r.total)}</span></button></li>)}
          </ul></section>
      ))}
      {more && <Button tone="plain" className="mt-5 w-full" onClick={() => load(rows[rows.length - 1].closed_at)}>Show older bills</Button>}
      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open ? `Table ${open.table_label}` : ""}>
        {open && (items ? (
          <><ul className="divide-y divide-line">{items.filter((i) => isBilled(i.status)).map((i) => <li key={i.id} className="flex gap-3 py-2.5"><span aria-hidden>{i.emoji}</span><span className="flex-1">{i.qty} × {i.name}</span><span className="tabular-nums">{rupees(i.price * i.qty)}</span></li>)}</ul>
            <div className="mt-2 flex justify-between border-t-2 border-dashed border-line pb-2 pt-3 font-display text-2xl font-extrabold"><span>Total</span><span className="tabular-nums">{rupees(open.total)}</span></div><p className="pb-2 text-soft">Includes {open.tax_percent}% tax. {METHOD[open.paid_method]}.</p></>
        ) : <p className="py-8 text-center text-soft">Loading</p>)}
      </Sheet>
    </main>
  );
}
