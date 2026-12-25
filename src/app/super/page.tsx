"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAction } from "@/components/providers";
import { Button, Empty, Field, Loading, Mark } from "@/components/ui";
import { ago, plural } from "@/lib/format";
import { isTemporaryAddress } from "@/lib/sticker";
import { rpc, supabase } from "@/lib/supabase";

type Overview = {
  site_url: string; printed: number;
  restaurants: { id: string; name: string; emoji: string; logo_url: string; created_at: string; accepting: boolean; owner: string | null; tables: number; orders: number; last_order: string | null }[];
};

export default function SuperPage() {
  const router = useRouter();
  const act = useAction();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const [sure, setSure] = useState(false);
  const [ownsAny, setOwnsAny] = useState(false);

  const load = useCallback(async () => {
    setError("");
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) { router.replace("/admin"); return; }
    try { const [d, mine] = await Promise.all([rpc<Overview>("platform_overview"), rpc<unknown[]>("my_restaurants")]); setOwnsAny(mine.length > 0); setData(d); setUrl(d.site_url); } catch (e) { setError((e as Error).message); }
  }, [router]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <Empty emoji="🔒" title="Can't open this page"><p>{error}</p><Link href="/admin" className="mt-4 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Back to your restaurants</Link></Empty>;
  if (!data) return <Loading />;

  const clean = url.trim().toLowerCase().replace(/\/+$/, "");
  const changed = clean !== data.site_url;
  const risky = changed && data.printed > 0 && Boolean(data.site_url);
  const save = () => act(async () => {
    if (clean && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/.test(clean)) throw new Error("Use just the address, like https://chatpat.in");
    await rpc("set_site_url", { p_url: clean }); setSure(false); await load();
  }, "Address saved");

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-8">
      <div className="flex flex-wrap items-center gap-x-5"><h1 className="mr-auto text-3xl font-extrabold">Platform settings</h1>{ownsAny && <Link href="/admin" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Your restaurants</Link>}<button type="button" className="min-h-11 font-semibold text-soft underline underline-offset-4" onClick={() => supabase.auth.signOut().then(() => router.replace("/admin"))}>Sign out</button></div>
      <form className="space-y-4 rounded-3xl bg-white p-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h2 className="text-2xl font-bold">Address inside every QR code</h2>
        <Field label="Your website address" hint="Used by every restaurant's stickers. Set it once, before anyone prints."><input className="field" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="https://chatpat.in" value={url} onChange={(e) => { setUrl(e.target.value); setSure(false); }} /></Field>
        {!clean && <Button small tone="plain" onClick={() => setUrl(window.location.origin)}>Use this site&apos;s address</Button>}
        {clean && isTemporaryAddress(clean) && <p className="rounded-2xl bg-marigold/30 p-4">This looks like a test address. That&apos;s fine for trying things out, but don&apos;t print with it.</p>}
        {risky && (
          <label className="flex gap-3 rounded-2xl bg-chilli/10 p-4"><input type="checkbox" className="mt-1 size-5 shrink-0 accent-ink" checked={sure} onChange={(e) => setSure(e.target.checked)} />
            <span>{plural(data.printed, "sticker")} already printed will keep opening <b>{data.site_url}</b>. I&apos;ll keep that address working.</span></label>
        )}
        <Button type="submit" tone="leaf" disabled={!changed || (risky && !sure)}>Save address</Button>
      </form>
      <section className="rounded-3xl bg-white p-5">
        <h2 className="text-2xl font-bold">{plural(data.restaurants.length, "restaurant")}</h2>
        {!data.restaurants.length && <p className="mt-2 text-soft">None yet. Owners create their own at {data.site_url || window.location.origin}/admin.</p>}
        <ul className="mt-2 divide-y divide-line">
          {data.restaurants.map((r) => (
            <li key={r.id} className="flex items-center gap-4 py-3">
              <Mark logo={r.logo_url} emoji={r.emoji} className="size-11 text-2xl" />
              <div className="min-w-0 flex-1"><p className="font-display text-lg font-bold leading-tight">{r.name}</p><p className="truncate text-soft">{r.owner}</p>
                <p className="text-sm text-soft">{plural(r.tables, "table")}, {plural(r.orders, "order")} in 30 days{r.last_order ? `, last ${ago(r.last_order)}${ago(r.last_order) === "just now" ? "" : " ago"}` : ""}</p></div>
              {!r.accepting && <span className="rounded-full bg-line px-3 py-1 text-sm font-semibold">Ordering off</span>}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
