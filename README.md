# ForgeFit OS — Local Demo

A local-first gym operations demo built with Next.js, TypeScript, Tailwind CSS (shadcn/ui), Drizzle ORM, a local SQLite database (libSQL file), and Better Auth.

**Currency:** Nigerian Naira (₦ / NGN). **No GitHub remote. No Cloudflare deployment yet.** Design documents live in [`docs/`](docs/).

## Run locally

```powershell
npm install
npm run db:migrate
npm run db:seed
npm run dev
```

Open http://localhost:3000

- Copy `.env.example` to `.env.local` and set a real `BETTER_AUTH_SECRET` (32+ chars) for anything beyond a throwaway local test. A demo secret fallback exists so the first run works out of the box.
- The SQLite database is `local.db` in the project root (gitignored). To reseed: stop the dev server, delete `local.db`, then run migrate + seed again.

## Demo accounts (fictional, local only)

Password for every seeded user: `forgefit123`

| Email | Role |
|---|---|
| owner@forgefit.demo | Organisation Owner |
| manager@forgefit.demo | Branch Manager |
| frontdesk@forgefit.demo | Front Desk |
| trainer@forgefit.demo | Trainer (Coach Tunde) |
| finance@forgefit.demo | Finance Officer |
| member@forgefit.demo | Member — Adaeze Okafor (FG-1001) |

The staff Overview and Member Portal use the redesigned framed-sheet UI (sidebar shell, soft green-grey frame, white cards, emerald accents, dark membership pass with the live QR). The seed includes six months of fictional payment/check-in history so the Overview chart has real bars. Everything after that is live records.

## Try the main demo flows

1. As Front Desk, record Ngozi Eze's payment (already seeded as pending) or record a new one on Payments. It stays *pending*.
2. As Finance, verify that payment. A receipt (FG-RCP-…) is issued and the membership activates. The recorder cannot verify their own payment.
3. As Adaeze, open the Member Portal, view the QR code, copy the token under it (valid ~2 minutes), then as Front Desk paste it on QR Check-in → *Allowed*. Try a manual check-in for Chidi Nwosu (FG-1002, frozen) → *Denied: frozen*.
4. For classes, the seeded Strength Circuit is full. Cancel a confirmed booking and Segun Adeyemi is promoted from the waitlist automatically.
5. As Trainer, complete a PT session for Adaeze (1 credit spent, 8 → 7). Trainers only see assigned clients on Assessments.
6. For retention, run an evaluation. Segun (expires in 5 days) flags with the rule and facts shown. Also runnable via `npm run retention:evaluate`.
7. For reports, verified revenue is in ₦ and pending is shown separately. Finance, Owner, and Manager can download the CSV.

## Key facts

- Payments are recorded → verified by a *different* authorised user → receipt. Only verified payments count as revenue.
- Memberships snapshot plan terms; freeze (Monthly 0 / Quarterly 14 / Annual 30 demo days) pauses the end date with an audited ledger event.
- QR codes are short-lived and signed; duplicate scans in the same minute are idempotent.
- Class bookings never oversell capacity; waitlist promotion is FIFO among eligible members.
- Every sensitive action writes an append-only audit log (Audit Log page).

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Local dev server |
| `npm run build` | Production build check |
| `npm run db:migrate` | Apply Drizzle migrations to `local.db` |
| `npm run db:seed` | Seed fictional NGN demo data (once) |
| `npm run retention:evaluate` | Run retention rules from the terminal |
| `npm run lint` | ESLint |

See `docs/DEVELOPMENT_ROADMAP.md` for the phased plan (Cloudflare/OpenNext + GitHub are optional Phase 11, owner-gated) and `docs/TECHNICAL_RISKS.md` for verified platform facts.

## Cloudflare deployment (live demo)

Deployed on Cloudflare Workers via the OpenNext adapter with a D1 database:

- **Live URL:** https://forgefit-os.forgefit-os.workers.dev
- **Config:** `wrangler.jsonc` (Worker `forgefit-os`, D1 binding `DB`) + `open-next.config.ts` (static-assets incremental cache, no R2 needed for this all-dynamic app)
- **Database:** `src/lib/db.ts` resolves the D1 binding in production and the local SQLite file in `next dev`, so the local demo workflow is unchanged. D1 has no interactive transactions, so service transactions are sequential on D1 (pre-flight checks + unique constraints are the backstop).
- **Secrets:** `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` are set with `wrangler secret bulk` and are never committed. `.dev.vars` is for local preview only (gitignored).
- **Redeploy:** `npm run deploy` (builds with OpenNext, then deploys). Preview locally with `npm run preview` against local D1. Apply migrations/seed with `npx wrangler d1 execute forgefit-os --local --file=...`.
- **Windows note:** OpenNext’s bundler symlinks traced packages, which fails without symlink privilege. On the original dev machine `node_modules/@opennextjs/aws/dist/build/copyTracedFiles.js` carries a local junction/copy fallback patch (not committed); enabling Windows Developer Mode achieves the same without the patch.
- **Passwords:** the local and online demos currently share the seeded password `forgefit123`. Because this repository is public, anyone who finds the live URL can sign in with it — change these demo passwords before using real member data.
