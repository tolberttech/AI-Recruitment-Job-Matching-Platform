# Architecture

One Next.js application (App Router, TypeScript) with PostgreSQL. There is no separate API server, queue or search engine to run.

```
Browser ──> pages in src/app ──────────┐
       └──> actions in src/app/actions ┼──> src/server (permissions, transactions) ──> PostgreSQL + pgvector
Partners ─> routes in src/app/api ─────┘        │                └──> storage, email, SMS, AI, payments
                                                └──> src/domain (pure rules: matching, CV parsing, skills, trust, billing)
```

| Folder | Holds | Rule |
|---|---|---|
| `src/domain` | Scoring, CV parsing, skill vocabulary, fraud signals, dates, plan arithmetic | No database or network, so it is quick to test |
| `src/server` | Everything that reads or changes data | Checks permission and plan limits itself |
| `src/app/actions` | Form handlers | Thin: identify the person, call a service |
| `src/app` | Pages and HTTP routes | Never trusts an ID without asking a service |
| `src/components` | Shared interface parts | Built on shadcn/ui |

## Data

The schema is `prisma/schema.prisma`. Main groups:

- **Identity**: User, Session, Account, Verification
- **Candidate**: CandidateProfile with skills, experience, education, certifications, languages and projects; Document; CvAnalysis
- **Organisation**: Organization (employer or agency), OrgMember, OrgInvite, Department, AgencyClient, ApiKey
- **Hiring**: Job, PipelineStage, Application, ApplicationEvent (history), ApplicationNote, Message, Interview, Scorecard, Placement, TalentPoolEntry
- **Billing**: Plan, PlanPrice (per country), Subscription, Payment, UsageCounter
- **Operations**: Report, SupportTicket, Notification, AiUsage, AuditLog, Setting

Money is stored in minor units (cents). Times are stored in UTC and shown in the time zone chosen for the interview.

## HTTP routes

| Route | Access |
|---|---|
| `/api/auth/*` | Sign-in, rate limited |
| `/api/documents/[id]` | The owner, or an employer holding a live application that includes the file |
| `/api/interviews/[id]/ics` | People in the interview |
| `/api/account/export` | The signed-in person's own data |
| `/api/reports/applications` | Organisation members whose plan includes exports |
| `/api/webhooks/[provider]` | Signed events from payment gateways |
| `/api/cron/[task]` | `Authorization: Bearer $CRON_SECRET`. Tasks: `reminders`, `alerts`, `expire`, `retention`, or `all` |
| `/api/v1/jobs`, `/api/v1/applications` | `Authorization: Bearer <API key>`, on plans with API access. `page`, `limit` (up to 100), and `job` for applications. 120 requests a minute |
| `/api/health` | Public. Checks the database |

Everything else on the site uses server actions.

## Matching

`scoreMatch` in `src/domain/matching.ts` is a fixed formula, not a model, so the same inputs always give the same score and every point has a stated reason.

| Factor | Default weight |
|---|---|
| Skills (required count for 80%, preferred for 20%) | 35 |
| Relevant experience | 20 |
| Responsibilities | 10 |
| Education | 10 |
| Certifications, industry, location | 5 each |
| Employment type | 4 |
| Salary, languages | 3 each |

- A factor the job does not ask about, or the candidate has not answered, is left out rather than counted against them.
- Related skills earn half credit. The vocabulary is in `src/domain/skills.ts`.
- If a job lists required skills and the profile shows none of them, the score is limited to 39%, and the reasons say so. The reasoning: education and location alone do not make a match.
- Name, age, gender, photo, nationality and school prestige are not inputs. A unit test checks that adding them changes nothing.
- Administrators set the default weights. Employers on some plans can set them per job.
- Vector similarity only chooses which jobs or candidates to score. It never adds to the score.

## CV reading and AI

1. The file type is checked from its contents, not its name. PDF and DOCX text is extracted; scanned PDFs go through OCR on the server.
2. The text is parsed into a draft profile. Each item must be backed by text found in the CV, or it is dropped.
3. The candidate edits and approves the draft. Nothing reaches the profile before that.

`src/server/ai/run.ts` is the only way to call a model. It works with Anthropic or any OpenAI-compatible service, and it:

- uses the built-in engine when there is no provider, no candidate consent, no credit left, the monthly budget is spent, or the call fails
- records tokens, cost, time and success for the admin AI page
- treats CVs and adverts as data, so instructions hidden in them are not followed
- checks every reply against a schema

Every result says which engine made it. CVs are sent to an outside provider only when the candidate has turned that on. Whether that provider trains on what it receives depends on your contract with it: check before connecting one.

## Security and privacy

- **What employers see**: `candidateForOrg` is the single place that prepares a candidate for an employer. Before an application, they see a first name, surname initial, work details and (if the candidate shares it) expected pay, and only for people who chose to be found. After one, they see the full name, plus any contact details the candidate shares.
- **Withdrawing** ends the employer's access to the candidate's files at once.
- **Separate organisations**: every query is limited to the caller's organisation. Another organisation's record returns "not found".
- **Accounts**: one-time links, database-backed sessions, and rate limits held in PostgreSQL so they apply across servers.
- **Payments**: the amount and status always come from the gateway's own API, never from the browser or the webhook body.
- **Audit log**: administrator actions on users, organisations, jobs, payments, plans and settings are recorded.
- **Employer trust**: jobs from unverified employers wait for review, suspicious wording is flagged, and three separate reports take a job offline until someone looks at it.
- **Leaving**: people can export their data and delete their account. Rejected and withdrawn applications are deleted after the period set in admin settings.

## Design system

Colours, type and radii are CSS variables in `src/app/globals.css`, with separate light and dark values. Green marks actions and positive status, amber marks caution. Headings use Bricolage Grotesque and text uses Figtree, both served from this site. Reuse `src/components/kit.tsx` (page headers, panels, tables, empty states), `form.tsx` and `charts.tsx` before writing something new. Charts have a table view.

## Known limits

- **Built-in embeddings compare words, not meaning.** Set `EMBEDDING_PROVIDER=openai` for true semantic retrieval. Jobs and profiles are re-embedded only when next saved.
- **There is no vector index.** Exact search suits tens of thousands of rows. Add an HNSW index when `Job` or `CandidateProfile` grows well past that.
- **The built-in CV reader is best with English CVs that have clear headings.** OCR is English only.
- **Plans are prepaid.** Nothing renews automatically, because recurring charges are not dependable across mobile money and local cards. People are reminded five days before a period ends.
- **One organisation per person.**
- **The content security policy allows inline scripts**, which Next.js needs without per-request nonces.
