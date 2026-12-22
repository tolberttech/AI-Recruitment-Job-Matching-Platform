# Deployment

## Requirements

- Node 22 or newer
- PostgreSQL 16 with the `vector` extension (Neon, Supabase, RDS and Cloud SQL offer it)
- Private S3-compatible storage, unless one server with a persistent disk runs the app
- An SMTP account
- Something that calls the scheduled task every hour

Production refuses to start without `DATABASE_URL`, `BETTER_AUTH_SECRET`, `APP_URL` and `CRON_SECRET`.

## Vercel

1. Import the repository and add the variables from `.env.example`. Set `STORAGE_DRIVER=s3`: Vercel has no permanent disk.
2. If `DATABASE_URL` is a pooled connection, put the direct one in `DIRECT_DATABASE_URL`.
3. From your machine, with the production `DATABASE_URL` set, run `npm run db:deploy` and then `npm run db:seed`. Run `db:deploy` again before releasing any version that adds a migration.
4. `vercel.json` runs the scheduled task every hour, which needs a paid Vercel plan.
5. Vercel limits the size of a request, which may be lower than the app's 5 MB CV limit. Check the current limit for your plan and test with a large CV.

## Docker or your own server

```bash
docker build -t ai-talent-africa .
docker run --env-file production.env -e DATABASE_URL=... ai-talent-africa npm run db:deploy
docker run --env-file production.env -e DATABASE_URL=... ai-talent-africa npm run db:seed
docker run -d -p 3000:3000 -v ata-files:/data --env-file production.env ai-talent-africa
```

Docker keeps the quotation marks in an env file, so remove them from `production.env`.

Put a proxy with HTTPS in front. It **must overwrite** `X-Real-IP` with the visitor's address: sign-in rate limits rely on it. In nginx, that is `proxy_set_header X-Real-IP $remote_addr;`. Do not expose port 3000 directly.

Call the scheduled task hourly:

```
0 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-domain/api/cron/all
```

## Services

| Service | Settings | Notes |
|---|---|---|
| Google sign-in | `GOOGLE_*` | Redirect address: `{APP_URL}/api/auth/callback/google` |
| AI | `AI_*` and a key | Set the token prices, or the cost page and budget read zero. Set `AI_MONTHLY_BUDGET_USD` |
| Email | `SMTP_URL`, `EMAIL_FROM` | Then set `REQUIRE_EMAIL_VERIFICATION=true` |
| SMS | `AFRICASTALKING_*` | |
| Stripe | `STRIPE_*` | Webhook: `{APP_URL}/api/webhooks/stripe`, event `checkout.session.completed` |
| Paystack | `PAYSTACK_SECRET_KEY` | Webhook: `{APP_URL}/api/webhooks/paystack` |
| Flutterwave | `FLUTTERWAVE_*` | Webhook: `{APP_URL}/api/webhooks/flutterwave` |
| Mobile money | `MOBILE_MONEY_INSTRUCTIONS` | An administrator confirms each payment |

A payment method appears only when its keys are set and it is on for the customer's country in admin settings. The seeded list is a starting point. Confirm with each provider that it accepts your business and your customers in each country.

## Before launch

- [ ] Change the first administrator's password and remove `ADMIN_PASSWORD` from the environment
- [ ] Turn on `REQUIRE_EMAIL_VERIFICATION`
- [ ] Make one real, small payment with each gateway and check that the plan starts
- [ ] Send a test email and SMS, and test a password reset
- [ ] Upload a real CV, including a scanned one, on the live site
- [ ] Have a lawyer review the privacy notice, terms and data retention period for each country you serve
- [ ] Agree who reviews employer verification, reports and mobile money payments, and how fast
- [ ] Set up uptime checks on `/api/health` and alerts on server errors
- [ ] Restore a backup once

## Backups

Back up the database and the files together: each is incomplete without the other.

- **Database**: use the provider's point-in-time recovery and keep at least 7 days. Otherwise run `pg_dump -Fc "$DATABASE_URL" > ata.dump` daily and store it encrypted elsewhere.
- **Files**: turn on versioning for the bucket, or copy the storage folder daily.
- **Restore**: `pg_restore --clean --if-exists -d "$DATABASE_URL" ata.dump`, restore the files, then `npm run db:deploy`. Practise this in a separate environment every few months.

Backups hold personal data. Delete them on a schedule, and make sure your privacy notice covers how long they are kept.
