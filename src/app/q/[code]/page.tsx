"use client";
import { motion } from "motion/react";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, Empty, Loading, Mark } from "@/components/ui";
import { GuestApp } from "@/components/guest/guest-app";
import { AVATARS } from "@/lib/format";
import { store } from "@/lib/hooks";
import { useTheme } from "@/lib/theme";
import { rpc } from "@/lib/supabase";
import type { QrResult, TableState } from "@/lib/types";

/** One phone counts once per sticker every 3 hours, however often the page reloads. Staff previews never count. */
function countScan(code: string) {
  const key = `chatpat:scan:${code}`;
  if (new URLSearchParams(window.location.search).has("preview") || Date.now() - Number(store.get(key) ?? 0) < 3 * 3600000) return;
  store.set(key, String(Date.now())); // before the call, so two loads at once count once
  rpc("count_scan", { p_code: code }).catch(() => store.remove(key));
}

export default function ScanPage() {
  const code = String(useParams<{ code: string }>().code).toUpperCase();
  const [qr, setQr] = useState<QrResult | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  useTheme(qr?.state === "ok" ? qr.restaurant.theme_color : null);
  const key = `chatpat:visit:${code}`;

  const load = useCallback(async () => {
    setError("");
    try {
      const saved = store.get(key);
      const [result, visit] = await Promise.all([
        rpc<QrResult>("open_qr", { p_code: code }),
        saved ? rpc<TableState | null>("table_state", { p_token: saved }) : null,
      ]);
      // yesterday's visit is over: start fresh instead of showing an old bill
      if (saved && visit?.status === "open") setToken(saved);
      else { store.remove(key); setToken(null); }
      setQr(result);
      if (result.state !== "unknown") countScan(code);
    } catch (e) { setError((e as Error).message); }
  }, [code, key]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <Empty emoji="📡" title="Could not load the menu"><p>{error}</p><Button className="mt-5" onClick={load}>Try again</Button></Empty>;
  if (!qr) return <Loading label="Warming up the menu" />;
  if (qr.state === "unknown") return <Empty emoji="🤔" title="We don't know this code"><p>Check that you scanned the sticker on your table, or ask the staff for help.</p></Empty>;
  if (qr.state === "paused") return <Empty emoji="😴" title="This sticker is taking a break"><p>Ordering from here is paused. The staff at {qr.restaurant} can take your order.</p></Empty>;
  if (qr.state === "unassigned") return <Empty emoji="🪑" title="No table linked yet"><p>Show the staff at {qr.restaurant} this code so they can link it: <b className="text-ink">{qr.code}</b></p></Empty>;
  if (token) return <GuestApp key={token} qr={qr} token={token} reloadMenu={load} onLeave={() => { store.remove(key); setToken(null); setQr(null); void load(); }} />;
  return <Welcome code={code} qr={qr} onJoined={(t) => { store.set(key, t); setToken(t); }} />;
}

function Welcome({ code, qr, onJoined }: { code: string; qr: Extract<QrResult, { state: "ok" }>; onJoined: (token: string) => void }) {
  const [name, setName] = useState(() => store.get("chatpat:name") ?? "");
  const [avatar, setAvatar] = useState(() => store.get("chatpat:avatar") ?? AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  const [error, setError] = useState("");
  async function join() {
    if (!name.trim()) { setError("Type your name so the table knows who ordered what"); return; }
    try {
      const { token } = await rpc<{ token: string }>("join_table", { p_code: code, p_name: name.trim(), p_avatar: avatar });
      store.set("chatpat:name", name.trim()); store.set("chatpat:avatar", avatar);
      onJoined(token);
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <main className="flex min-h-dvh flex-col bg-brand text-on-brand">
      <div className="grid flex-1 place-items-center px-6 pb-8 pt-10 text-center">
        <div>
          <motion.div initial={{ scale: 0, rotate: -30 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", damping: 10 }}
            className="mx-auto w-fit rounded-full ring-[10px] ring-white/40"><Mark logo={qr.restaurant.logo_url} emoji={qr.restaurant.emoji} className="size-28 text-6xl" /></motion.div>
          <h1 className="mt-6 text-4xl font-extrabold [overflow-wrap:anywhere]">{qr.restaurant.name}</h1>
          {qr.restaurant.tagline && <p className="mt-1 text-lg">{qr.restaurant.tagline}</p>}
          <p className="mt-4 inline-block rounded-full bg-ink px-5 py-1.5 font-display text-xl font-bold text-white">Table {qr.table}</p>
        </div>
      </div>
      <form className="mx-auto w-full max-w-lg rounded-t-[32px] bg-white px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-6 sm:mb-10 sm:rounded-[32px] text-ink" onSubmit={(e) => { e.preventDefault(); void join(); }}>
        {qr.seated.length > 0 && (
          <p className="mb-4 rounded-2xl bg-ground px-4 py-2.5">
            Already here: {qr.seated.map((g) => `${g.avatar} ${g.name}`).join(", ")}
          </p>
        )}
        <label htmlFor="name" className="font-display text-xl font-bold">What should we call you?</label>
        <input id="name" className="field mt-2" value={name} maxLength={24} autoComplete="given-name" placeholder="Your name" onChange={(e) => { setName(e.target.value); setError(""); }} aria-describedby={error ? "name-error" : undefined} />
        <div className="no-scrollbar -mx-6 mt-3 flex gap-2 overflow-x-auto px-6 py-1" role="group" aria-label="Pick your table buddy">
          {AVATARS.map((a) => (
            <button key={a} type="button" aria-label={`Buddy ${a}`} aria-pressed={avatar === a} onClick={() => setAvatar(a)}
              className={`grid size-12 shrink-0 place-items-center rounded-full text-2xl transition ${avatar === a ? "scale-110 bg-brand" : "bg-ground"}`}>{a}</button>
          ))}
        </div>
        {error && <p id="name-error" role="alert" className="mt-2 font-semibold text-chilli">{error}</p>}
        <Button tone="chilli" className="mt-4 w-full" onClick={join}>See the menu</Button>
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </main>
  );
}
