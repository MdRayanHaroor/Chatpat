"use client";
import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAction, useToast } from "@/components/providers";
import { Button, Empty, Field, Loading, Mark, Stepper, Toggle } from "@/components/ui";
import { store } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import type { Restaurant } from "@/lib/types";

const INVITE = "chatpat:invite";
/** Remember a staff invite link while its owner signs up. */
function pendingInvite() {
  const fresh = new URLSearchParams(window.location.search).get("invite");
  if (fresh && /^[0-9a-f-]{36}$/i.test(fresh)) { store.set(INVITE, fresh); window.history.replaceState(null, "", "/admin"); }
  return store.get(INVITE);
}

export default function AdminHome() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <Loading />;
  return session ? <Restaurants key={session.user.id} email={session.user.email ?? ""} /> : <SignIn />;
}

function Card({ children }: { children: React.ReactNode }) {
  return (
    <main className="floor grid min-h-dvh place-items-center p-4">
      <div className="w-full max-w-md rounded-[32px] bg-white p-6 sm:p-8">
        <Link href="/" className="font-display text-xl font-extrabold">Chatpat</Link>
        {children}
      </div>
    </main>
  );
}

function SignIn() {
  const [invited] = useState(() => Boolean(pendingInvite()));
  const [mode, setMode] = useState<"in" | "up" | "forgot">(invited ? "up" : "in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState("");
  const go = async () => {
    setError("");
    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/admin/reset` });
      return error ? setError(error.message) : setSent("If that email has an account, a reset link is on its way.");
    }
    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message === "Invalid login credentials" ? "That email and password don't match" : error.message);
      return;
    }
    const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/admin` } });
    if (error) setError(error.message);
    else if (!data.session) setSent("Check your email and tap the link to finish signing up.");
  };
  if (sent) return <Card><h1 className="mt-6 text-3xl font-bold">Check your inbox</h1><p className="mt-2">{sent}</p><Button className="mt-6" tone="plain" onClick={() => { setSent(""); setMode("in"); }}>Back to sign in</Button></Card>;
  return (
    <Card>
      <h1 className="mt-6 text-3xl font-bold">{{ in: "Welcome back", up: invited ? "Join the team" : "Open your restaurant", forgot: "Reset your password" }[mode]}</h1>
      {invited && <p className="mt-2 text-soft">You&apos;ve been invited to join a restaurant. Use the email address the owner added.</p>}
      <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <Field label="Email"><input className="field" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        {mode !== "forgot" && <Field label="Password" hint={mode === "up" ? "At least 8 characters" : undefined}><input className="field" type="password" required minLength={mode === "up" ? 8 : undefined} autoComplete={mode === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>}
        {error && <p role="alert" className="font-semibold text-chilli">{error}</p>}
        <Button type="submit" tone="chilli" className="w-full">{{ in: "Sign in", up: "Create account", forgot: "Send reset link" }[mode]}</Button>
      </form>
      <div className="mt-4 flex flex-wrap justify-between gap-x-4 font-semibold">
        <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => { setMode(mode === "in" ? "up" : "in"); setError(""); }}>{mode === "in" ? "Create an account" : "I have an account"}</button>
        {mode === "in" && <button type="button" className="min-h-11 text-soft underline underline-offset-4" onClick={() => { setMode("forgot"); setError(""); }}>Forgot password</button>}
      </div>
    </Card>
  );
}

/** A stand-in until the owner uploads a logo. */
const FACES = ["🍛", "🍕", "🍔", "🍜", "☕", "🥘", "🌮", "🍰", "🫖", "🥗"];

function Restaurants({ email }: { email: string }) {
  const router = useRouter();
  const act = useAction();
  const toast = useToast();
  const [list, setList] = useState<Restaurant[] | null>(null);
  const [error, setError] = useState("");
  const [isSuper, setIsSuper] = useState(false);
  const joining = useRef(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [tables, setTables] = useState(9);
  const [sample, setSample] = useState(true);

  const load = useCallback(async () => {
    setError("");
    const invite = pendingInvite();
    if (invite && !joining.current) {
      joining.current = true;
      try { const rid = await rpc<string>("accept_invite", { p_invite: invite }); store.remove(INVITE); router.replace(`/admin/${rid}`); return; }
      catch (e) { store.remove(INVITE); toast((e as Error).message, true); }
    }
    try {
      const [mine, config] = await Promise.all([rpc<Restaurant[]>("my_restaurants"), rpc<{ is_super: boolean }>("app_config")]);
      setIsSuper(config.is_super);
      if (!mine.length && config.is_super) { router.replace("/super"); return; } // runs the platform, not a restaurant
      setList(mine);
    } catch (e) { setError((e as Error).message); }
  }, [router, toast]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <Empty emoji="📡" title="Could not load your restaurants"><p>{error}</p><Button className="mt-5" onClick={load}>Try again</Button></Empty>;
  if (!list) return <Loading />;
  if (list.length && !creating) return (
    <Card>
      <h1 className="mt-6 text-3xl font-bold">Your restaurants</h1>
      <ul className="mt-5 space-y-3">
        {list.map((r) => (
          <li key={r.id}><Link href={`/admin/${r.id}`} className="flex min-h-16 items-center gap-4 rounded-3xl bg-marigold/30 p-4 hover:bg-marigold">
            <Mark logo={r.logo_url} emoji={r.emoji} className="size-12 text-3xl" /><span className="font-display text-xl font-bold">{r.name}</span><span className="ml-auto text-soft">{r.role === "owner" ? "Owner" : "Staff"}</span></Link></li>
        ))}
      </ul>
      <Button tone="plain" className="mt-5 w-full" onClick={() => setCreating(true)}>Add a restaurant</Button>
      {isSuper && <Link href="/super" className="mt-3 flex min-h-11 items-center justify-center font-semibold underline underline-offset-4">Platform settings</Link>}
      <button type="button" className="mt-3 min-h-11 w-full font-semibold text-soft underline underline-offset-4" onClick={() => supabase.auth.signOut()}>Sign out {email}</button>
    </Card>
  );
  const create = () => act(async () => {
    const id = await rpc<string>("create_restaurant", { p_name: name, p_emoji: FACES[Math.floor(Math.random() * FACES.length)], p_tables: tables, p_sample_menu: sample });
    router.push(`/admin/${id}`);
  });
  return (
    <Card>
      <h1 className="mt-6 text-3xl font-bold">Set up your restaurant</h1>
      <form className="mt-5 space-y-5" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <Field label="Restaurant name"><input className="field" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div className="flex items-center justify-between"><span className="font-semibold">How many tables?</span><Stepper label="tables" min={1} max={24} value={tables} onChange={setTables} /></div>
        <Toggle on={sample} onChange={setSample} label="Start with a sample menu I can edit" />
        <Button type="submit" tone="chilli" className="w-full">Open the doors</Button>
      </form>
      <button type="button" className="mt-3 min-h-11 w-full font-semibold text-soft underline underline-offset-4" onClick={() => (list.length ? setCreating(false) : supabase.auth.signOut())}>{list.length ? "Back" : `Sign out ${email}`}</button>
      {!list.length && <p className="mt-2 text-sm text-soft">Joining as staff? Ask the owner to add {email} under Settings and send you the invite link.</p>}
    </Card>
  );
}
