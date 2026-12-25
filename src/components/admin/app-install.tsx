"use client";
import { AnimatePresence, motion } from "motion/react";
import { Download, RefreshCw, Share } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button, Sheet } from "@/components/ui";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// The browser offers installation once, soon after loading, so it is caught here before any button exists.
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); offer = e as InstallEvent; tell(); });
  window.addEventListener("appinstalled", () => { offer = null; tell(); });
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const isApplePhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
type Way = "none" | "prompt" | "apple";
const way = (): Way => (isInstalled() ? "none" : offer ? "prompt" : isApplePhone() ? "apple" : "none");

/** Hidden when the app is already installed or this browser can't install it. */
export function InstallButton({ className }: { className: string }) {
  const how = useSyncExternalStore<Way>(subscribe, way, () => "none");
  const [help, setHelp] = useState(false);
  if (how === "none") return null;
  const install = async () => {
    if (how === "apple") { setHelp(true); return; }
    const event = offer;
    if (!event) return;
    await event.prompt();
    await event.userChoice;
    offer = null; tell(); // an offer can only be used once
  };
  return (
    <>
      <button type="button" onClick={install} className={className}><Download className="size-5 shrink-0" />Install app</button>
      <Sheet open={help} onClose={() => setHelp(false)} title="Install on your iPhone or iPad">
        <ol className="list-decimal space-y-3 pb-4 pl-6 text-lg text-ink">
          <li>Tap <Share className="inline size-5 align-text-bottom" aria-hidden /> <b>Share</b> in your browser.</li>
          <li>Choose <b>Add to Home Screen</b>.</li>
          <li>Open Chatpat from the new icon and sign in once more.</li>
        </ol>
      </Sheet>
    </>
  );
}

const BUILD = process.env.NEXT_PUBLIC_BUILD ?? "";

/** For screens left open for days: says when a newer version is live. Never reloads by itself, in case someone is mid-task. */
export function UpdateNotice() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!BUILD || stale) return;
    const check = async () => {
      if (document.hidden) return;
      try {
        const { build } = await (await fetch("/version", { cache: "no-store" })).json();
        if (build && build !== BUILD) setStale(true);
      } catch { /* offline, try again later */ }
    };
    const timer = setInterval(check, 5 * 60000);
    document.addEventListener("visibilitychange", check);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", check); };
  }, [stale]);
  return (
    <AnimatePresence>
      {stale && (
        <motion.div role="status" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-x-3 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink p-3 pl-4 text-white shadow-lg lg:bottom-5">
          <p className="flex-1 font-semibold">A new version of Chatpat is ready</p>
          <Button small onClick={() => window.location.reload()}><RefreshCw className="size-4" />Update</Button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
