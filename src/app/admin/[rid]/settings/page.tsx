"use client";
import { Copy, ImagePlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useLive } from "@/components/admin/live";
import { useAction } from "@/components/providers";
import { Button, ConfirmButton, Field, Mark, Toggle } from "@/components/ui";
import { uploadImage } from "@/lib/images";
import { run, supabase } from "@/lib/supabase";
import { THEMES, useTheme } from "@/lib/theme";

type Member = { user_id: string; email: string; role: string };
type Invite = { id: string; email: string };

export default function SettingsPage() {
  const { isOwner } = useLive();
  return (
    <main className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <h1 className="text-3xl font-extrabold">Settings</h1>
      {isOwner ? <><Details /><Staff /></> : <p className="text-soft">Only the owner can change the restaurant&apos;s settings.</p>}
      <Button tone="plain" onClick={() => supabase.auth.signOut()}>Sign out</Button>
    </main>
  );
}

function Details() {
  const { restaurant: r, reloadRestaurant } = useLive();
  const act = useAction();
  const [f, setF] = useState({ name: r.name, tagline: r.tagline, emoji: r.emoji, theme_color: r.theme_color, logo_url: r.logo_url, tax_percent: String(r.tax_percent), upi_id: r.upi_id, upi_name: r.upi_name });
  const [uploading, setUploading] = useState(false);
  const patch = (p: Partial<typeof f>) => setF((now) => ({ ...now, ...p }));
  useTheme(f.theme_color); // preview before saving
  const save = (change: Record<string, unknown>, done: string) => act(async () => { await run(supabase.from("restaurants").update(change).eq("id", r.id)); await reloadRestaurant(); }, done);
  const saveAll = () => {
    const tax = Number(f.tax_percent);
    return act(async () => {
      if (!f.name.trim()) throw new Error("Your restaurant needs a name");
      if (!f.tax_percent.trim() || !(tax >= 0 && tax <= 40)) throw new Error("Tax should be between 0 and 40");
      await run(supabase.from("restaurants").update({ ...f, name: f.name.trim(), tagline: f.tagline.trim(), upi_id: f.upi_id.trim(), upi_name: f.upi_name.trim(), tax_percent: tax }).eq("id", r.id));
      await reloadRestaurant();
    }, "Settings saved");
  };
  async function logo(file?: File) {
    if (!file) return;
    setUploading(true);
    await act(async () => { const logo_url = await uploadImage(r.id, file, "logo", 512); patch({ logo_url }); });
    setUploading(false);
  }
  return (
    <>
      <section className="rounded-3xl bg-white p-5"><Toggle on={r.accepting_orders} onChange={(v) => save({ accepting_orders: v }, v ? "Ordering is on" : "Ordering is off")} label="Taking orders" /><p className="text-soft">Switch this off when the kitchen closes. Guests can still see the menu.</p></section>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void saveAll(); }}>
        <section className="space-y-5 rounded-3xl bg-white p-5">
          <h2 className="text-2xl font-bold">Look</h2>
          <div className="flex items-center gap-4 rounded-3xl bg-brand p-4 text-on-brand"><Mark logo={f.logo_url} emoji={f.emoji} className="size-16 text-4xl" /><div className="min-w-0"><p className="font-display text-2xl font-bold [overflow-wrap:anywhere]">{f.name || "Your restaurant"}</p><p>{f.tagline || "This is what guests see"}</p></div></div>
          <div className="flex flex-wrap items-center gap-x-5">
            <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold underline underline-offset-4 focus-within:outline-3 focus-within:outline-ink"><ImagePlus className="size-5" />{uploading ? "Uploading…" : f.logo_url ? "Change logo" : "Upload a logo"}<input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => { void logo(e.target.files?.[0]); e.target.value = ""; }} /></label>
            {f.logo_url && <button type="button" className="min-h-11 text-soft underline underline-offset-4" onClick={() => patch({ logo_url: "" })}>Remove logo</button>}
          </div>
          <div role="group" aria-label="Theme colour"><p className="mb-2 font-semibold">Theme colour</p>
            <div className="flex flex-wrap items-center gap-2.5">
              {THEMES.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={f.theme_color === c} onClick={() => patch({ theme_color: c })} className={`size-11 rounded-full ${f.theme_color === c ? "ring-4 ring-ink ring-offset-2" : ""}`} style={{ background: c }} />)}
              <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="color" value={f.theme_color} onChange={(e) => patch({ theme_color: e.target.value.toLowerCase() })} className="h-11 w-14 cursor-pointer rounded-xl bg-transparent" />Your own</label>
            </div></div>
          <Field label="Name"><input className="field" maxLength={60} value={f.name} onChange={(e) => patch({ name: e.target.value })} /></Field>
          <Field label="Tagline"><input className="field" maxLength={90} placeholder="Home-style food since 1998" value={f.tagline} onChange={(e) => patch({ tagline: e.target.value })} /></Field>
        </section>
        <section className="space-y-5 rounded-3xl bg-white p-5">
          <h2 className="text-2xl font-bold">Bill and payment</h2>
          <Field label="UPI ID" hint="Money goes straight to this account. Use your merchant UPI ID if you have one, because some apps block payment links to personal IDs."><input className="field" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="yourshop@okaxis" value={f.upi_id} onChange={(e) => patch({ upi_id: e.target.value })} /></Field>
          <Field label="Name on the UPI account"><input className="field" maxLength={60} value={f.upi_name} onChange={(e) => patch({ upi_name: e.target.value })} /></Field>
          <Field label="Tax added to the bill (%)" hint="Applies to tables that sit down after you save"><input className="field" inputMode="decimal" value={f.tax_percent} onChange={(e) => patch({ tax_percent: e.target.value })} /></Field>
        </section>
        <Button type="submit" tone="leaf" className="w-full" disabled={uploading}>Save settings</Button>
      </form>
    </>
  );
}

