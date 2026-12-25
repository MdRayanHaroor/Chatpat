"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAction, useToast } from "@/components/providers";
import { plural, REQUESTS } from "@/lib/format";
import { store, useFresh } from "@/lib/hooks";
import { chime, unlockSound } from "@/lib/sound";
import { rpc, supabase } from "@/lib/supabase";
import type { Live, LiveSession, Restaurant, Status } from "@/lib/types";

type Ctx = {
  restaurant: Restaurant; reloadRestaurant: () => Promise<void>; isOwner: boolean;
  live: Live | null; error: string; refresh: () => Promise<void>;
  setStatus: (ids: string[], status: Status) => Promise<boolean>;
  finishRequest: (id: string) => Promise<boolean>;
  muted: boolean; setMuted: (m: boolean) => void;
  /** Kitchen screen with no menus around it. Remembered on this device. */
  kitchenMode: boolean; setKitchenMode: (on: boolean) => void;
};
const LiveContext = createContext<Ctx | null>(null);
export const useLive = () => useContext(LiveContext)!;

export const allItems = (s: LiveSession) => s.orders.flatMap((o) => o.items);
export type Mood = "free" | "seated" | "new" | "call" | "pay" | "ready" | "cooking" | "eating";
/** The single most urgent thing about a table. Drives its colour everywhere. */
export function moodOf(s: LiveSession | undefined): Mood {
  if (!s) return "free";
  const has = (x: Status) => allItems(s).some((i) => i.status === x);
  if (has("placed")) return "new";
  if (s.payment?.status === "claimed") return "pay";
  if (s.requests.length) return "call";
  if (has("ready")) return "ready";
  if (has("accepted") || has("cooking")) return "cooking";
  return has("served") ? "eating" : "seated";
}
export const MOODS: Record<Mood, { label: string; color: string; text: string }> = {
  free: { label: "Free", color: "#ffffff", text: "#2a1533" },
  seated: { label: "Browsing", color: "#e4d6ea", text: "#2a1533" },
  new: { label: "New order", color: "#d7263d", text: "#ffffff" },
  call: { label: "Needs you", color: "#ffb200", text: "#2a1533" },
  pay: { label: "Paying", color: "#2a1533", text: "#ffffff" },
  ready: { label: "Ready", color: "#0f7b55", text: "#ffffff" },
  cooking: { label: "Cooking", color: "#f7a072", text: "#2a1533" },
  eating: { label: "Eating", color: "#f3e3b8", text: "#2a1533" },
};

export function LiveProvider({ restaurant, reloadRestaurant, children }: { restaurant: Restaurant; reloadRestaurant: () => Promise<void>; children: React.ReactNode }) {
  const toast = useToast();
  const act = useAction();
  const rid = restaurant.id;
  const [muted, setMutedState] = useState(() => store.get("chatpat:muted") === "1");
  const setMuted = (m: boolean) => { setMutedState(m); store.set("chatpat:muted", m ? "1" : "0"); if (!m) { unlockSound(); chime.order(); } };

  const [kitchenMode, setKitchenState] = useState(() => store.get("chatpat:kitchen") === "1");
  const setKitchenMode = (on: boolean) => { setKitchenState(on); store.set("chatpat:kitchen", on ? "1" : "0"); };

  const load = useCallback(() => rpc<Live>("staff_live", { p_restaurant: rid }), [rid]);
  const subscribe = useCallback((ping: () => void, up: (ok: boolean) => void) => {
    let channel = supabase.channel(`staff:${rid}`);
    for (const table of ["sessions", "guests", "orders", "order_items", "requests", "payments"]) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `restaurant_id=eq.${rid}` }, ping);
    }
    channel.subscribe((s) => up(s === "SUBSCRIBED"));
    return () => { void supabase.removeChannel(channel); };
  }, [rid]);
  const { data: live, error, refresh } = useFresh(load, subscribe);

  useEffect(() => { window.addEventListener("pointerdown", unlockSound); return () => window.removeEventListener("pointerdown", unlockSound); }, []);

  // announce anything that was not there a moment ago
  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!live) return;
    const now = new Set<string>();
    let sound: "order" | "call" | "" = "";
    for (const s of live.sessions) {
      for (const o of s.orders) {
        if (!o.items.some((i) => i.status === "placed")) continue;
        now.add(o.id);
        if (known.current && !known.current.has(o.id)) { toast(`Table ${s.table_label}: ${plural(o.items.reduce((n, i) => n + i.qty, 0), "new item")}`); sound = "order"; }
      }
      for (const r of s.requests) {
        now.add(r.id);
        if (known.current && !known.current.has(r.id)) { toast(`Table ${s.table_label} ${REQUESTS[r.kind].staff}`); sound ||= "call"; }
      }
      if (s.payment?.status === "claimed") {
        const k = `pay:${s.id}:${s.payment.method}`;
        now.add(k);
        if (known.current && !known.current.has(k)) { toast(`Table ${s.table_label} is paying by ${s.payment.method === "upi" ? "UPI" : s.payment.method}`); sound ||= "call"; }
      }
    }
    known.current = now;
    if (sound && !muted) chime[sound]();
    document.title = now.size ? `(${now.size}) ${restaurant.name}` : restaurant.name;
  }, [live, muted, toast, restaurant.name]);

  const setStatus = useCallback((ids: string[], status: Status) => act(async () => { await rpc("set_item_status", { p_items: ids, p_status: status }); await refresh(); }), [act, refresh]);
  const finishRequest = useCallback((id: string) => act(async () => { await rpc("finish_request", { p_request: id }); await refresh(); }), [act, refresh]);

  return <LiveContext value={{ restaurant, reloadRestaurant, isOwner: restaurant.role === "owner", live, error, refresh, setStatus, finishRequest, muted, setMuted, kitchenMode, setKitchenMode }}>{children}</LiveContext>;
}
