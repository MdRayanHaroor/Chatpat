"use client";
import { Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { useAction, useToast } from "@/components/providers";
import { Button, Empty, Sheet, Toggle } from "@/components/ui";
import { feeLabel, isBilled, rupees, signed } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import type { PayMethod, TableState } from "@/lib/types";

export function upiLink(upi: { id: string; name: string }, paise: number, note: string) {
  const q = [["pa", upi.id], ["pn", upi.name], ["am", (paise / 100).toFixed(2)], ["cu", "INR"], ["tn", note]];
  // UPI apps expect %20, not the + that URLSearchParams would write
  return "upi://pay?" + q.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, "@")}`).join("&");
}

/** iPhones have no UPI app picker: a plain upi:// link opens whichever app claimed it, often WhatsApp. So name the app. */
const IOS_APPS = [
  { name: "Google Pay", prefix: "gpay://upi/pay" },
  { name: "PhonePe", prefix: "phonepe://pay" },
  { name: "Paytm", prefix: "paytmmp://pay" },
];
function deviceKind(): "ios" | "android" | "other" {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "other";
}

export function BillView({ state, token, refresh, onMenu }: { state: TableState; token: string; refresh: () => Promise<void>; onMenu: () => void }) {
  const act = useAction();
  const [paying, setPaying] = useState(false);
  const left = useRef(false); // true once they went to a UPI app, so closing the sheet must not let someone else pay too
  const [asking, setAsking] = useState(false);
  const [released, setReleased] = useState(false);
  useEffect(() => {
    // ask as soon as they come back from the UPI app
    const back = () => { if (!document.hidden && left.current) { setPaying(false); setAsking(true); } };
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, []);
  const { bill } = state;
  const lines = state.orders.flatMap((o) => o.items.map((i) => ({ ...i, guest: o.guest_id }))).filter((i) => isBilled(i.status));
  const merged = [...lines.reduce((m, i) => { const k = `${i.name}|${i.price}`; const e = m.get(k); if (e) e.qty += i.qty; else m.set(k, { ...i }); return m; }, new Map<string, (typeof lines)[number]>()).values()];

  if (!lines.length) return <Empty emoji="🧾" title="No bill yet"><p>{bill.waiting ? "Your order is waiting for the staff to accept it." : "Once your order is accepted, the bill builds itself here."}</p>{!bill.waiting && <Button className="mt-5" onClick={onMenu}>Browse the menu</Button>}</Empty>;

  const claimed = state.payment?.status === "claimed" ? state.payment : null;
  const claimer = state.guests.find((g) => g.id === claimed?.guest_id);
  const payer = bill.paying && bill.paying !== state.me ? state.guests.find((g) => g.id === bill.paying) : null;
  const startPaying = () => act(async () => {
    try { await rpc("start_payment", { p_token: token }); left.current = false; setReleased(false); setAsking(false); setPaying(true); } finally { await refresh(); }
  });
  const release = () => act(async () => { await rpc("stop_payment", { p_token: token }); left.current = false; setReleased(true); setAsking(false); await refresh(); });
  const stopPaying = () => { setPaying(false); if (left.current) setAsking(true); else void release(); };
  const claim = (method: PayMethod) => act(async () => { await rpc("claim_payment", { p_token: token, p_method: method }); setPaying(false); setAsking(false); left.current = false; await refresh(); }, "The staff have been told");
  // still holding the bill but nothing on screen: they refreshed the page halfway through
  const unfinished = bill.paying === state.me && !paying && !asking && !released;

  return (
    <div className="p-4">
      <h2 className="text-2xl font-bold">Bill for table {state.table}</h2>
      <ul className="mt-3 divide-y divide-line">
        {merged.map((i) => (
          <li key={i.id} className="flex gap-3 py-2.5"><span aria-hidden>{i.emoji}</span><span className="flex-1">{i.qty} × {i.name}</span><span className="tabular-nums">{rupees(i.price * i.qty)}</span></li>
        ))}
      </ul>
      <dl className="mt-2 space-y-1 border-t-2 border-dashed border-line pt-3">
        <div className="flex justify-between"><dt>Subtotal</dt><dd className="tabular-nums">{rupees(bill.subtotal)}</dd></div>
        {bill.fees.filter((f) => f.on).map((f) => <div key={f.id} className={`flex justify-between ${f.type === "discount" ? "font-semibold text-leaf" : ""}`}><dt>{feeLabel(f)}</dt><dd className="tabular-nums">{signed(f)}</dd></div>)}
        <div className="flex items-baseline justify-between font-display text-3xl font-extrabold"><dt>Total</dt><dd className="tabular-nums">{rupees(bill.total)}</dd></div>
      </dl>
      {!claimed && !payer && bill.fees.some((f) => f.optional && f.type === "fee") && (
        <section className="mt-4 rounded-3xl bg-ground px-4 py-2" aria-label="Optional extras">
          {bill.fees.filter((f) => f.optional && f.type === "fee").map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-3 py-1"><div><p className="font-semibold leading-tight">{feeLabel(f)}, {rupees(f.amount)}</p><p className="text-sm text-soft">Optional. It&apos;s up to you.</p></div>
              <Toggle on={f.on} showLabel={false} label={`Add ${f.name}`} onChange={(on) => act(async () => { try { await rpc("guest_fee", { p_token: token, p_fee: f.id, p_on: on }); } finally { await refresh(); } })} /></div>
          ))}
        </section>
      )}

      {state.guests.length > 1 && (
        <section className="mt-6 rounded-3xl bg-ground p-4">
          <h3 className="text-lg font-bold">Who had what</h3>
          <p className="text-soft">Fees and discounts included, for settling up between friends.</p>
          <ul className="mt-2 space-y-1.5">
            {state.guests.map((g) => {
              const own = lines.filter((l) => l.guest === g.id).reduce((n, l) => n + l.price * l.qty, 0);
              return own ? <li key={g.id} className="flex justify-between"><span>{g.avatar} {g.id === state.me ? "You" : g.name}</span><span className="tabular-nums">{rupees(Math.round((own * bill.total) / bill.subtotal))}</span></li> : null;
            })}
          </ul>
        </section>
      )}

      {claimed ? (
        <div className="mt-6 rounded-3xl bg-brand/30 p-5 text-center" role="status">
          <p className="font-display text-xl font-bold">{claimed.method === "upi" ? "Waiting for the staff to confirm" : `Paying by ${claimed.method}`}</p>
          <p className="mt-1">{claimed.method === "upi" ? `${claimer?.id === state.me ? "You" : claimer?.name ?? "Someone"} paid ${rupees(claimed.amount)} by UPI. This page updates when it is confirmed.` : `Someone will come to collect ${rupees(claimed.amount)}.`}</p>
          {claimer?.id === state.me && <button type="button" className="mt-2 min-h-11 font-semibold underline underline-offset-4" onClick={startPaying}>Pay another way</button>}
        </div>
      ) : unfinished ? (
        <section className="mt-6 rounded-3xl bg-marigold/30 p-5"><h3 className="mb-3 text-xl font-bold">Did your payment go through?</h3><PaidQuestion onPaid={() => claim("upi")} onRetry={startPaying} onRelease={release} /></section>
      ) : (
        <>
          <Button tone="leaf" className="mt-6 w-full" disabled={bill.waiting > 0 || Boolean(payer)} onClick={startPaying}>{payer ? `${payer.avatar} ${payer.name} is paying` : `Pay ${rupees(bill.total)}`}</Button>
          <p className="mt-3 text-center text-sm text-soft">{bill.waiting > 0 ? "Some items are still waiting to be accepted. You can pay after that." : payer ? "The button comes back if they change their mind, or after 5 minutes." : "One person pays for the whole table."}</p>
        </>
      )}
      <PaySheet open={paying} onClose={stopPaying} state={state} onClaim={claim} onLeave={() => { left.current = true; }} />
      <Sheet open={asking} onClose={() => setAsking(false)} title="Did your payment go through?"><PaidQuestion onPaid={() => claim("upi")} onRetry={startPaying} onRelease={release} /></Sheet>
    </div>
  );
}

function PaidQuestion({ onPaid, onRetry, onRelease }: { onPaid: () => unknown; onRetry: () => unknown; onRelease: () => unknown }) {
  return (
    <div className="space-y-3 pb-2">
      <p>Check your UPI app if you&apos;re not sure. Until you answer, others at the table have to wait up to 5 minutes to pay.</p>
      <Button tone="leaf" className="w-full" onClick={onPaid}>Yes, I&apos;ve paid</Button>
      <Button tone="plain" className="w-full" onClick={onRetry}>No, try again</Button>
      <Button tone="plain" className="w-full" onClick={onRelease}>No, let someone else pay</Button>
    </div>
  );
}

function PaySheet({ open, onClose, state, onClaim, onLeave }: { onLeave: () => void; open: boolean; onClose: () => void; state: TableState; onClaim: (m: PayMethod) => unknown }) {
  const toast = useToast();
  const { upi, bill } = state;
  const link = upi ? upiLink(upi, bill.total, `Table ${state.table}`) : "";
  const [qr, setQr] = useState("");
  const device = open ? deviceKind() : "other";
  const button = "flex min-h-14 items-center justify-center rounded-2xl bg-leaf font-display text-lg font-bold text-white shadow-[0_4px_0_var(--color-leaf-deep)] active:translate-y-[3px] active:shadow-none";
  useEffect(() => { if (open && link) void QRCode.toDataURL(link, { width: 480, margin: 1, color: { dark: "#2a1533" } }).then(setQr); }, [open, link]);
  return (
    <Sheet open={open} onClose={onClose} title={`Pay ${rupees(bill.total)}`}>
      {upi && (
        <div className="space-y-4">
          {device === "android" && <a href={link} onClick={onLeave} className={button}>Choose a UPI app</a>}
          {device === "ios" && <div className="grid gap-3" role="group" aria-label="Pay with">{IOS_APPS.map((a) => <a key={a.name} href={link.replace("upi://pay", a.prefix)} onClick={onLeave} className={button}>{a.name}</a>)}</div>}
          {device !== "other" && <p className="text-center text-soft">Pay in the app, then come back here and tap <b className="text-ink">I&apos;ve paid</b>.</p>}
          <div className="flex items-center gap-4 rounded-3xl bg-ground p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {qr && <img src={qr} alt={`UPI QR code to pay ${rupees(bill.total)}`} className="size-32 rounded-xl" />}
            <div className="min-w-0"><p className="font-semibold">{device === "other" ? "Scan with any UPI app" : "Using another app or phone?"}</p><p className="text-soft">{device === "other" ? "Or pay to this UPI ID." : "Scan this code, or pay to this UPI ID."}</p>
              <button type="button" className="mt-1 flex min-h-11 items-center gap-2 font-semibold underline underline-offset-4 [overflow-wrap:anywhere]"
                onClick={() => navigator.clipboard.writeText(upi.id).then(() => toast("UPI ID copied"), () => toast("Could not copy. Hold the ID to select it", true))}><Copy className="size-4 shrink-0" />{upi.id}</button></div>
          </div>
          <Button className="w-full" onClick={() => onClaim("upi")}>I&apos;ve paid</Button>
        </div>
      )}
      <div className="mt-5 pb-2">
        <p className="mb-2 font-semibold text-soft">{upi ? "Or pay the staff" : "Pay the staff"}</p>
        <div className="grid grid-cols-2 gap-3"><Button tone="plain" onClick={() => onClaim("cash")}>💵 Cash</Button><Button tone="plain" onClick={() => onClaim("card")}>💳 Card</Button></div>
      </div>
    </Sheet>
  );
}
