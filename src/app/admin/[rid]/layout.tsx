"use client";
import { ChefHat, LayoutGrid, MoreHorizontal, QrCode, ReceiptText, Settings, UtensilsCrossed, Volume2, VolumeX } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { InstallButton } from "@/components/admin/app-install";
import { allItems, LiveProvider, useLive } from "@/components/admin/live";
import { Button, Empty, Loading, Mark, Sheet } from "@/components/ui";
import { useTheme } from "@/lib/theme";
import { rpc, supabase } from "@/lib/supabase";
import type { Restaurant } from "@/lib/types";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { rid } = useParams<{ rid: string }>();
  const router = useRouter();
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    const { data } = await supabase.auth.getSession();
    if (!data.session) { router.replace("/admin"); return; }
    try {
      const mine = (await rpc<Restaurant[]>("my_restaurants")).find((r) => r.id === rid);
      if (mine) setRestaurant(mine); else router.replace("/admin");
    } catch (e) { setError((e as Error).message); }
  }, [rid, router]);
  useEffect(() => {
    void load();
    const { data } = supabase.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") router.replace("/admin"); });
    return () => data.subscription.unsubscribe();
  }, [load, router]);
  if (error && !restaurant) return <Empty emoji="📡" title="Could not open the restaurant"><p>{error}</p><Button className="mt-5" onClick={load}>Try again</Button></Empty>;
  if (!restaurant) return <Loading label="Switching on the lights" />;
  return <LiveProvider restaurant={restaurant} reloadRestaurant={load}><Shell>{children}</Shell></LiveProvider>;
}

function Shell({ children }: { children: React.ReactNode }) {
  const { restaurant, live, isOwner, muted, setMuted, error, kitchenMode } = useLive();
  useTheme(restaurant.theme_color);
  const path = usePathname();
  const [more, setMore] = useState(false);
  const base = `/admin/${restaurant.id}`;
  const bare = kitchenMode && path === `${base}/kitchen`;
  const items = live?.sessions.flatMap(allItems) ?? [];
  const toCook = items.filter((i) => i.status === "placed" || i.status === "accepted" || i.status === "cooking").length;
  const urgent = live?.sessions.filter((s) => s.requests.length || s.payment?.status === "claimed" || allItems(s).some((i) => i.status === "placed" || i.status === "ready")).length ?? 0;
  const nav = [
    { href: base, label: "Floor", icon: LayoutGrid, badge: urgent },
    { href: `${base}/kitchen`, label: "Kitchen", icon: ChefHat, badge: toCook },
    { href: `${base}/menu`, label: "Menu", icon: UtensilsCrossed, badge: 0 },
    ...(isOwner ? [{ href: `${base}/qr`, label: "QR codes", icon: QrCode, badge: 0 }] : []),
    { href: `${base}/bills`, label: "Bills", icon: ReceiptText, badge: 0 },
    { href: `${base}/settings`, label: "Settings", icon: Settings, badge: 0 },
  ];
  const badge = (n: number) => n > 0 && <span className="min-w-5 rounded-full bg-chilli px-1.5 text-center text-xs font-bold leading-5 text-white">{n}</span>;
  return (
    <div className="app-shell min-h-dvh lg:flex">
      {!bare && <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col bg-ink p-4 text-white lg:flex">
        <Link href="/admin" className="flex items-center gap-3 rounded-2xl p-1"><Mark logo={restaurant.logo_url} emoji={restaurant.emoji} className="size-11 text-2xl" /><span className="font-display text-lg font-bold leading-tight [overflow-wrap:anywhere]">{restaurant.name}</span></Link>
        <nav aria-label="Main" className="mt-6 space-y-1">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} prefetch aria-current={path === n.href ? "page" : undefined} className={`relative flex min-h-12 items-center gap-3 rounded-2xl px-4 font-semibold ${path === n.href ? "bg-brand text-on-brand" : "hover:bg-white/10"}`}>
              <n.icon className="size-5" />{n.label}<Pending /><span className="ml-auto">{badge(n.badge)}</span></Link>
          ))}
        </nav>
        <div className="mt-auto space-y-1">
          <InstallButton className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-4 font-semibold hover:bg-white/10" />
          <button type="button" onClick={() => setMuted(!muted)} className="flex min-h-11 w-full items-center gap-3 rounded-2xl px-4 font-semibold hover:bg-white/10">{muted ? <VolumeX className="size-5" /> : <Volume2 className="size-5" />}{muted ? "Sound is off" : "Sound is on"}</button>
        </div>
      </aside>}
      <div className={`min-w-0 flex-1 ${bare ? "" : "pb-20 lg:pb-0"}`}>
        {error && <p role="alert" className="bg-chilli px-4 py-2 text-center font-semibold text-white">Not live right now. Reconnecting…</p>}
        {!restaurant.accepting_orders && <p className="bg-ink px-4 py-2 text-center font-semibold text-white">Ordering is switched off. Guests can only browse the menu.</p>}
        {children}
      </div>
      {!bare && <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {nav.slice(0, 3).map((n) => (
          <Link key={n.href} href={n.href} prefetch aria-current={path === n.href ? "page" : undefined} className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-semibold ${path === n.href ? "text-ink" : "text-soft"}`}>
            {path === n.href && <span className="absolute top-0 h-1 w-12 rounded-b-full bg-brand" />}<n.icon className="size-6" />{n.label}<Pending /><span className="absolute left-1/2 top-1.5 ml-2">{badge(n.badge)}</span></Link>
        ))}
        <button type="button" onClick={() => setMore(true)} className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-semibold ${nav.slice(3).some((n) => n.href === path) ? "text-ink" : "text-soft"}`}><MoreHorizontal className="size-6" />More</button>
      </nav>}
      <Sheet open={more} onClose={() => setMore(false)} title={restaurant.name}>
        {nav.slice(3).map((n) => <Link key={n.href} href={n.href} prefetch onClick={() => setMore(false)} className="flex min-h-14 items-center gap-4 border-t border-line text-lg font-semibold"><n.icon className="size-6" />{n.label}</Link>)}
        <button type="button" onClick={() => setMuted(!muted)} className="flex min-h-14 w-full items-center gap-4 border-t border-line text-lg font-semibold">{muted ? <VolumeX /> : <Volume2 />}{muted ? "Sound is off" : "Sound is on"}</button>
        <InstallButton className="flex min-h-14 w-full items-center gap-4 border-t border-line text-lg font-semibold" />
      </Sheet>
    </div>
  );
}

/** Lights up the tapped link straight away, before the page itself arrives. */
function Pending() {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={`pointer-events-none absolute inset-0 rounded-2xl bg-current transition-opacity ${pending ? "animate-pulse opacity-15" : "opacity-0"}`} />;
}
