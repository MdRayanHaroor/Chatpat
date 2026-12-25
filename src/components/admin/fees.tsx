"use client";
import { Pencil, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useAction } from "@/components/providers";
import { Button, ConfirmButton, Field, Sheet, Toggle } from "@/components/ui";
import { rupees } from "@/lib/format";
import { run, supabase } from "@/lib/supabase";
import { useLive } from "./live";

type Fee = { id: string; name: string; kind: "percent" | "flat"; value: number; optional: boolean; active: boolean };
type Draft = Omit<Fee, "id" | "value"> & { id?: string; value: string };

const isServiceCharge = (name: string) => /service|gratuity|\btips?\b|staff/i.test(name);
const choice = (on: boolean) => `min-h-12 rounded-2xl px-3 font-semibold ${on ? "bg-brand text-on-brand" : "bg-ground"}`;

export function Fees() {
  const { restaurant } = useLive();
  const act = useAction();
  const [fees, setFees] = useState<Fee[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const load = useCallback(async () => setFees((await run(supabase.from("fees").select("*").eq("restaurant_id", restaurant.id).order("created_at"))) as Fee[]), [restaurant.id]);
  useEffect(() => { void act(load); }, [act, load]);

  const save = (d: Draft) => act(async () => {
    const n = Number(d.value.trim());
    if (!d.name.trim()) throw new Error("Give the fee a name");
    if (!d.value.trim() || !Number.isFinite(n) || n < 0) throw new Error("Enter an amount, like 5");
    if (d.kind === "percent" && n > 100) throw new Error("A percentage can't be more than 100");
    if (d.kind === "flat" && n > 10000) throw new Error("A fixed fee can't be more than ₹10,000");
    const row = { name: d.name.trim(), kind: d.kind, value: d.kind === "flat" ? Math.round(n * 100) : n, optional: d.optional, active: d.active, restaurant_id: restaurant.id };
    await run(d.id ? supabase.from("fees").update(row).eq("id", d.id) : supabase.from("fees").insert(row));
    setDraft(null); await load();
  }, "Fee saved");

  return (
    <section className="rounded-3xl bg-white p-5">
      <div className="flex items-center"><h2 className="text-2xl font-bold">Taxes and fees</h2><Button small className="ml-auto" onClick={() => setDraft({ name: "", kind: "percent", value: "", optional: false, active: true })}><Plus className="size-4" />Add</Button></div>
      <p className="mt-1 text-soft">Worked out on the food total. Changes apply to tables that sit down after you save. Anything at 0 stays off the bill.</p>
      <ul className="mt-3 divide-y divide-line">
        {fees.map((f) => (
          <li key={f.id} className="flex min-h-16 items-center gap-3 py-2">
            <div className={`min-w-0 flex-1 ${f.active ? "" : "opacity-60"}`}><p className="font-semibold leading-tight">{f.name}</p>
              <p className="text-soft">{f.kind === "percent" ? `${Number(f.value)}%` : `${rupees(Number(f.value))} per bill`}, {f.optional ? "guests choose" : "always added"}</p></div>
            <button type="button" aria-label={`Edit ${f.name}`} onClick={() => setDraft({ ...f, value: String(f.kind === "flat" ? Number(f.value) / 100 : Number(f.value)) })} className="grid size-11 place-items-center rounded-full hover:bg-ground"><Pencil className="size-4" /></button>
            <Toggle on={f.active} showLabel={false} label={`${f.name} in use`} onChange={(active) => act(async () => { await run(supabase.from("fees").update({ active }).eq("id", f.id)); await load(); }, active ? `${f.name} is on` : `${f.name} is off`)} />
          </li>
        ))}
      </ul>
      {!fees.length && <p className="py-4 text-soft">No fees. Guests pay the menu price.</p>}

      <Sheet open={Boolean(draft)} onClose={() => setDraft(null)} title={draft?.id ? "Edit fee" : "New fee"}>
        {draft && (
          <form className="space-y-4 pb-1" onSubmit={(e) => { e.preventDefault(); void save(draft); }}>
            <Field label="Name on the bill"><input className="field" maxLength={30} placeholder="Packing, convenience, service charge" value={draft.name}
              onChange={(e) => { const name = e.target.value; setDraft({ ...draft, name, optional: draft.optional || (isServiceCharge(name) && !isServiceCharge(draft.name)) }); }} /></Field>
            <div role="group" aria-label="How it is charged" className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={draft.kind === "percent"} className={choice(draft.kind === "percent")} onClick={() => setDraft({ ...draft, kind: "percent" })}>% of the food</button>
              <button type="button" aria-pressed={draft.kind === "flat"} className={choice(draft.kind === "flat")} onClick={() => setDraft({ ...draft, kind: "flat" })}>₹ per bill</button></div>
            <Field label={draft.kind === "percent" ? "Percent" : "Rupees"}><input className="field" inputMode="decimal" value={draft.value} onChange={(e) => setDraft({ ...draft, value: e.target.value })} /></Field>
            <div role="group" aria-label="Who decides" className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={!draft.optional} className={choice(!draft.optional)} onClick={() => setDraft({ ...draft, optional: false })}>Always added</button>
              <button type="button" aria-pressed={draft.optional} className={choice(draft.optional)} onClick={() => setDraft({ ...draft, optional: true })}>Guests choose</button></div>
            {draft.optional && <p className="text-soft">It starts off. Guests can add it on their Bill page.</p>}
            {!draft.optional && isServiceCharge(draft.name) && <p role="alert" className="rounded-2xl bg-chilli/10 p-4 text-chilli-deep"><b>In India, a service charge can&apos;t be added automatically,</b> even under another name. Restaurants have been fined for it. Pick &quot;Guests choose&quot;, and check with your accountant if you&apos;re unsure.</p>}
            <div className="flex gap-3"><Button type="submit" tone="leaf" className="flex-1">Save fee</Button>
              {draft.id && <ConfirmButton confirm="Delete it?" onConfirm={() => act(async () => { await run(supabase.from("fees").delete().eq("id", draft.id!)); setDraft(null); await load(); }, "Fee deleted")}>Delete</ConfirmButton>}</div>
          </form>
        )}
      </Sheet>
    </section>
  );
}
