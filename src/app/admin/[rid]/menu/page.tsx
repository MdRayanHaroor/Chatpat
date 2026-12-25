"use client";
import { FileSpreadsheet, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLive } from "@/components/admin/live";
import { MenuImport } from "@/components/admin/menu-import";
import { useAction } from "@/components/providers";
import { Button, ConfirmButton, DietMark, Empty, Field, Loading, Sheet, Toggle } from "@/components/ui";
import { plural, rupees } from "@/lib/format";
import { uploadImage } from "@/lib/images";
import type { Category, MenuRow as Row } from "@/lib/menu-excel";
import { rpc, run, supabase } from "@/lib/supabase";
import type { Diet } from "@/lib/types";

type Draft = Omit<Row, "id" | "price"> & { id?: string; price: string };
const FOOD = ["🍛", "🍲", "🍚", "🍗", "🧀", "🥗", "🍜", "🍕", "🍔", "🌮", "🥪", "🍟", "🫓", "🥞", "🥚", "🐟", "🦐", "🌽", "🍮", "🍨", "🍰", "🥭", "☕", "🥤", "🍹", "💧"];

export default function MenuPage() {
  const { restaurant, isOwner } = useLive();
  const act = useAction();
  const [data, setData] = useState<{ cats: Category[]; items: Row[] } | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [importing, setImporting] = useState(false);
  const [cat, setCat] = useState<Partial<Category> | null>(null);

  const load = useCallback(async () => {
    try {
      const [cats, items] = await Promise.all([
        run(supabase.from("menu_categories").select("*").eq("restaurant_id", restaurant.id).order("sort").order("name")),
        run(supabase.from("menu_items").select("*").eq("restaurant_id", restaurant.id).order("sort").order("name")),
      ]);
      setData({ cats: cats as Category[], items: items as Row[] }); setError("");
    } catch (e) { setError((e as Error).message); }
  }, [restaurant.id]);
  useEffect(() => { void load(); }, [load]);

  if (!data) return error ? <Empty emoji="📡" title="Could not load the menu"><p>{error}</p><Button className="mt-4" onClick={load}>Try again</Button></Empty> : <Loading />;

  const toggle = (item: Row, available: boolean) => {
    setData((d) => d && { ...d, items: d.items.map((i) => (i.id === item.id ? { ...i, available } : i)) });
    void act(() => rpc("set_available", { p_item: item.id, p_available: available }), `${item.name} is ${available ? "back on the menu" : "sold out"}`).then((ok) => { if (!ok) void load(); });
  };
  const newItem = (category_id: string): Draft => ({ category_id, name: "", description: "", price: "", diet: "veg", spice: 0, emoji: "🍛", image_url: "", available: true, popular: false, sort: data.items.filter((i) => i.category_id === category_id).length + 1 });
  const saveItem = (d: Draft) => act(async () => {
    const price = Math.round(Number(d.price) * 100);
    if (!d.name.trim()) throw new Error("Give the dish a name");
    if (!d.price.trim() || !Number.isFinite(price) || price < 0) throw new Error("Enter a price in rupees");
    const { id, ...rest } = d;
    const row = { ...rest, name: d.name.trim(), description: d.description.trim(), price, restaurant_id: restaurant.id };
    await run(id ? supabase.from("menu_items").update(row).eq("id", id) : supabase.from("menu_items").insert(row));
    setDraft(null); await load();
  }, "Saved");
  const saveCat = (c: Partial<Category>) => act(async () => {
    if (!c.name?.trim()) throw new Error("Give the section a name");
    const row = { name: c.name.trim(), emoji: c.emoji || "🍽️", restaurant_id: restaurant.id, sort: c.sort ?? data.cats.length + 1 };
    await run(c.id ? supabase.from("menu_categories").update(row).eq("id", c.id) : supabase.from("menu_categories").insert(row));
    setCat(null); await load();
  }, "Saved");

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold">Menu</h1>
        <p className="text-soft">{plural(data.items.length, "dish", "dishes")}, {data.items.filter((i) => !i.available).length} sold out</p>
        {isOwner && <div className="ml-auto flex gap-2"><Button small tone="plain" onClick={() => setImporting(true)}><FileSpreadsheet className="size-4" />Excel</Button><Button small onClick={() => setCat({ emoji: "🍽️" })}><Plus className="size-4" />Section</Button></div>}
      </div>
      {!data.cats.length && <Empty emoji="📝" title="Your menu is empty"><p>{isOwner ? "Add a section like Starters, then fill it with dishes. Or bring them all in from Excel." : "The owner has not added dishes yet."}</p></Empty>}
      {data.cats.map((c) => (
        <section key={c.id} className="mt-6 rounded-3xl bg-white p-4 sm:p-5">
          <div className="flex items-center gap-2"><h2 className="text-2xl font-bold"><span aria-hidden>{c.emoji}</span> {c.name}</h2>
            {isOwner && <><button type="button" aria-label={`Edit ${c.name}`} onClick={() => setCat(c)} className="grid size-11 place-items-center rounded-full hover:bg-ground"><Pencil className="size-4" /></button><Button small tone="plain" className="ml-auto" onClick={() => setDraft(newItem(c.id))}><Plus className="size-4" />Dish</Button></>}</div>
          <ul className="mt-2 grid gap-x-8 md:grid-cols-2">
            {data.items.filter((i) => i.category_id === c.id).map((i) => (
              <li key={i.id} className="flex items-center gap-3 border-t border-line py-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {i.image_url ? <img src={i.image_url} alt="" loading="lazy" className="size-12 shrink-0 rounded-xl object-cover" /> : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-ground text-2xl" aria-hidden>{i.emoji}</span>}
                <div className={`min-w-0 flex-1 ${i.available ? "" : "opacity-60"}`}><p className="flex items-center gap-2 font-semibold leading-tight"><DietMark diet={i.diet} />{i.name}</p><p className="tabular-nums text-soft">{rupees(i.price)}{!i.available && " · Sold out"}</p></div>
                {isOwner && <button type="button" aria-label={`Edit ${i.name}`} onClick={() => setDraft({ ...i, price: String(i.price / 100) })} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-ground"><Pencil className="size-4" /></button>}
                <Toggle on={i.available} onChange={(v) => toggle(i, v)} label={`${i.name} available`} showLabel={false} />
              </li>
            ))}
          </ul>
        </section>
      ))}

      {isOwner && <MenuImport open={importing} onClose={() => setImporting(false)} rid={restaurant.id} cats={data.cats} items={data.items} onDone={load} />}

      <Sheet open={Boolean(cat)} onClose={() => setCat(null)} title={cat?.id ? "Edit section" : "New section"}>
        {cat && (
          <form className="space-y-4 pb-1" onSubmit={(e) => { e.preventDefault(); void saveCat(cat); }}>
            <Field label="Name"><input className="field" maxLength={40} value={cat.name ?? ""} onChange={(e) => setCat({ ...cat, name: e.target.value })} /></Field>
            <EmojiPick value={cat.emoji ?? ""} onChange={(emoji) => setCat({ ...cat, emoji })} />
            <Field label="Position on the menu" hint="1 comes first"><input className="field" type="number" min={1} max={99} value={cat.sort ?? data.cats.length + 1} onChange={(e) => setCat({ ...cat, sort: Number(e.target.value) })} /></Field>
            <div className="flex gap-3"><Button tone="leaf" type="submit" className="flex-1">Save section</Button>
              {cat.id && <ConfirmButton confirm="Delete with its dishes?" onConfirm={() => act(async () => { await run(supabase.from("menu_categories").delete().eq("id", cat.id!)); setCat(null); await load(); }, "Section deleted")}><Trash2 className="size-5" aria-label="Delete section" /></ConfirmButton>}</div>
          </form>
        )}
      </Sheet>
      <Sheet open={Boolean(draft)} onClose={() => setDraft(null)} title={draft?.id ? "Edit dish" : "New dish"}>
        {draft && <DishForm draft={draft} set={setDraft} cats={data.cats} rid={restaurant.id} onSave={() => saveItem(draft)}
          onDelete={draft.id ? () => act(async () => { await run(supabase.from("menu_items").delete().eq("id", draft.id!)); setDraft(null); await load(); }, "Dish deleted") : undefined} />}
      </Sheet>
    </main>
  );
}

