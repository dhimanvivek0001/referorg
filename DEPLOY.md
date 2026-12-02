# Putting ReferOrg live

Three pieces run in the cloud:

| Piece | What it does | Where | Cost to start |
|---|---|---|---|
| Website (`apps/web`) | Everything people see | **Vercel** | Free (Hobby) → Pro when you charge money |
| Database + login | All data, Google/LinkedIn/email login | **Supabase**, region **Mumbai** | Free → Pro (~$25/mo) at launch for daily backups |
| Worker (`apps/worker`) | Job feeds, agents, refunds, follow-ups every 15 min | **Railway** (or Render) | ~$5/mo |

> Never paste keys or passwords into chat, code or screenshots. They only go into `.env` (your laptop) and the "Environment Variables" screens below.

---

## 1. New database in Mumbai (Supabase)

Your current project is in Tokyo; Indian users get faster pages, and data stays in India, with Mumbai.

1. supabase.com → **New project** → Region **South Asia (Mumbai)** → strong password with **letters and numbers only** (no `@ % #`, saves URL headaches).
2. **Connect** → **Session pooler** → copy the URI. That's the new `DATABASE_URL`.
3. On your laptop, put the new `DATABASE_URL` in `.env`, then:
   ```
   npm run db:migrate
   npm run feeds -- starter
   npm run feeds -- sync
   ```
   Do **not** run `npm run db:seed` here: that wipes everything and adds sample data.
4. **Authentication → URL Configuration**
   - Site URL: `https://referorg.com`
   - Redirect URLs: `https://referorg.com/auth/callback` and `http://localhost:3000/auth/callback`
5. **Authentication → Providers**: switch on Email, Google and LinkedIn (OIDC) again. The Google/LinkedIn apps need the **new** callback URL Supabase shows there.
6. **Settings → API**: copy Project URL, `anon` key and `service_role` key for step 2.

## 2. Website (Vercel)

1. vercel.com → sign in with GitHub → **Add New → Project** → pick `referorg`.
2. **Root Directory**: `apps/web`. Framework: Next.js (auto). Leave build settings as they are.
3. **Region**: Settings → Functions → **Mumbai (bom1)**, next to the database.
4. **Environment Variables**:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | Mumbai Session pooler URI |
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key (server only) |
   | `NEXT_PUBLIC_SITE_URL` | `https://referorg.com` |
   | `ANTHROPIC_API_KEY` | your Claude key (optional: AI falls back to rules without it) |
   | `RESEND_API_KEY`, `MAIL_FROM` | when Resend is set up |
   | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | test keys first; live keys only after the legal/CA check |

5. **Deploy**. Open the `…vercel.app` address and check: home page, log in, Profile, Find jobs, `/api/health` shows `{"ok":true}`.
6. **Domain**: Settings → Domains → add `referorg.com` and `www.referorg.com`, then copy the DNS records Vercel shows into your domain registrar. HTTPS is automatic.

Every `git push` to `main` now redeploys the site automatically.

## 3. Worker (Railway)

1. railway.app → sign in with GitHub → **New Project → Deploy from GitHub repo** → `referorg`.
2. Settings → **Start command**: `npm run worker`. Region: closest to Mumbai (Singapore).
3. Variables: `DATABASE_URL`, `ANTHROPIC_API_KEY`, `WORKER_INTERVAL_MINUTES=15`, `FEED_INTERVAL_HOURS=6`, and the Razorpay keys (it sends refunds).
4. Deploy. The logs should show `[worker] cycle done …` every 15 minutes.

Run only **one** worker. (Two would be safe because of the lease lock, but they'd just wait for each other.)

## 4. Email (Resend)

1. resend.com → add domain `referorg.com` → copy its DNS records into your registrar → wait for "Verified".
2. API Keys → create one → `RESEND_API_KEY` in Vercel. `MAIL_FROM=ReferOrg <verify@referorg.com>`.
3. Test: verify a referrer with a real work email. The on-screen test code disappears once this key is set.

## 5. Payments (Razorpay) — after the legal/CA check

1. Complete KYC (needs your Aadhaar-linked Indian mobile number).
2. Live keys into Vercel and Railway.
3. Settings → Webhooks → `https://referorg.com/api/razorpay/webhook`, events `payment.captured` and `refund.processed`, a secret → `RAZORPAY_WEBHOOK_SECRET`.
4. Make one real ₹1-style test payment and refund before announcing.

## 6. Before you announce

- [ ] Fill in company name, address and Grievance Officer at the top of `apps/web/src/app/privacy/page.tsx` and `terms/page.tsx`; lawyer reviews both.
- [ ] Set up `hello@`, `privacy@`, `grievance@` email addresses (forward them to your inbox).
- [ ] Free uptime monitor (e.g. UptimeRobot) on `https://referorg.com/api/health`, alerting your phone.
- [ ] Supabase Pro for daily backups once real users sign up.
- [ ] Reset the old database password you shared in chat earlier, then delete the old Tokyo project.
- [ ] Sign up as a brand-new user on the live site and go through: profile → agent → company map → referral → tracker.
