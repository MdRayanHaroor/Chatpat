"use client";
import { useCallback, useEffect, useRef, useState } from "react";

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

export const store = {
  get(key: string) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
  remove(key: string) { try { localStorage.removeItem(key); } catch { /* private mode */ } },
};
