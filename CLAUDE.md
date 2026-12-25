# Chatpat: notes for Claude

QR table ordering for many restaurants. Read README.md first, and AGENTS.md for this Next.js version.

## Rules that must hold

- **A printed QR code is permanent.** Stickers are rarely reprinted. Never change the `/q/[code]` route, never edit `qr_codes.code`, never put a table id in a QR. Re-pointing, pausing and spares all happen in the database.
- **Guests have no login.** They hold a secret token and only call the functions granted to `anon`. Never give `anon` direct table access, and never return a token to staff.
- **Prices come from the database**, copied onto the order. Never trust an amount from the phone. Money is integer paise.
- **Orders wait for staff to accept.** This is the protection against someone ordering from home with an old link.
- **"I've paid" is only a claim.** Staff confirm it in `close_session`.
- The address inside QR codes lives in `platform.site_url`, edited at `/super`. Super admins are only ever added by SQL.
- Fees live in `fees` and are copied onto a visit when it opens. A service charge must stay optional and off by default (CCPA guidelines, upheld by the Delhi High Court in 2025), and GST is never charged on it: every fee is worked out on food only, after discounts. Discounts are rows in the same table (`type = 'discount'`).
- Sign-up does not verify emails. Never grant access because an email matches: staff join through a secret invite link (`accept_invite`).
- Every table has row level security by `restaurant_id`. Owners set up, staff operate.

## Conventions

- The installed app has no service worker on purpose: a stale kitchen screen is worse than an offline one. `UpdateNotice` compares `/version` with the build it was made from.

- Phone first, then desktop. Tap targets 44px or more. Check at 390px and 1440px.
- The floor always fits the width, except on phones, where it scrolls sideways.
- `brand` colours are the restaurant's theme and change at runtime (`src/lib/theme.ts`). Status colours (chilli, marigold, ember, leaf) are fixed meanings: don't theme them.
- Fonts: Baloo 2 for headings, Hind for text.
- Schema changes go in a new file in `supabase/migrations`. Add a case to `supabase/tests/flow.sql`.
