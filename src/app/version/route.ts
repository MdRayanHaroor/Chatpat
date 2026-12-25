// Built into each deployment, so an app left open can tell that a newer one is live.
export const dynamic = "force-static";
export const GET = () => Response.json({ build: process.env.NEXT_PUBLIC_BUILD ?? "" });
