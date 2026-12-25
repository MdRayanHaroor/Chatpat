"use client";
import { AnimatePresence, motion } from "motion/react";
import { Loader2, Minus, Plus, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { Diet, Guest, Status } from "@/lib/types";
import { STATUS } from "@/lib/format";

type Tone = "brand" | "chilli" | "leaf" | "ink" | "plain";
const TONES: Record<Tone, string> = {
  brand: "bg-brand text-on-brand shadow-[0_4px_0_var(--color-brand-deep)]",
  chilli: "bg-chilli text-white shadow-[0_4px_0_var(--color-chilli-deep)]",
  leaf: "bg-leaf text-white shadow-[0_4px_0_var(--color-leaf-deep)]",
  ink: "bg-ink text-white shadow-[0_4px_0_#12061a]",
  plain: "bg-white text-ink shadow-[0_4px_0_#d8c9dd] ring-1 ring-line",
};

/** Chunky key-cap button. Async handlers show a spinner and ignore double taps. */
export function Button({ tone = "brand", small, className = "", onClick, children, disabled, ...rest }:
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & { tone?: Tone; small?: boolean; onClick?: () => unknown }) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return (
    <button type="button" {...rest} disabled={disabled || busy}
      onClick={onClick && (async () => { setBusy(true); try { await onClick(); } finally { if (alive.current) setBusy(false); } })}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-display font-bold transition-transform duration-75 active:translate-y-[3px] active:shadow-none disabled:opacity-55 ${small ? "min-h-10 px-3.5 text-[15px]" : "min-h-12 px-5 text-lg"} ${TONES[tone]} ${className}`}>
      {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Bottom sheet on phones, centred dialog on larger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close.current();
      if (e.key !== "Tab" || !ref.current) return;
      const all = ref.current.querySelectorAll<HTMLElement>("button:not(:disabled),a[href],input,select,textarea");
      if (!all.length) return;
      const first = all[0], last = all[all.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; before?.focus?.(); };
  }, [open]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={(e) => e.target === e.currentTarget && onClose()}>
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
            initial={{ y: 80 }} animate={{ y: 0 }} exit={{ y: 80 }} transition={{ type: "spring", damping: 26, stiffness: 320 }}
            className="flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-white outline-none sm:rounded-[28px]">
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-4">
              <h2 id={titleId} className="text-2xl font-bold">{title}</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid size-11 place-items-center rounded-full hover:bg-ground"><X /></button>
            </div>
            <div className="overflow-y-auto overscroll-contain px-5 pb-[max(20px,env(safe-area-inset-bottom))]">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** The restaurant's logo, or its emoji until one is uploaded. */
export function Mark({ logo, emoji, className }: { logo: string; emoji: string; className: string }) {
  return logo
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={logo} alt="" className={`shrink-0 rounded-full bg-white object-contain ${className}`} />
    : <span aria-hidden className={`grid shrink-0 place-items-center rounded-full bg-white ${className}`}>{emoji}</span>;
}

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block font-semibold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-sm text-soft">{hint}</span>}
    </label>
  );
}

export function Toggle({ on, onChange, label, showLabel = true }: { on: boolean; onChange: (on: boolean) => void; label: string; showLabel?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="inline-flex min-h-11 items-center gap-2.5 font-semibold">
      <span className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors ${on ? "justify-end bg-leaf" : "justify-start bg-[#a898b0]"}`}>
        <motion.span layout transition={{ type: "spring", damping: 24, stiffness: 500 }} className="size-5 rounded-full bg-white" />
      </span>
      {showLabel && label}
    </button>
  );
}

export function Stepper({ value, onChange, min = 0, max = 20, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; label: string }) {
  const cls = "grid size-10 place-items-center rounded-xl disabled:opacity-35 active:bg-black/10";
  return (
    <div className="inline-flex items-center rounded-2xl bg-brand/35" role="group" aria-label={label}>
      <button type="button" className={cls} aria-label={`Less ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus className="size-4" strokeWidth={3} /></button>
      <span className="min-w-6 text-center font-display text-lg font-bold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={cls} aria-label={`More ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus className="size-4" strokeWidth={3} /></button>
    </div>
  );
}

/** The square mark every Indian menu carries. */
export function DietMark({ diet }: { diet: Diet }) {
  const color = { veg: "#0f7b55", egg: "#d98a00", nonveg: "#a3142a" }[diet];
  return (
    <span role="img" aria-label={{ veg: "Veg", egg: "Contains egg", nonveg: "Non-veg" }[diet]} className="inline-grid size-4 shrink-0 place-items-center rounded-[4px] border-2 bg-white" style={{ borderColor: color }}>
      <span className="size-1.5 rounded-full" style={{ background: color }} />
    </span>
  );
}

export function StatusChip({ status, side }: { status: Status; side: "guest" | "staff" }) {
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-sm font-semibold ${STATUS[status].chip}`}>{STATUS[status][side]}</span>;
}

export function Avatars({ guests, max = 5 }: { guests: Pick<Guest, "name" | "avatar">[]; max?: number }) {
  return (
    <span className="flex -space-x-2" role="img" aria-label={guests.map((g) => g.name).join(", ")}>
      {guests.slice(0, max).map((g, i) => (
        <motion.span key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} className="grid size-9 place-items-center rounded-full border-2 border-white bg-ground text-lg">{g.avatar}</motion.span>
      ))}
      {guests.length > max && <span className="grid size-9 place-items-center rounded-full border-2 border-white bg-ink text-sm font-bold text-white">+{guests.length - max}</span>}
    </span>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="grid min-h-[50dvh] place-items-center" role="status">
      <div className="text-center"><div className="wobble text-5xl" aria-hidden>🍲</div><p className="mt-3 font-semibold text-soft">{label}</p></div>
    </div>
  );
}

export function Empty({ emoji, title, children }: { emoji: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-sm px-6 py-14 text-center">
      <div className="text-5xl" aria-hidden>{emoji}</div>
      <h2 className="mt-3 text-2xl font-bold">{title}</h2>
      {children && <div className="mt-2 text-soft">{children}</div>}
    </div>
  );
}

/** Two-tap confirm, so nobody clears a table by accident. */
export function ConfirmButton({ children, confirm, onConfirm, tone = "plain", small }: { children: React.ReactNode; confirm: string; onConfirm: () => unknown; tone?: Tone; small?: boolean }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 3500);
    return () => clearTimeout(t);
  }, [armed]);
  return <Button small={small} tone={armed ? "chilli" : tone} onClick={() => { if (!armed) { setArmed(true); return; } setArmed(false); return onConfirm(); }}>{armed ? confirm : children}</Button>;
}
