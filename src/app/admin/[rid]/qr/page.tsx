"use client";
import { Download, Plus, Printer } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLive } from "@/components/admin/live";
import { useAction, useToast } from "@/components/providers";
import { Button, ConfirmButton, Empty, Field, Loading, Sheet, Stepper, Toggle } from "@/components/ui";
import { ago, plural } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { baseUrl, drawSticker, isTemporaryAddress, qrUrl } from "@/lib/sticker";
import { rpc, run, supabase } from "@/lib/supabase";
import type { QrCode } from "@/lib/types";

export default function QrPage() {
  const { restaurant, live, isOwner } = useLive();
  const act = useAction();
  const toast = useToast();
  const now = useNow(60000);
  const [codes, setCodes] = useState<QrCode[] | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState("");
  const [spares, setSpares] = useState(4);
  const [marked, setMarked] = useState<string[]>([]);
  const [withTable, setWithTable] = useState(false);
  const [sheet, setSheet] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);

  const [config, setConfig] = useState({ site_url: "", is_super: false });
  const load = useCallback(async () => {
    try {
      const [rows, c] = await Promise.all([run(supabase.from("qr_codes").select("*").eq("restaurant_id", restaurant.id).order("created_at")), rpc<{ site_url: string; is_super: boolean }>("app_config")]);
      setConfig(c); setCodes(rows as QrCode[]); setError("");
    }
    catch (e) { setError((e as Error).message); }
  }, [restaurant.id]);
  useEffect(() => { void load(); }, [load]);

  const tables = useMemo(() => [...(live?.tables ?? [])].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true })), [live]);
  if (!isOwner) return <Empty emoji="🔒" title="Only the owner manages QR codes" />;
  if (!codes || !live) return error ? <Empty emoji="📡" title="Could not load your QR codes"><p>{error}</p><Button className="mt-4" onClick={load}>Try again</Button></Empty> : <Loading />;

  const site = baseUrl(config.site_url), temporary = isTemporaryAddress(site);
  const labelOf = (c: QrCode) => tables.find((t) => t.id === c.table_id)?.label;
  const sorted = [...codes].sort((a, b) => {
    const x = labelOf(a), y = labelOf(b);
    return x && y ? x.localeCompare(y, undefined, { numeric: true }) : x ? -1 : y ? 1 : 0; // spares last
  });
  const open = codes.find((c) => c.id === openId);
  const change = (id: string, patch: Partial<QrCode>, done?: string) => act(async () => { await run(supabase.from("qr_codes").update(patch).eq("id", id)); await load(); }, done);
  const create = (rows: { table_id: string | null }[]) => act(async () => { await run(supabase.from("qr_codes").insert(rows.map((r) => ({ ...r, restaurant_id: restaurant.id })))); setAdding(false); await load(); }, rows.length > 1 ? `${rows.length} spare codes ready` : "QR code ready");
  const stamp = (ids: string[]) => run(supabase.from("qr_codes").update({ printed_at: new Date().toISOString() }).in("id", ids));

  const print = (list: QrCode[]) => act(async () => {
    const images = await Promise.all(list.map((c) => drawSticker(qrUrl(config.site_url, c.code), c.code, restaurant, withTable ? labelOf(c) : undefined)));
    setSheet(images);
    await new Promise((r) => setTimeout(r, 300)); // let the images land on the page first
    window.print();
    setAsking(true);
  });
  const download = (c: QrCode) => act(async () => {
    const a = document.createElement("a");
    a.href = await drawSticker(qrUrl(config.site_url, c.code), c.code, restaurant, withTable ? labelOf(c) : undefined);
    a.download = `qr-${labelOf(c) ? `table-${labelOf(c)}-` : ""}${c.code}.png`;
    a.click();
    await stamp([c.id]); await load();
  }, "Saved to your downloads");
  const printing = marked.length ? sorted.filter((c) => marked.includes(c.id)) : sorted.filter((c) => c.active);

  return (
    <>
      <main className="mx-auto max-w-6xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold">QR codes</h1>
          <div className="ml-auto flex gap-2"><Button small tone="plain" disabled={!printing.length} onClick={() => print(printing)}><Printer className="size-4" />Print {marked.length ? marked.length : "all"}</Button><Button small onClick={() => setAdding(true)}><Plus className="size-4" />New QR</Button></div>
        </div>
        <p className="mt-2 max-w-2xl text-soft">Print once, stick it down, forget about it. A sticker&apos;s code never changes, so you can link it to a different table or pause it here without reprinting.</p>
        {temporary && <p role="alert" className="mt-4 rounded-2xl bg-chilli p-4 font-semibold text-white">Don&apos;t print yet. These codes open {site}, which is a test address. {config.is_super ? <Link href="/super" className="underline underline-offset-4">Set your real address first</Link> : "Ask whoever runs Chatpat to set the real address first."}</p>}
        {!temporary && <p className="mt-3 text-soft">Stickers open <b className="text-ink">{site}</b>. Keep this address for as long as they are on your tables.</p>}
        <div className="mt-2"><Toggle on={withTable} onChange={setWithTable} label="Print the table number on the sticker" />{withTable && <p className="text-sm text-soft">If you later link the sticker to another table, the printed number will be wrong.</p>}</div>

        {!sorted.length && <Empty emoji="🔳" title="No QR codes yet"><Button className="mt-3" onClick={() => setAdding(true)}>Create one</Button></Empty>}
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
          {sorted.map((c) => {
            const label = labelOf(c);
            return (
              <li key={c.id} className="relative rounded-3xl bg-white p-3">
                <label className="absolute right-1 top-1 z-10 grid size-12 cursor-pointer place-items-center"><input type="checkbox" className="size-6 accent-ink" aria-label={`Select ${label ? `table ${label}` : c.code} for printing`} checked={marked.includes(c.id)} onChange={(e) => setMarked((m) => (e.target.checked ? [...m, c.id] : m.filter((x) => x !== c.id)))} /></label>
                <button type="button" onClick={() => setOpenId(c.id)} className="block w-full rounded-2xl text-left">
                  <Sticker url={qrUrl(config.site_url, c.code)} code={c.code} label={withTable ? label : undefined} dim={!c.active} />
                  <p className="mt-2 font-display text-xl font-bold leading-tight">{label ? `Table ${label}` : "Spare"}</p>
                  <p className="text-sm text-soft">{!c.active ? "Paused" : c.scan_count ? `${plural(c.scan_count, "scan")}, last ${ago(c.last_scanned_at!, now)}${ago(c.last_scanned_at!, now) === "just now" ? "" : " ago"}` : c.printed_at ? "Printed, not scanned yet" : "Not printed yet"}</p>
                </button>
              </li>
            );
          })}
        </ul>

        <Sheet open={adding} onClose={() => setAdding(false)} title="New QR code">
          <div className="space-y-6 pb-2">
            <section><h3 className="text-xl font-bold">For a table</h3><p className="mb-3 text-soft">Use this to replace a lost or damaged sticker. A table can have more than one.</p>
              <div className="flex gap-2"><select className="field" aria-label="Table" value={target} onChange={(e) => setTarget(e.target.value)}><option value="">Choose a table</option>{tables.map((t) => <option key={t.id} value={t.id}>Table {t.label}, {t.zone}</option>)}</select><Button disabled={!target} onClick={() => create([{ table_id: target }])}>Create</Button></div></section>
            <section className="border-t border-line pt-5"><h3 className="text-xl font-bold">Spares for later</h3><p className="mb-3 text-soft">Print extras now and link them when you add tables. No second trip to the printer.</p>
              <div className="flex items-center justify-between"><Stepper label="spares" min={1} max={20} value={spares} onChange={setSpares} /><Button onClick={() => create(Array.from({ length: spares }, () => ({ table_id: null })))}>Create {spares}</Button></div></section>
          </div>
        </Sheet>

        <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} title={open ? (labelOf(open) ? `Table ${labelOf(open)}` : "Spare sticker") : ""}>
          {open && (
            <div className="space-y-5 pb-2">
              <div className="flex gap-4"><div className="w-36 shrink-0"><Sticker url={qrUrl(config.site_url, open.code)} code={open.code} label={withTable ? labelOf(open) : undefined} dim={!open.active} /></div>
                <div className="min-w-0"><p className="text-soft">Code on the sticker</p><p className="font-display text-2xl font-bold tracking-wide">{open.code}</p><a className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4" href={`/q/${open.code}?preview=1`} target="_blank" rel="noreferrer">Open as a guest</a><p className="text-sm text-soft">{plural(open.scan_count, "scan")}{open.printed_at ? `, printed ${new Date(open.printed_at).toLocaleDateString("en-IN")}` : ""}</p></div></div>
              <Field label="Linked to" hint="The sticker stays the same. Only where it leads changes."><select className="field" value={open.table_id ?? ""} onChange={(e) => change(open.id, { table_id: e.target.value || null }, e.target.value ? "Sticker linked" : "Sticker is now a spare")}><option value="">Nothing, keep as a spare</option>{tables.map((t) => <option key={t.id} value={t.id}>Table {t.label}, {t.zone}</option>)}</select></Field>
              <NoteField key={open.id} code={open} onSave={(note) => change(open.id, { note }, "Note saved")} />
              <Toggle on={open.active} onChange={(active) => change(open.id, { active }, active ? "Sticker is live" : "Sticker paused")} label={open.active ? "Taking orders" : "Paused"} />
              <div className="flex flex-wrap gap-3"><Button onClick={() => download(open)}><Download className="size-5" />Download PNG</Button>
                {!open.printed_at && !open.scan_count && <ConfirmButton confirm="Delete it?" onConfirm={() => act(async () => { await run(supabase.from("qr_codes").delete().eq("id", open.id)); setOpenId(null); await load(); }, "QR code deleted")}>Delete</ConfirmButton>}</div>
              {(open.printed_at || open.scan_count > 0) && <p className="text-sm text-soft">This one is already out in the world, so it can be paused but not deleted.</p>}
            </div>
          )}
        </Sheet>
        <Sheet open={asking} onClose={() => setAsking(false)} title="Did it print?">
          <p>Printed stickers are protected from being deleted by accident.</p>
          <div className="mt-5 flex gap-3 pb-2"><Button tone="leaf" className="flex-1" onClick={() => act(async () => { await stamp(printing.map((c) => c.id)); setAsking(false); setMarked([]); await load(); }, "Marked as printed")}>Yes, all good</Button><Button tone="plain" onClick={() => { setAsking(false); toast("Nothing was marked as printed"); }}>No</Button></div>
        </Sheet>
      </main>
      <PrintSheet images={sheet} />
    </>
  );
}

function PrintSheet({ images }: { images: string[] }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <div className="print-sheet" aria-hidden>{images.map((src, i) => <img key={i} src={src} alt="" />)}</div>;
}

function NoteField({ code, onSave }: { code: QrCode; onSave: (note: string) => unknown }) {
  const [note, setNote] = useState(code.note);
  return <Field label="Note"><input className="field" maxLength={60} placeholder="Under the glass, left side" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== code.note && onSave(note)} /></Field>;
}

function Sticker({ url, code, label, dim }: { url: string; code: string; label?: string; dim: boolean }) {
  const { restaurant } = useLive();
  const { name, emoji, logo_url, theme_color } = restaurant;
  const [src, setSrc] = useState("");
  useEffect(() => {
    let on = true;
    void drawSticker(url, code, { name, emoji, logo_url, theme_color }, label).then((s) => { if (on) setSrc(s); });
    return () => { on = false; };
  }, [url, code, label, name, emoji, logo_url, theme_color]);
  // eslint-disable-next-line @next/next/no-img-element
  return <div className="aspect-[3/4] w-full overflow-hidden rounded-2xl bg-ground">{src && <img src={src} alt={`QR sticker ${code}`} className={dim ? "opacity-35 grayscale" : ""} />}</div>;
}
