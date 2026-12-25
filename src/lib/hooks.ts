"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/** Re-render on a timer so "4 min" labels keep moving. */
export function useNow(every = 20000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(t);
  }, [every]);
  return now;
}

/**
 * Keeps data fresh: a realtime ping refetches at once, a slow poll covers missed
 * pings, and coming back to the tab refetches too. Results that arrive out of
 * order are dropped.
 */
export function useFresh<T>(load: () => Promise<T>, subscribe: (ping: () => void, up: (ok: boolean) => void) => () => void, enabled = true) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++seq.current;
    try {
      const next = await load();
      if (mine === seq.current) { setData(next); setError(""); }
    } catch (e) {
      if (mine === seq.current) setError((e as Error).message);
    }
  }, [load]);

  useEffect(() => {
    if (!enabled) return;
    let connected = false, last = 0;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const go = () => { last = Date.now(); void refresh(); };
    go();
    const stop = subscribe(
      () => { clearTimeout(pending); pending = setTimeout(go, 120); },
      (ok) => { if (ok && !connected) go(); connected = ok; },
    );
    const poll = setInterval(() => {
      if (!document.hidden && Date.now() - last > (connected ? 25000 : 4000)) go();
    }, 2000);
    const wake = () => { if (!document.hidden) go(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      stop(); clearInterval(poll); clearTimeout(pending); seq.current++;
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [refresh, subscribe, enabled]);

  return { data, error, refresh };
}

const onFullscreen = (cb: () => void) => { document.addEventListener("fullscreenchange", cb); return () => document.removeEventListener("fullscreenchange", cb); };
/** Browsers only allow this from a tap. iPhones don't allow it at all, so `possible` is false there. */
export function useFullscreen() {
  const on = useSyncExternalStore(onFullscreen, () => Boolean(document.fullscreenElement), () => false);
  const possible = useSyncExternalStore(onFullscreen, () => Boolean(document.fullscreenEnabled), () => false);
  return {
    on, possible,
    enter: () => { if (document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(() => {}); },
    leave: () => { if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); },
  };
}

/** Keeps the screen from dimming while cooks have their hands full. */
export function useStayAwake(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, stopped = false;
    const hold = () => {
      if (document.hidden) return;
      navigator.wakeLock.request("screen").then((l) => { if (stopped) void l.release(); else lock = l; }, () => { /* low battery */ });
    };
    hold();
    document.addEventListener("visibilitychange", hold); // the lock is lost whenever the tab is hidden
    return () => { stopped = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, [active]);
}

export const store = {
  get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
  remove(key: string) { try { localStorage.removeItem(key); } catch { /* private mode */ } },
};
