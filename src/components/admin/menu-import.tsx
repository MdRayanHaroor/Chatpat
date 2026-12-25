"use client";
import { Download, FileSpreadsheet } from "lucide-react";
import { useState } from "react";
import { useAction, useToast } from "@/components/providers";
import { Button, Sheet } from "@/components/ui";
import { plural } from "@/lib/format";
import { uploadImage } from "@/lib/images";
import { menuWorkbook, readMenu, saveBlob, type Category, type ImportPlan, type ImportRow, type MenuRow } from "@/lib/menu-excel";
import { run, supabase } from "@/lib/supabase";

const same = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export function MenuImport({ open, onClose, rid, cats, items, onDone }: { open: boolean; onClose: () => void; rid: string; cats: Category[]; items: MenuRow[]; onDone: () => Promise<void> }) {
  const act = useAction();
  const toast = useToast();
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [fileName, setFileName] = useState("");
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState("");
  const close = () => { if (progress) return; setPlan(null); onClose(); };

  async function pick(file?: File) {
    if (!file) return;
    setReading(true); setPlan(null); setFileName(file.name);
    await act(async () => setPlan(await readMenu(file, cats, items)));
    setReading(false);
  }

  async function save() {
    if (!plan) return;
    const all = [...plan.add, ...plan.update];
    const ok = await act(async () => {
      // 1. pictures, a few at a time so phones on slow data cope
      const pictures = new Map<ImportRow, string>();
      const queue = all.filter((r) => r.picture), failed: string[] = [];
      let done = 0;
      await Promise.all(Array.from({ length: 4 }, async () => {
        for (let r = queue.shift(); r; r = queue.shift()) {
          setProgress(`Uploading picture ${++done}`);
          try { pictures.set(r, await uploadImage(rid, new File([r.picture!], "dish", { type: r.picture!.type }), "dish")); } catch { failed.push(r.name); }
        }
      }));
      // 2. sections that don't exist yet
      setProgress("Saving dishes");
      const ids = new Map(cats.map((c) => [same(c.name), c.id]));
      if (plan.newCategories.length) {
        const last = Math.max(0, ...cats.map((c) => c.sort));
        const rows = plan.newCategories.map((name, n) => ({ id: crypto.randomUUID(), restaurant_id: rid, name, emoji: "🍽️", sort: last + n + 1 }));
        await run(supabase.from("menu_categories").insert(rows));
        for (const r of rows) ids.set(same(r.name), r.id);
      }
      // 3. every dish in one statement, so it is all or nothing
      const next = new Map<string, number>();
      for (const i of items) next.set(i.category_id, Math.max(next.get(i.category_id) ?? 0, i.sort));
      await run(supabase.from("menu_items").upsert(all.map((r) => {
        const old = r.existing, category_id = ids.get(same(r.category))!;
        let sort = old?.sort ?? 0;
        if (!old || old.category_id !== category_id) { sort = (next.get(category_id) ?? 0) + 1; next.set(category_id, sort); }
        return {
          id: old?.id ?? crypto.randomUUID(), restaurant_id: rid, category_id, name: r.name, sort,
          price: r.price ?? old!.price, diet: r.diet ?? old?.diet ?? "veg", spice: r.spice ?? old?.spice ?? 0,
          description: r.description ?? old?.description ?? "", emoji: r.emoji ?? old?.emoji ?? "🍽️",
          available: r.available ?? old?.available ?? true, popular: r.popular ?? old?.popular ?? false,
          image_url: pictures.get(r) ?? r.imageUrl ?? old?.image_url ?? "",
        };
      })));
      await onDone();
      if (failed.length) toast(`Saved, but these pictures failed: ${failed.slice(0, 4).join(", ")}${failed.length > 4 ? ` and ${failed.length - 4} more` : ""}`, true);
    }, `${plural(plan.add.length, "dish", "dishes")} added, ${plan.update.length} updated`);
    setProgress("");
    if (ok) { setPlan(null); onClose(); } else await onDone();
  }

  const total = plan ? plan.add.length + plan.update.length : 0;
  const pictures = plan ? [...plan.add, ...plan.update].filter((r) => r.picture || r.imageUrl).length : 0;
  return (
    <Sheet open={open} onClose={close} title="Import from Excel">
      <div className="space-y-5 pb-2">
        {!plan && (
          <section><h3 className="text-xl font-bold">1. Get the file</h3><p className="mt-1 text-soft">Fill in one dish per row. Category, Dish name and Price are required. Pictures are optional.</p>
            <div className="mt-3 flex flex-wrap gap-2"><Button small onClick={() => act(async () => saveBlob(await menuWorkbook(), "Menu template.xlsx"))}><Download className="size-4" />Empty template</Button>
              {items.length > 0 && <Button small tone="plain" onClick={() => act(async () => saveBlob(await menuWorkbook(cats, items), "My menu.xlsx"))}><Download className="size-4" />My current menu</Button>}</div></section>
        )}
        <section>{!plan && <h3 className="mb-3 text-xl font-bold">2. Upload it</h3>}
          <label className={`flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-3xl border-2 border-dashed border-soft/50 p-4 text-center font-semibold hover:bg-ground focus-within:outline-3 focus-within:outline-ink ${progress ? "pointer-events-none opacity-50" : ""}`}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void pick(e.dataTransfer.files[0]); }}>
            <FileSpreadsheet className="size-7" />{reading ? "Reading your file…" : plan ? <span>{fileName}<span className="block font-normal text-soft">Choose a different file</span></span> : "Choose an Excel file, or drop it here"}
            <input type="file" accept=".xlsx" className="sr-only" disabled={reading || Boolean(progress)} onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} /></label>
          {!plan && <p className="mt-3 text-sm text-soft">Dishes are matched by name: existing ones are updated, new ones are added. Nothing is saved until you check it.</p>}</section>

        {plan && (
          <>
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[["New", plan.add.length], ["Updated", plan.update.length], ["With picture", pictures]].map(([k, v]) => <div key={k} className="flex flex-col-reverse rounded-2xl bg-ground py-3"><dt className="text-sm text-soft">{k}</dt><dd className="font-display text-3xl font-extrabold leading-none">{v}</dd></div>)}
            </dl>
            {plan.newCategories.length > 0 && <p>New sections: <b>{plan.newCategories.join(", ")}</b></p>}
            {plan.problems.length > 0 && (
              <div role="alert" className="rounded-2xl bg-chilli/10 p-4"><p className="font-semibold text-chilli-deep">{plural(plan.problems.length, "row")} will be skipped</p>
                <ul className="mt-1 max-h-40 list-disc overflow-y-auto pl-5">{plan.problems.map((p) => <li key={p}>{p}</li>)}</ul></div>
            )}
            {plan.notes.map((n) => <p key={n} className="rounded-2xl bg-marigold/30 p-4">{n}</p>)}
            {total > 0 && (
              <ul className="max-h-56 divide-y divide-line overflow-y-auto">
                {[...plan.add, ...plan.update].map((r) => <li key={r.line} className="flex items-center gap-3 py-2"><span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${r.existing ? "bg-line" : "bg-leaf text-white"}`}>{r.existing ? "Update" : "New"}</span><span className="min-w-0 flex-1 truncate">{r.name}</span><span className="text-sm text-soft">{r.category}</span></li>)}
              </ul>
            )}
            <Button tone="leaf" className="w-full" disabled={!total} onClick={save}>{progress || `Import ${plural(total, "dish", "dishes")}`}</Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
