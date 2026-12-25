"use client";
import { AnimatePresence, motion } from "motion/react";
import { BellRing, ReceiptText, Soup, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAction, useToast } from "@/components/providers";
import { Avatars, Button, Loading, Mark, Sheet, Stepper } from "@/components/ui";
import { isGone, plural, REQUESTS, rupees } from "@/lib/format";
import { store, useFresh } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import type { MenuItem, QrResult, RequestKind, Status, TableState } from "@/lib/types";
import { BillView } from "./bill-view";
import { MenuView } from "./menu-view";
import { TableView } from "./table-view";

type Tab = "menu" | "table" | "bill";
export type Cart = Record<string, number>;

const NEWS: Partial<Record<Status, string>> = { accepted: "accepted 👍", cooking: "on the stove 🔥", ready: "on its way 🛎️", served: "served. Enjoy! 😋", rejected: "is not available, sorry" };

export function GuestApp({ qr, token, reloadMenu, onLeave }: {
  qr: Extract<QrResult, { state: "ok" }>; token: string; reloadMenu: () => Promise<void>; onLeave: () => void;
}) {
  const toast = useToast();
  const act = useAction();
  // survives a pull-to-refresh
  const [tab, setTabState] = useState<Tab>(() => { const t = store.get(`chatpat:tab:${token}`); return t === "table" || t === "bill" ? t : "menu"; });
  const setTab = (t: Tab) => { setTabState(t); store.set(`chatpat:tab:${token}`, t); };
  const [cartOpen, setCartOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [burst, setBurst] = useState<string[] | null>(null);

  const [cart, setCartState] = useState<Cart>(() => { try { return JSON.parse(store.get(`chatpat:cart:${token}`) ?? "{}"); } catch { return {}; } });
  const [note, setNote] = useState("");
  const orderKey = useRef<string | null>(null);
  const setCart = useCallback((change: (c: Cart) => Cart) => {
    orderKey.current = null; // a different cart is a different order
    setCartState((c) => { const next = change(c); store.set(`chatpat:cart:${token}`, JSON.stringify(next)); return next; });
  }, [token]);
  const setQty = useCallback((id: string, qty: number) => setCart((c) => { const n = { ...c }; if (qty > 0) n[id] = qty; else delete n[id]; return n; }), [setCart]);

  // live table
  const load = useCallback(() => rpc<TableState | null>("table_state", { p_token: token }), [token]);
  const [sessionId, setSessionId] = useState("");
  const subscribe = useCallback((ping: () => void, up: (ok: boolean) => void) => {
    if (!sessionId) return () => {};
    const channel = supabase.channel(`table:${sessionId}`).on("broadcast", { event: "changed" }, ping).subscribe((s) => up(s === "SUBSCRIBED"));
    return () => { void supabase.removeChannel(channel); };
  }, [sessionId]);
  const { data: state, error, refresh } = useFresh(load, subscribe);
  useEffect(() => { if (state?.session) setSessionId(state.session); }, [state?.session]);

  // tell people when their food moves
  const seen = useRef<Map<string, Status> | null>(null);
  useEffect(() => {
    if (!state) return;
    const now = new Map<string, Status>();
    const news: string[] = [];
    for (const o of state.orders) for (const i of o.items) {
      now.set(i.id, i.status);
      const before = seen.current?.get(i.id);
      if (seen.current && before && before !== i.status && NEWS[i.status]) news.push(`${i.name} ${NEWS[i.status]}`);
    }
    seen.current = now;
    if (news.length) { toast(news.length === 1 ? news[0] : `${news[0]} (+${news.length - 1} more)`); navigator.vibrate?.(60); }
  }, [state, toast]);

  const items = useMemo(() => new Map(qr.menu.flatMap((c) => c.items).map((i) => [i.id, i])), [qr.menu]);
  const lines = Object.entries(cart).map(([id, qty]) => ({ item: items.get(id), qty })).filter((l): l is { item: MenuItem; qty: number } => Boolean(l.item?.available));
  const count = lines.reduce((n, l) => n + l.qty, 0);
  const total = lines.reduce((n, l) => n + l.qty * l.item.price, 0);

  async function placeOrder() {
    orderKey.current ??= crypto.randomUUID();
    try {
      await rpc("place_order", { p_token: token, p_key: orderKey.current, p_items: lines.map((l) => ({ id: l.item.id, qty: l.qty })), p_note: note });
    } catch (e) {
      toast((e as Error).message, true);
      if (/sold out|menu changed/i.test((e as Error).message)) await reloadMenu();
      return;
    }
    setBurst(lines.flatMap((l) => Array<string>(Math.min(l.qty, 4)).fill(l.item.emoji)).slice(0, 14));
    setTimeout(() => setBurst(null), 1700);
    setCart(() => ({})); setNote(""); setCartOpen(false); setTab("table");
    void refresh();
  }

  if (!state) {
    if (error) return <main className="p-8 text-center"><p className="mb-4 font-semibold">{error}</p><Button onClick={refresh}>Try again</Button></main>;
    return <Loading label="Finding your table" />;
  }
  if (state.status === "closed") return <Goodbye state={state} name={qr.restaurant.name} onLeave={onLeave} />;

  const active = state.orders.flatMap((o) => o.items).filter((i) => !isGone(i.status) && i.status !== "served").length;
  const tabs = [
    { id: "menu" as const, label: "Menu", icon: UtensilsCrossed, badge: 0 },
    { id: "table" as const, label: "Our table", icon: Soup, badge: active },
    { id: "bill" as const, label: "Bill", icon: ReceiptText, badge: 0 },
  ];

  return (
    <div className="mx-auto min-h-dvh max-w-2xl bg-white pb-40">
      <header className="flex items-center gap-3 bg-brand text-on-brand px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
        <Mark logo={qr.restaurant.logo_url} emoji={qr.restaurant.emoji} className="size-11 text-2xl" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-bold">{qr.restaurant.name}</h1>
          <p className="font-semibold leading-tight">Table {state.table}</p>
        </div>
        <Avatars guests={state.guests} max={3} />
        <button type="button" onClick={() => setCallOpen(true)} aria-label="Call the staff" className="relative grid size-11 shrink-0 place-items-center rounded-full bg-ink text-white">
          <BellRing className="size-5" />
          {state.requests.length > 0 && <span className="absolute -right-0.5 -top-0.5 size-3.5 rounded-full border-2 border-brand bg-chilli" />}
        </button>
      </header>
      {!state.accepting && <p className="bg-ink px-4 py-2 text-center font-semibold text-white">The kitchen is not taking orders right now</p>}
      {error && <p role="alert" className="bg-chilli px-4 py-2 text-center font-semibold text-white">Reconnecting…</p>}

      <main>
        {tab === "menu" && <MenuView menu={qr.menu} cart={cart} setQty={setQty} />}
        {tab === "table" && <TableView state={state} onMenu={() => setTab("menu")} onCancel={(id) => act(async () => { await rpc("cancel_item", { p_token: token, p_item: id }); await refresh(); }, "Cancelled")} />}
        {tab === "bill" && <BillView state={state} token={token} refresh={refresh} onMenu={() => setTab("menu")} />}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-2xl">
        <AnimatePresence>
          {count > 0 && tab === "menu" && (
            <motion.div initial={{ y: 90 }} animate={{ y: 0 }} exit={{ y: 90 }} transition={{ type: "spring", damping: 20, stiffness: 300 }} className="px-3 pb-3">
              <button type="button" onClick={() => setCartOpen(true)} className="flex min-h-14 w-full items-center justify-between rounded-2xl bg-chilli px-5 font-display text-lg font-bold text-white shadow-[0_4px_0_var(--color-chilli-deep),0_10px_24px_rgb(42_21_51/.25)]">
                <motion.span key={count} initial={{ scale: 1.35 }} animate={{ scale: 1 }}>{plural(count, "item")}</motion.span>
                <span>Review order</span><span className="tabular-nums">{rupees(total)}</span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <nav aria-label="Sections" className="relative grid grid-cols-3 border-t border-line bg-white pb-[env(safe-area-inset-bottom)]">
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => { setTab(t.id); window.scrollTo(0, 0); }} aria-current={tab === t.id ? "page" : undefined}
              className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 font-semibold ${tab === t.id ? "text-ink" : "text-soft"}`}>
              {tab === t.id && <motion.span layoutId="tab" className="absolute top-0 h-1 w-14 rounded-b-full bg-brand" />}
              <span className="relative"><t.icon className="size-6" />{t.badge > 0 && <span className="absolute -right-3.5 -top-1.5 min-w-5 rounded-full bg-chilli px-1 text-center text-xs font-bold leading-5 text-white">{t.badge}</span>}</span>
              <span className="text-sm">{t.label}</span>
            </button>
          ))}
        </nav>
      </div>

      <Sheet open={cartOpen && count > 0} onClose={() => setCartOpen(false)} title="Your order">
        <ul className="divide-y divide-line">
          {lines.map(({ item, qty }) => (
            <li key={item.id} className="flex items-center gap-3 py-3">
              <span className="text-2xl" aria-hidden>{item.emoji}</span>
              <div className="min-w-0 flex-1"><p className="font-semibold leading-tight">{item.name}</p><p className="tabular-nums text-soft">{rupees(item.price * qty)}</p></div>
              <Stepper label={item.name} value={qty} onChange={(n) => setQty(item.id, n)} />
            </li>
          ))}
        </ul>
        <label className="mt-3 block"><span className="font-semibold">Note for the kitchen</span>
          <input className="field mt-1" value={note} maxLength={160} placeholder="Less spicy, no onion, allergies" onChange={(e) => setNote(e.target.value)} /></label>
        <Button tone="chilli" className="mt-5 w-full" disabled={!state.accepting} onClick={placeOrder}>Send to kitchen · {rupees(total)}</Button>
        <p className="mt-3 text-center text-sm text-soft">Taxes and fees are added on the bill. You can cancel until the staff accept.</p>
      </Sheet>

      <Sheet open={callOpen} onClose={() => setCallOpen(false)} title="What do you need?">
        <div className="grid grid-cols-2 gap-3 pb-2 pt-1">
          {(Object.keys(REQUESTS) as RequestKind[]).map((kind) => {
            const waiting = state.requests.includes(kind);
            return (
              <button key={kind} type="button" disabled={waiting}
                onClick={() => act(async () => { await rpc("call_staff", { p_token: token, p_kind: kind }); setCallOpen(false); await refresh(); }, "The staff have been told")}
                className={`flex min-h-28 flex-col items-center justify-center gap-1 rounded-3xl p-3 text-center font-semibold ${waiting ? "bg-leaf text-white" : "bg-ground active:bg-line"}`}>
                <span className="text-4xl" aria-hidden>{REQUESTS[kind].emoji}</span>{waiting ? "On the way" : REQUESTS[kind].ask}
              </button>
            );
          })}
        </div>
      </Sheet>

      {burst && (
        <div className="pointer-events-none fixed inset-0 z-[60] overflow-hidden" aria-hidden>
          {burst.map((e, i) => (
            <motion.span key={i} className="absolute bottom-24 left-1/2 text-5xl" initial={{ x: "-50%", y: 0, scale: 0.4 }}
              animate={{ x: `calc(-50% + ${(i - (burst.length - 1) / 2) * (300 / Math.max(burst.length, 4))}px)`, y: [0, -330 - (i % 3) * 70, 160], rotate: (i % 2 ? 1 : -1) * 160, scale: 1.1 }}
              transition={{ duration: 1.5, ease: "easeOut", delay: i * 0.03 }}>{e}</motion.span>
          ))}
        </div>
      )}
    </div>
  );
}

function Goodbye({ state, name, onLeave }: { state: TableState; name: string; onLeave: () => void }) {
  const paid = state.paid_method && state.paid_method !== "none";
  return (
    <main className="grid min-h-dvh place-items-center bg-brand p-6 text-on-brand text-center">
      <div className="max-w-sm">
        <motion.div initial={{ scale: 0 }} animate={{ scale: 1, rotate: [0, -12, 12, 0] }} transition={{ type: "spring", damping: 9 }} className="text-7xl" aria-hidden>🙏</motion.div>
        <h1 className="mt-5 text-4xl font-extrabold">{paid ? "All paid. Thank you!" : "Thanks for stopping by"}</h1>
        <p className="mt-2 text-lg">{paid ? `${rupees(state.bill.total)} received. ` : ""}See you again at {name}.</p>
        <Button tone="ink" className="mt-7" onClick={onLeave}>Start a new order</Button>
      </div>
    </main>
  );
}
