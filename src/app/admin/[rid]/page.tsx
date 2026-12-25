"use client";
import { Check, Pencil, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FloorTable, sizeOf } from "@/components/admin/floor-table";
import { MOODS, moodOf, useLive, type Mood } from "@/components/admin/live";
import { TablePanel } from "@/components/admin/table-panel";
import { useAction } from "@/components/providers";
import { Button, ConfirmButton, Empty, Field, Loading, Sheet, Stepper } from "@/components/ui";
import { useNow } from "@/lib/hooks";
import { run, supabase } from "@/lib/supabase";
import type { DiningTable, Shape } from "@/lib/types";

const W = 1000, H = 640, PAD = 34;
/** Phones show the same floor turned a quarter clockwise, so it fits the width without scrolling. */
const toView = (p: { x: number; y: number }, turned: boolean) => (turned ? { x: H - p.y, y: p.x } : { x: p.x, y: p.y });
const toFloor = (p: { x: number; y: number }, turned: boolean) => (turned ? { x: p.y, y: H - p.x } : { x: p.x, y: p.y });
const clamp = (n: number, a: number, b: number) => Math.min(Math.max(n, a), b);

export default function FloorPage() {
  const { live, refresh, restaurant, isOwner } = useLive();
  const act = useAction();
  const now = useNow();
  const [zone, setZone] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number } | null>(null);
  const grab = useRef<{ dx: number; dy: number; moved: boolean } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const [turned, setTurned] = useState(false);
  const [wide, setWide] = useState(true);
  const ready = Boolean(live);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const upright = el.clientWidth < 620;
      setTurned(upright); setScale(Math.min(el.clientWidth / (upright ? H : W), 1.35)); setWide(window.innerWidth >= 1280);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready]);

  const sessions = useMemo(() => new Map(live?.sessions.map((s) => [s.table_id, s])), [live]);
  if (!live) return <Loading label="Laying the tables" />;
  const zones = [...new Set(live.tables.map((t) => t.zone))].sort();
  const current = zones.includes(zone) ? zone : zones[0] ?? "Main";
  const tables = live.tables.filter((t) => t.zone === current);
  const table = live.tables.find((t) => t.id === picked);
  const urgent = live.tables.map((t) => ({ t, mood: moodOf(sessions.get(t.id)) })).filter(({ mood }) => ["new", "pay", "call", "ready"].includes(mood));

  const save = (id: string, change: Partial<DiningTable> & { archived?: boolean }) => act(async () => { await run(supabase.from("dining_tables").update(change).eq("id", id)); await refresh(); });
  const add = (shape: Shape) => act(async () => {
    const labels = new Set(live.tables.map((t) => t.label));
    let n = 1; while (labels.has(String(n))) n++;
    // the spot furthest from every other table
    let x = 500, y = 320, best = -1;
    for (let cx = 120; cx <= 880; cx += 40) for (let cy = 100; cy <= 540; cy += 40) {
      const room = Math.min(...tables.map((t) => Math.hypot(t.x - cx, t.y - cy)), 2000);
      if (room > best) { best = room; x = cx; y = cy; }
    }
    const row = await run(supabase.from("dining_tables").insert({ restaurant_id: restaurant.id, label: String(n), shape, seats: { round: 2, square: 4, long: 6 }[shape], x, y, zone: current }).select("id").single());
    await run(supabase.from("qr_codes").insert({ restaurant_id: restaurant.id, table_id: row!.id }));
    await refresh(); setPicked(row!.id);
  }, "Table added, with its own QR code");

  const at = (e: React.PointerEvent) => { const r = box.current!.firstElementChild!.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
  const vw = turned ? H : W, vh = turned ? W : H;
  const panel = table && (editing
    ? <TableEditor key={table.id} table={table} zones={zones} busy={sessions.has(table.id)} save={(c) => save(table.id, c)} onRemoved={() => setPicked(null)} />
    : <TablePanel table={table} session={sessions.get(table.id)} now={now} />);

  return (
    <div className="xl:flex xl:h-dvh">
      <main className="min-w-0 flex-1 p-4 sm:p-6 xl:overflow-y-auto">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-extrabold">Floor</h1>
          <p className="text-soft">{sessions.size} of {live.tables.length} tables busy</p>
          {isOwner && <Button small className="ml-auto" tone={editing ? "leaf" : "plain"} onClick={() => { setEditing(!editing); setPicked(null); }}>{editing ? <><Check className="size-4" />Done</> : <><Pencil className="size-4" />Arrange tables</>}</Button>}
        </div>

        {!editing && urgent.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Tables that need you">
            {urgent.map(({ t, mood }) => <button key={t.id} type="button" onClick={() => { setZone(t.zone); setPicked(t.id); }} className="min-h-11 shrink-0 rounded-full px-4 font-semibold" style={{ background: MOODS[mood].color, color: MOODS[mood].text }}><b className="font-display text-lg">{t.label}</b> {MOODS[mood].label}</button>)}
          </div>
        )}
        {editing && (
          <div className="mt-4 flex flex-wrap items-center gap-2"><span className="mr-1 font-semibold">Drag to move, tap to edit. Add:</span>
            {([["round", "Round"], ["square", "Square"], ["long", "Long"]] as const).map(([s, l]) => <Button key={s} small onClick={() => add(s)}><Plus className="size-4" />{l}</Button>)}</div>
        )}
        {zones.length > 1 && (
          <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Areas">
            {zones.map((z) => <button key={z} type="button" aria-pressed={z === current} onClick={() => { setZone(z); setPicked(null); }} className={`min-h-11 shrink-0 rounded-full px-4 font-semibold ${z === current ? "bg-ink text-white" : "bg-white"}`}>{z}</button>)}
          </div>
        )}

        {!live.tables.length && !editing ? <Empty emoji="🪑" title="No tables yet"><p>{isOwner ? "Choose Arrange tables to add your first one." : "The owner has not added tables yet."}</p></Empty> : (
          <div ref={box} className="mt-4 overflow-hidden rounded-[28px]">
            <div className={`floor relative overflow-hidden rounded-[28px] ${editing ? "outline-dashed outline-4 -outline-offset-8 outline-ink/30" : ""}`} style={{ width: vw * scale, height: vh * scale, visibility: scale ? "visible" : "hidden" }}>
              <div className="absolute left-0 top-0 origin-top-left" style={{ transform: `scale(${scale})`, width: vw, height: vh }}>
                {tables.map((t) => {
                  const flat = sizeOf(t), size = turned ? { w: flat.h, h: flat.w } : flat, mood = moodOf(sessions.get(t.id));
                  const inside = (p: { x: number; y: number }) => ({ x: clamp(p.x, size.w / 2 + PAD, vw - size.w / 2 - PAD), y: clamp(p.y, size.h / 2 + PAD, vh - size.h / 2 - PAD) });
                  const home = toView(t, turned), pos = inside(drag?.id === t.id ? drag : home);
                  return (
                    <button key={t.id} type="button" aria-label={`Table ${t.label}, ${MOODS[mood].label}`} aria-pressed={picked === t.id}
                      className={`absolute rounded-3xl ${editing ? "cursor-grab active:cursor-grabbing" : "transition-transform hover:scale-105"} ${drag?.id === t.id ? "z-10" : ""}`}
                      style={{ left: pos.x - size.w / 2, top: pos.y - size.h / 2, touchAction: editing ? "none" : undefined }}
                      onClick={() => { if (!grab.current?.moved) setPicked(t.id); grab.current = null; }}
                      onPointerDown={(e) => { if (!editing) return; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); grab.current = { dx: home.x - p.x, dy: home.y - p.y, moved: false }; }}
                      onPointerMove={(e) => {
                        if (!editing || !grab.current || !e.buttons) return;
                        const p = at(e), x = p.x + grab.current.dx, y = p.y + grab.current.dy;
                        if (!grab.current.moved && Math.hypot(x - home.x, y - home.y) < 6) return;
                        grab.current.moved = true;
                        const to = inside({ x, y });
                        setDrag({ id: t.id, x: Math.round(to.x / 10) * 10, y: Math.round(to.y / 10) * 10 });
                      }}
                      onPointerCancel={() => { setDrag(null); grab.current = null; }}
                      onPointerUp={async () => { if (drag?.id !== t.id) return; await save(t.id, toFloor(drag, turned)); setDrag(null); }}
                      onKeyDown={(e) => {
                        const d = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
                        if (editing && d) { e.preventDefault(); void save(t.id, toFloor(inside({ x: home.x + d[0], y: home.y + d[1] }), turned)); }
                      }}>
                      <FloorTable table={t} session={sessions.get(t.id)} now={now} selected={picked === t.id} turned={turned} />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
        {!editing && <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2" aria-label="Colour key">{(Object.keys(MOODS) as Mood[]).map((m) => <li key={m} className="flex items-center gap-2 text-sm"><span className="size-4 rounded-md ring-1 ring-ink/15" style={{ background: MOODS[m].color }} />{MOODS[m].label}</li>)}</ul>}
      </main>

      {wide ? (table && (
        <aside className="w-[400px] shrink-0 overflow-y-auto bg-white p-5" aria-label={`Table ${table.label}`}>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-3xl font-extrabold">Table {table.label}</h2><button type="button" aria-label="Close" onClick={() => setPicked(null)} className="grid size-11 place-items-center rounded-full hover:bg-ground"><X /></button></div>
          {panel}
        </aside>
      )) : <Sheet open={Boolean(table)} onClose={() => setPicked(null)} title={table ? `Table ${table.label}` : ""}>{panel}</Sheet>}
    </div>
  );
}

function TableEditor({ table, zones, busy, save, onRemoved }: { table: DiningTable; zones: string[]; busy: boolean; save: (c: Partial<DiningTable> & { archived?: boolean }) => Promise<boolean>; onRemoved: () => void }) {
  const [label, setLabel] = useState(table.label);
  const [zone, setZone] = useState(table.zone);
  return (
    <div className="space-y-5 pb-2">
      <Field label="Name or number"><input className="field" maxLength={12} value={label} onChange={(e) => setLabel(e.target.value)} onBlur={() => label.trim() && label.trim() !== table.label ? save({ label: label.trim() }) : setLabel(table.label)} /></Field>
      <div className="flex items-center justify-between"><span className="font-semibold">Seats</span><Stepper label="seats" min={1} max={20} value={table.seats} onChange={(seats) => save({ seats })} /></div>
      <div><p className="mb-2 font-semibold">Shape</p><div className="grid grid-cols-3 gap-2">{(["round", "square", "long"] as const).map((s) => (
        <button key={s} type="button" aria-pressed={table.shape === s} onClick={() => save({ shape: s })} className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-2xl font-semibold capitalize ${table.shape === s ? "bg-brand text-on-brand" : "bg-ground"}`}><span className={`bg-current ${s === "round" ? "size-7 rounded-full" : s === "square" ? "size-7 rounded-lg" : "h-6 w-12 rounded-lg"}`} />{s}</button>))}</div></div>
      <Field label="Area" hint="Type a new name, like Terrace, to create an area"><input className="field" list="zones" maxLength={24} value={zone} onChange={(e) => setZone(e.target.value)} onBlur={() => zone.trim() && zone.trim() !== table.zone ? save({ zone: zone.trim() }) : setZone(table.zone)} /></Field>
      <datalist id="zones">{zones.map((z) => <option key={z} value={z} />)}</datalist>
      {busy ? <p className="text-soft">Clear this table before removing it.</p> : (
        <div><ConfirmButton confirm="Tap again to remove" onConfirm={async () => { if (await save({ archived: true })) onRemoved(); }}>Remove table</ConfirmButton><p className="mt-3 text-sm text-soft">Its QR sticker becomes a spare you can link to any other table.</p></div>)}
    </div>
  );
}
