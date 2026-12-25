# Chatpat

Table ordering for restaurants. Guests scan the sticker on their table, order from their phone, watch each dish move from sent to served, and one person pays by UPI. Staff run everything from a live floor plan.

Next.js, Supabase (database, sign-in, realtime, photo storage), Vercel.

## Run it

On Windows, double-click `start.bat`. Or, in a terminal:

```
npm install
npm run dev
```

Open http://localhost:3000. `.env.local` holds the Supabase address and public key; `.env.example` shows the format.

`npm run dev` compiles each page the first time you open it, so tabs feel slow. For real speed run `npm run build` and then `npm start`.

## Set up the database

Run the files in `supabase/migrations` in order, in the Supabase SQL editor.

In Supabase, under Authentication > URL Configuration, set the Site URL to your domain and add `https://YOUR-DOMAIN/**` and `http://localhost:3000/**` as redirect URLs. Password reset emails depend on this. Email confirmation is off (Authentication > Sign In / Providers > Email), so new owners get in straight away. Supabase's built-in email sender only allows a few messages an hour, so add your own SMTP before real restaurants sign up.

## Super admin

Add yourself once in the Supabase SQL editor, with your own email:

```sql
insert into super_admins select id from auth.users where email = 'you@example.com';
```

## Put it online

1. Push this folder to a GitHub repository.
2. In Vercel, import the repository.
3. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
4. Open `/super` and save your final address.

Vercel's free Hobby plan is for non-commercial use. Paying clients need Pro.

## Before you print any QR code

A sticker contains `YOUR-ADDRESS/q/CODE`. The address is set by the platform owner at `/super`. The code never changes, and what it points to is edited in the admin. The domain is the one part that cannot be changed after printing, so choose it first.

## Install as an app

The admin side installs from the browser (**Install app** in the menu). There is no service worker and nothing is cached for offline use, so every launch loads the latest deployment. Screens left open show an update notice within about 5 minutes.

## UPI

The bill opens the guest's UPI app with the amount filled in, paid straight to the restaurant's UPI ID. There is no payment gateway, so the app cannot see whether money arrived: staff check and confirm. Automatic confirmation would need a gateway such as Razorpay or Cashfree.

## Where things are

| Path | What |
| --- | --- |
| `src/app/q/[code]` | What a scan opens |
| `src/components/guest` | Menu, order tracking, bill |
| `src/app/admin/[rid]` | Floor, kitchen, menu, QR codes, bills, settings |
| `src/app/super` | Platform settings: QR address, all restaurants |
| `src/lib/menu-excel.ts` | Excel template and import rules |
| `supabase/migrations` | Tables, access rules, functions |
| `supabase/tests/flow.sql` | Database test, for a scratch database only |