function EmojiPick({ value, onChange }: { value: string; onChange: (e: string) => void }) {
  return (
    <div role="group" aria-label="Emoji"><p className="mb-1 font-semibold">Emoji</p>
      <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 py-1">{FOOD.map((e) => <button key={e} type="button" aria-label={`Use ${e}`} aria-pressed={value === e} onClick={() => onChange(e)} className={`grid size-11 shrink-0 place-items-center rounded-full text-2xl ${value === e ? "bg-brand" : "bg-ground"}`}>{e}</button>)}</div></div>
  );
}

function DishForm({ draft: d, set, cats, rid, onSave, onDelete }: { draft: Draft; set: React.Dispatch<React.SetStateAction<Draft | null>>; cats: Category[]; rid: string; onSave: () => unknown; onDelete?: () => unknown }) {
  const act = useAction();
  const [uploading, setUploading] = useState(false);
  const patch = (p: Partial<Draft>) => set((now) => now && { ...now, ...p });
  async function photo(file?: File) {
    if (!file) return;
    setUploading(true);
    await act(async () => { const image_url = await uploadImage(rid, file, "dish"); patch({ image_url }); });
    setUploading(false);
  }
  return (
    <form className="space-y-4 pb-1" onSubmit={(e) => { e.preventDefault(); void onSave(); }}>
      <div className="flex items-center gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {d.image_url ? <img src={d.image_url} alt="" className="size-24 rounded-2xl object-cover" /> : <span className="grid size-24 place-items-center rounded-2xl bg-ground text-5xl" aria-hidden>{d.emoji}</span>}
        <div><label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold underline underline-offset-4 focus-within:outline-3 focus-within:outline-ink"><ImagePlus className="size-5" />{uploading ? "Uploading…" : d.image_url ? "Change photo" : "Add a photo"}<input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => { void photo(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {d.image_url && <button type="button" className="min-h-11 text-soft underline underline-offset-4" onClick={() => patch({ image_url: "" })}>Use the emoji instead</button>}</div>
      </div>
      <Field label="Name"><input className="field" maxLength={60} value={d.name} onChange={(e) => patch({ name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Price (₹)"><input className="field" inputMode="decimal" value={d.price} onChange={(e) => patch({ price: e.target.value })} /></Field>
        <Field label="Section"><select className="field" value={d.category_id} onChange={(e) => patch({ category_id: e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Type"><select className="field" value={d.diet} onChange={(e) => patch({ diet: e.target.value as Diet })}><option value="veg">Veg</option><option value="egg">Egg</option><option value="nonveg">Non-veg</option></select></Field>
        <Field label="Spice"><select className="field" value={d.spice} onChange={(e) => patch({ spice: Number(e.target.value) })}><option value={0}>Not spicy</option><option value={1}>Mild</option><option value={2}>Medium</option><option value={3}>Hot</option></select></Field>
      </div>
      <Field label="Description"><input className="field" maxLength={200} value={d.description} onChange={(e) => patch({ description: e.target.value })} /></Field>
      <EmojiPick value={d.emoji} onChange={(emoji) => patch({ emoji })} />
      <Toggle on={d.popular} onChange={(popular) => patch({ popular })} label="Show in Everyone's favourites" />
      <div className="flex gap-3"><Button type="submit" tone="leaf" className="flex-1" disabled={uploading}>Save dish</Button>{onDelete && <ConfirmButton confirm="Delete it?" onConfirm={onDelete}><Trash2 className="size-5" aria-label="Delete dish" /></ConfirmButton>}</div>
    </form>
  );
}
