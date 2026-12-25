"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction } from "@/components/providers";
import { Button, Field } from "@/components/ui";
import { supabase } from "@/lib/supabase";

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const router = useRouter();
  const act = useAction();
  const save = () => act(async () => {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new Error(/session/i.test(error.message) ? "This link has expired. Ask for a new one" : error.message);
    router.push("/admin");
  }, "Password changed");
  return (
    <main className="floor grid min-h-dvh place-items-center p-4">
      <form className="w-full max-w-md space-y-5 rounded-[32px] bg-white p-6 sm:p-8" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <h1 className="text-3xl font-bold">Choose a new password</h1>
        <Field label="New password" hint="At least 8 characters"><input className="field" type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button type="submit" tone="chilli" className="w-full">Save password</Button>
      </form>
    </main>
  );
}
