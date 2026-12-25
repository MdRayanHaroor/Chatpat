"use client";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { createContext, useCallback, useContext, useState } from "react";
import { isConfigured } from "@/lib/supabase";

type Toast = { id: number; text: string; bad: boolean };
const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export const useToast = () => useContext(ToastContext);

/** Run an action; if it fails, say why. Resolves true on success. */
export function useAction() {
  const toast = useToast();
  return useCallback(async (fn: () => Promise<unknown>, done?: string) => {
    try { await fn(); if (done) toast(done); return true; }
    catch (e) { toast((e as Error).message, true); return false; }
  }, [toast]);
}

let nextId = 1;
export function Providers({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, bad = false) => {
    const id = nextId++;
    setToasts((t) => [...t.slice(-2), { id, text, bad }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), bad ? 5000 : 2800);
  }, []);
  return (
    <MotionConfig reducedMotion="user">
      <ToastContext.Provider value={push}>
        {isConfigured ? children : <SetupNotice />}
        <div role="status" className="pointer-events-none fixed inset-x-0 top-[max(12px,env(safe-area-inset-top))] z-[100] flex flex-col items-center gap-2 px-4">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div key={t.id} layout initial={{ y: -30, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }}
                className={`max-w-sm rounded-2xl px-4 py-2.5 text-center font-semibold shadow-lg ${t.bad ? "bg-chilli text-white" : "bg-ink text-white"}`}>
                {t.text}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ToastContext.Provider>
    </MotionConfig>
  );
}

function SetupNotice() {
  return (
    <main className="mx-auto max-w-lg p-6 pt-16">
      <h1 className="text-3xl font-bold">Connect Supabase to start</h1>
      <ol className="mt-4 list-decimal space-y-2 pl-5">
        <li>Copy <code>.env.example</code> to <code>.env.local</code>.</li>
        <li>Fill in your Supabase project URL and key.</li>
        <li>Restart with <code>npm run dev</code>.</li>
      </ol>
      <p className="mt-4 text-soft">The README has every step, including the database set-up.</p>
    </main>
  );
}
