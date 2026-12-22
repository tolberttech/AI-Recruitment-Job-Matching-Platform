# AI Talent Africa

Recruitment and job matching for African employers, agencies, NGOs, schools and job seekers.

Job seekers turn a CV into a profile they check themselves, see why each job matches, and follow every application. Employers write and approve adverts, read applicants with evidence beside each requirement, interview, score and hire. Agencies manage several clients. Administrators verify employers, moderate jobs, handle reports, and set plans and prices.

No score or AI output ever moves, rejects or hires anyone. People do that.

## Run it locally

You need Node 22+ and PostgreSQL 16 with [pgvector](https://github.com/pgvector/pgvector) (the `pgvector/pgvector:pg16` image works).

```bash
npm ci
cp .env.example .env     # set DATABASE_URL, BETTER_AUTH_SECRET, CRON_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD
npm run db:deploy        # create the tables
npm run db:seed          # plans, countries, job categories and the first administrator
npm run dev              # http://localhost:3000
```

`npm run db:demo` adds sample accounts marked "(Demo)" for local use: `employer@demo.test`, `agency@demo.test` and `seeker1@demo.test`, all with the password `Demo-pass-1234`. It refuses to run in production or on a remote database.

Everything works without outside keys: a built-in rule-based engine reads CVs and drafts text, files are kept on disk, and emails are written to the server log.

## Commands

| Command | What it does |
|---|---|
| `npm run typecheck`, `npm run lint` | Static checks |
| `npm test` | Unit tests, plus integration tests on a separate database (`TEST_DATABASE_URL`, default `ata_test`) |
| `npm run build`, then `npm run test:e2e` | Browser tests against the production build. They wipe `E2E_DATABASE_URL` (default `ata_e2e`) |
| `npm run db:migrate` | Create a migration after editing `prisma/schema.prisma` |

## More

- [Architecture](docs/ARCHITECTURE.md): design, data, matching, AI, security and known limits
- [Deployment](docs/DEPLOYMENT.md): hosting, services, launch checklist and backups
- [Roadmap](docs/ROADMAP.md): what is built and what comes next
- [.env.example](.env.example): every setting, explained
