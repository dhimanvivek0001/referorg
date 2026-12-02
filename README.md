# ReferOrg — Job referrals, mapped

**Phase 5: background worker.** Agents search on their own, stale referral requests are refunded, follow-up reminders and in-app notifications. Built on **Phase 4: AI.** Profile & CV, fit score per job, CV tailoring, AI outreach drafts and an AI rejection decoder, with free fallbacks when no key is set. Built on **Phase 3: the full app.** Home, Find jobs, Company maps, Referrals (points or held fee, auto-refund), Referrer inbox, Apply agents (create/pause/stop), Tracker and Rejection decoder — all on the real database.

## What's inside

```
apps/
  web/            Next.js web app (all screens)
  worker/         Background worker: agents, refunds, follow-up reminders
packages/
  db/             The database: tables (schema.ts), migrations, sample data, business rules
  ai/             Claude wrapper, prompts, safety checks and free fallbacks
docker-compose.yml  A local Postgres database for development
.env.example        Settings template (copy to .env)
```

Coming in later phases: `apps/worker` (agents + follow-ups), `packages/ai` (Claude wrapper + prompts), `packages/ui` (shared components for web + mobile).

## Run it on your computer (Windows / Mac)

Open the **referorg-mono** folder in VS Code → **Terminal → New Terminal**, then:

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without a database the landing page works; the Company Map and Agents pages need one (below).

## Connect the database + login (Supabase, free, recommended)

One Supabase project gives you both the database and the login. No Docker needed.

1. Go to **supabase.com** → sign up → **New project**. Name: `referorg`. Region: **Mumbai (ap-south-1)**. Set a database password and save it somewhere safe.
2. In VS Code, copy `.env.example` and rename the copy to `.env` (same folder).
3. In Supabase click **Connect** (top bar) → **Session pooler** → copy the connection string. Paste it after `DATABASE_URL=` in `.env` and replace `[YOUR-PASSWORD]` with your database password.
4. In Supabase → **Project Settings → API**: copy **Project URL** into `NEXT_PUBLIC_SUPABASE_URL=` and the **anon public** key into `NEXT_PUBLIC_SUPABASE_ANON_KEY=`.
5. In the terminal (stop the app first with Ctrl + C):

```bash
npm run db:migrate    # creates all tables in Supabase
npm run db:seed       # loads the sample companies, people, agents
npm run dev
```

6. Turn on sign-in methods in Supabase → **Authentication → Sign In / Providers**:
   - **Email** is on by default (sign-in links).
   - **Google** and **LinkedIn (OIDC)** need a client ID/secret from Google Cloud / LinkedIn Developers. Do these later; email works now.
7. Supabase → **Authentication → URL Configuration**: Site URL `http://localhost:3000`, and add `http://localhost:3000/auth/callback` to Redirect URLs.

**Demo mode:** if the two `NEXT_PUBLIC_SUPABASE_…` lines are empty, the app skips login and uses the sample candidate. Handy for testing.

**Alternative (local database):** install Docker Desktop, keep the default `DATABASE_URL`, run `npm run db:up`, then migrate + seed as above.

## The database (15 tables)

| Area | Tables | What they hold |
|---|---|---|
| People using ReferOrg | `users`, `candidate_profiles` | Accounts, CV pointer, target roles, cities, salary floor |
| Company map | `companies`, `people`, `org_edges` | Companies, their employees, reporting lines with confidence (confirmed / likely / unverified) |
| Jobs | `jobs`, `job_contacts` | Open roles from official career sites, and the ranked "who to contact first" list per job |
| Referrals | `referrers`, `referral_requests`, `payments`, `points_ledger` | Verified employees, requests with held payments, refunds, access points |
| Agents | `agents`, `applications`, `outreach_messages` | One agent per role, every application, every message (drafts until you approve) |
| Rejection decoder | `rejection_reasons` | Employer-given or AI-estimated reasons, always labelled |