function Staff() {
  const { restaurant } = useLive();
  const act = useAction();
  const [members, setMembers] = useState<Member[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [email, setEmail] = useState("");
  const load = useCallback(async () => {
    const [m, i] = await Promise.all([
      run(supabase.from("members").select("*").eq("restaurant_id", restaurant.id).order("created_at")),
      run(supabase.from("invites").select("*").eq("restaurant_id", restaurant.id).is("used_at", null).order("created_at")),
    ]);
    setMembers(m as Member[]); setInvites(i as Invite[]);
  }, [restaurant.id]);
  useEffect(() => { void act(load); }, [act, load]);
  const copy = (i: Invite) => act(async () => { await navigator.clipboard.writeText(`${window.location.origin}/admin?invite=${i.id}`).catch(() => { throw new Error("Could not copy the link"); }); }, "Link copied. Send it to them on WhatsApp");
  return (
    <section className="rounded-3xl bg-white p-5">
      <h2 className="text-2xl font-bold">Staff</h2>
      <p className="mt-1 text-soft">Staff can run the floor, the kitchen and sold-out switches. They can&apos;t change prices, QR codes or settings.</p>
      <ul className="mt-3 divide-y divide-line">
        {members.map((m) => <li key={m.user_id} className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1 truncate">{m.email}</span>{m.role === "owner" ? <span className="text-soft">Owner</span> : <ConfirmButton small confirm="Remove?" onConfirm={() => act(async () => { await run(supabase.from("members").delete().eq("restaurant_id", restaurant.id).eq("user_id", m.user_id)); await run(supabase.from("invites").delete().eq("restaurant_id", restaurant.id).eq("email", m.email)); await load(); }, "Removed")}>Remove</ConfirmButton>}</li>)}
        {invites.map((i) => <li key={i.id} className="flex min-h-14 items-center gap-3 py-2"><span className="min-w-0 flex-1 truncate">{i.email} <span className="text-soft">(not joined yet)</span></span><Button small onClick={() => copy(i)}><Copy className="size-4" />Copy link</Button><Button small tone="plain" onClick={() => act(async () => { await run(supabase.from("invites").delete().eq("id", i.id)); await load(); }, "Invite cancelled")}>Cancel</Button></li>)}
      </ul>
      <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void act(async () => { await run(supabase.from("invites").insert({ restaurant_id: restaurant.id, email: email.trim().toLowerCase() })); setEmail(""); await load(); }, "Added. Copy their link and send it to them"); }}>
        <input className="field" type="email" required aria-label="Staff email" placeholder="Their email" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit">Add</Button></form>
    </section>
  );
}
