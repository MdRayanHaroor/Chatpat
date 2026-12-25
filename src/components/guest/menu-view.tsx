"use client";
import { motion } from "motion/react";
import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { DietMark, Stepper, Toggle } from "@/components/ui";
import { rupees } from "@/lib/format";
import type { MenuCategory, MenuItem } from "@/lib/types";
import type { Cart } from "./guest-app";

export function MenuView({ menu, cart, setQty }: { menu: MenuCategory[]; cart: Cart; setQty: (id: string, qty: number) => void }) {
  const [query, setQuery] = useState("");
  const [vegOnly, setVegOnly] = useState(false);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return menu.map((c) => ({ ...c, items: c.items.filter((i) => (!vegOnly || i.diet === "veg") && (!q || `${i.name} ${i.description} ${c.name}`.toLowerCase().includes(q))) })).filter((c) => c.items.length);
  }, [menu, query, vegOnly]);
  const popular = !query && !vegOnly ? menu.flatMap((c) => c.items).filter((i) => i.popular && i.available).slice(0, 8) : [];

  return (
    <>
      <div className="flex items-center gap-3 px-4 pt-4">
        <label className="relative min-w-0 flex-1"><span className="sr-only">Search the menu</span>
          <Search className="absolute left-3.5 top-3.5 size-5 text-soft" aria-hidden />
          <input type="search" className="field !pl-11" placeholder="Search dishes" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <Toggle on={vegOnly} onChange={setVegOnly} label="Veg" />
      </div>

      <nav aria-label="Menu sections" className="no-scrollbar sticky top-0 z-20 flex gap-2 overflow-x-auto bg-white px-4 py-3">
        {shown.map((c) => (
          <button key={c.id} type="button" onClick={() => document.getElementById(`cat-${c.id}`)?.scrollIntoView({ behavior: "smooth" })}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-ground px-4 font-semibold active:bg-line"><span aria-hidden>{c.emoji}</span>{c.name}</button>
        ))}
      </nav>

      {popular.length > 0 && (
        <section aria-label="Everyone's favourites" className="pb-2">
          <h2 className="px-4 text-2xl font-bold">Everyone&apos;s favourites</h2>
          <div className="no-scrollbar mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-3">
            {popular.map((i) => (
              <div key={i.id} className="flex w-40 shrink-0 snap-start flex-col rounded-3xl bg-brand/25 p-3">
                <Picture item={i} className="h-24 w-full text-6xl" />
                <p className="mt-2 flex-1 font-semibold leading-tight">{i.name}</p>
                <div className="mt-2 flex items-center justify-between"><span className="tabular-nums">{rupees(i.price)}</span><QuickAdd item={i} qty={cart[i.id] ?? 0} setQty={setQty} /></div>
              </div>
            ))}
          </div>
        </section>
      )}

      {shown.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-16 px-4 pt-5">
          <h2 className="text-2xl font-bold">{c.name}</h2>
          <ul className="divide-y divide-line">
            {c.items.map((i) => (
              <li key={i.id} className={`flex gap-4 py-4 ${i.available ? "" : "opacity-60"}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2"><DietMark diet={i.diet} />{i.spice > 0 && <span className="text-xs" role="img" aria-label={`Spice level ${i.spice} of 3`}>{"🌶️".repeat(i.spice)}</span>}</div>
                  <h3 className="mt-1 text-lg font-bold">{i.name}</h3>
                  <p className="tabular-nums">{rupees(i.price)}</p>
                  {i.description && <p className="mt-1 text-soft">{i.description}</p>}
                </div>
                <div className="flex w-28 shrink-0 flex-col items-center">
                  <Picture item={i} className="h-24 w-28 text-5xl" />
                  <div className="-mt-4">
                    {!i.available ? <span className="rounded-full bg-ink px-3 py-1 text-sm font-semibold text-white">Sold out</span>
                      : cart[i.id] ? <div className="rounded-2xl bg-white shadow-md"><Stepper label={i.name} value={cart[i.id]} onChange={(n) => setQty(i.id, n)} /></div>
                      : <button type="button" onClick={() => setQty(i.id, 1)} aria-label={`Add ${i.name}`} className="min-h-10 rounded-2xl bg-brand px-6 font-display text-lg font-bold text-on-brand shadow-[0_3px_0_var(--color-brand-deep)] active:translate-y-[2px] active:shadow-none">Add</button>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!shown.length && <p className="px-6 py-14 text-center text-soft">{menu.length ? "Nothing matches. Try another word or turn off Veg." : "The menu is being written. Please ask the staff."}</p>}
    </>
  );
}

function Picture({ item, className }: { item: MenuItem; className: string }) {
  return item.image_url
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={item.image_url} alt="" loading="lazy" className={`rounded-2xl object-cover ${className}`} />
    : <span aria-hidden className={`grid place-items-center rounded-2xl bg-ground ${className}`}>{item.emoji}</span>;
}

function QuickAdd({ item, qty, setQty }: { item: MenuItem; qty: number; setQty: (id: string, qty: number) => void }) {
  return (
    <motion.button type="button" whileTap={{ scale: 0.85 }} disabled={qty >= 20} onClick={() => setQty(item.id, qty + 1)} aria-label={`Add ${item.name}${qty ? `, ${qty} in your order` : ""}`}
      className="grid size-11 place-items-center rounded-full bg-ink font-display text-lg font-bold text-white">{qty || <Plus className="size-5" strokeWidth={3} />}</motion.button>
  );
}