Safety rules built into the database itself:
- **Never apply twice:** one application per person per job (tested: a second insert is refused).
- **Stop means stop:** agents have `status` + `stopped_at`; the worker checks before every action.
- **No invented facts:** every person link has `confidence` + `source`; guessed emails stay `email_verified = false`.
- **Money in paise** (whole numbers), never decimals.
- **Employees can hide** themselves from the map (`hidden_from_map`).

## Phases

| Phase | What | Status |
|---|---|---|
| 0 | Screens with sample data | ✅ |
| 1 | Project layout + database + local setup | ✅ |
| **2** | **Login (Supabase Auth) + Company Map and Agents pages on real data** | ✅ |
| **3** | **Home, Jobs, Referrals, Referrer inbox, Tracker, Rejection decoder, New agent** | ✅ |
| **4** | **AI: fit score, CV tailoring, outreach drafts, smarter rejection decoder (Claude API)** | ✅ |
| **5** | **Worker: agents search on their own, refunds, follow-ups, notifications** | ✅ |
| 6 | Payments: Razorpay held payments and payouts (after legal check) | Next |
| 7 | Launch: Vercel + AWS Mumbai, referorg.com, SEO company pages, monitoring | |

## Business rules (packages/db/src/services.ts)

All rules live in one file so the web app, the future worker and the mobile app share them. Run the automatic checks against a test database with `npm run check -w @referorg/db` (it uses the sample data, so never point it at your real database).

- New accounts get **420 welcome points**; a referral request costs **150 points** or a fee by company tier (₹99 / ₹199 / ₹399).
- No self-referrals, no duplicate requests for the same job, referrers can't exceed their capacity.
- Declined or expired (7 days) requests are **refunded automatically**.
- A fee is **held** until the referrer marks "submitted", then **released**. (Test mode until Razorpay in Phase 6.)
- A submitted referral appears in the candidate's Tracker automatically.

## AI (packages/ai)

| Feature | Where | Model | Daily limit per user |
|---|---|---|---|
| Fit score (saved, reused until CV or job changes) | Company Map | fast (Haiku) | 100 |
| CV tailoring (never invents skills) | Company Map | smart (Sonnet) | 20 |
| Outreach draft from your CV | Company Map → Write with AI | smart (Sonnet) | 30 |
| Rejection decoder (email + job + CV) | Rejection decoder | fast (Haiku) | 20 |

- Every AI answer is forced into a fixed structure and **validated**; bad answers are rejected, never shown.
- Job ads, emails and CVs are wrapped as **untrusted data** so text inside them can't instruct the AI.
- Every call is logged in `ai_usage` (tokens per user per feature) so you can see costs.
- No `ANTHROPIC_API_KEY`? Everything still works with rule-based estimates, clearly labelled "quick estimate".
- Checks without spending money: `npm run check -w @referorg/ai`.

## Background worker (apps/worker)

Run it in a **second terminal** next to `npm run dev`:

```bash
npm run worker        # runs every 15 minutes until you press Ctrl + C
npm run worker:once   # one run, then exits (good for testing)
```

Each cycle:
1. **Refunds** referral requests nobody answered within 7 days (and tells the candidate).
2. **Runs every running agent:** finds open jobs matching its role and cities, scores fit, and queues matches at or above its minimum fit in "Waiting for your OK", never more than its daily limit, never the same job twice. It re-checks **Stop** right before every write.
3. **Follow-up reminders** for messages with no reply after 5 days (max 2 per person).

Safe at scale: a lease lock means only one worker runs a cycle at a time, even with many copies running; if one crashes, its lease expires and another takes over. One user's error never stops the rest.

Settings: `WORKER_INTERVAL_MINUTES` in `.env` (default 15). The Agents page also has **Find jobs now** (max once per 2 minutes).

Checks: `npm run check-agents -w @referorg/ai` (uses a test database and a fake AI).
