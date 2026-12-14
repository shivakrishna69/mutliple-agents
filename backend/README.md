# backend

Node.js / Express 5 API: authentication, roles, every business rule, MongoDB persistence and
real-time events (Socket.IO). Serves the frontend at `/api/*` and the AI service at `/api/internal/*`.

## Run

```bash
npm install
cp .env.example .env     # fill in the secrets; every value is documented in the template
npm run dev              # http://localhost:5000, restarts when source files change (nodemon.json)
```

Requires MongoDB (`MONGO_URI`). Startup validates the configuration and refuses to start with
missing or weak secrets (e.g. `JWT_SECRET`, `AI_SERVICE_API_KEY` shorter than 32 characters).

Redis runs locally in Docker, not on a hosted plan: `docker compose up -d redis` from the repository
root starts `redis:7-alpine` (in memory, `noeviction` for the queues) on `127.0.0.1:6379`, and
`REDIS_URL=redis://localhost:6379` points the backend at it (`REDIS_HOST_PORT` picks another host
port). Inside the compose stack the backend uses `redis://redis:6379`; production adds a password. The
log says `Cache store ready` with `backend: redis` once connected; with `REDIS_URL` set and Redis down,
startup stops rather than run without the shared cache. With `REDIS_URL` empty everything runs in the
process (tests do this).

| Script                                                                        | Purpose                                                                                                                                |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                                                 | development server; nodemon restarts it when a watched source folder changes (list in `nodemon.json`, `node_modules` is never watched) |
| `npm start`                                                                   | production start                                                                                                                       |
| `npm run set-role -- <email> <admin\|hr\|finance\|it_admin\|agent\|employee>` | recovery tool to change a role directly in the database (always stored lowercase)                                                      |
| `npm run send-test-message`                                                   | sends a signed test message to the inbound webhook                                                                                     |
| `node scripts/reindexKnowledge.js [departmentId]`                             | puts knowledge base documents back in the queue to be indexed again (after Qdrant lost its data, or the embedding or chunking changed) |
| `node scripts/checkOfferLetterPdf.js`                                         | renders and locks a sample offer letter, to check this machine's Chromium and qpdf                                                     |
| `npm run seed:demo` / `npm run reset:demo`                                    | fills or empties a dedicated demo database (see [Demo data](#demo-data))                                                               |
| `npm test`                                                                    | unit and integration tests (integration needs MongoDB; see [tests/README.md](tests/README.md))                                         |
| `npm run lint` / `npm run format:check`                                       | ESLint and Prettier checks                                                                                                             |

## Demo data

`npm run seed:demo` fills a **dedicated demo database** with a sample company for sales demos.
`npm run reset:demo` removes it again. The company is Acme Digital & Tech Pvt Ltd, in Bengaluru. The
seed contains:

- **People:** 28 employees in Leadership, Engineering, Design, Marketing, HR, Finance and IT, each
  with a CTC, plus a CA login for the Form 16 portal.
- **Leave:** approved past leave, four pending requests (one waiting more than 48 hours) and two
  overlapping requests in Design that the daily briefing flags.
- **Holidays:** the next four holidays.
- **Attendance:** two weeks of punches.
- **Task boards:** sprints and tasks, with two tasks overdue and two cross-team hand-offs.
- **Support:** six support conversations.
- **Ask NSK:** the HR handbook ([scripts/demo/acme-hr-policy.md](scripts/demo/acme-hr-policy.md))
  in the HR knowledge base.
- **Payslips:** the last two months, when payslip storage is configured.

Every date is relative to the day the seed runs, so reset and seed again on the day of each demo.

```bash
# bash
MONGO_URI=mongodb://127.0.0.1:27017/nsk_demo npm run reset:demo
MONGO_URI=mongodb://127.0.0.1:27017/nsk_demo npm run seed:demo
MONGO_URI=mongodb://127.0.0.1:27017/nsk_demo npm run dev      # the app on the demo database
```

```powershell
# PowerShell
$env:MONGO_URI = 'mongodb://127.0.0.1:27017/nsk_demo'
npm run reset:demo; npm run seed:demo
npm run dev
```

A `MONGO_URI` set in the shell takes precedence over `.env`. The other settings (secrets, AI service,
Redis, S3) come from `.env`.

**Logins.** Every account uses the password `AcmeDemo@2026`. The seed prints the full table at the
end. These are the main logins:

| Login                       | Role                            |
| --------------------------- | ------------------------------- |
| `founder@demo-acme.example` | admin                           |
| `hr@demo-acme.example`      | HR                              |
| `finance@demo-acme.example` | finance                         |
| `it@demo-acme.example`      | IT admin                        |
| `support@demo-acme.example` | support agent                   |
| `priya@demo-acme.example`   | Engineering Manager             |
| `rahul@demo-acme.example`   | engineer                        |
| `ca@demo-acme.example`      | CA, for the Form 16 portal only |

`.example` is a reserved domain (RFC 2606), so no message can reach a real mailbox.

**No email.** The seed and the reset never start the mail service. When you run the backend for a
demo, leave `SMTP_HOST` empty so the app cannot send any email during the demo: invitation and
leave mails are skipped, and HR gets the "copy invite link" instead.

**Safety rules.** Both scripts refuse to run in the following cases (exit code 2, nothing changed):

- `NODE_ENV=production`, unless `--allow-demo-seed` is given.
- For the seed only, a database that already holds real employees (any account outside
  `@demo-acme.example` with an employee profile). The demo renames the company and adds
  company-wide holidays. `--allow-shared-db` overrides this. On a shared database, the seed's leave
  accrual run also posts any accruals due to real employees, as the app's monthly job would. The
  reset keeps those.
- For the seed only, a database that already contains demo data. Run the reset first.

Everything the seed creates is listed in the `demo_seed_registry` collection. The reset removes
those records and anything a demo account created during a demo, such as tasks, leave requests,
chats and invitations that were never accepted. It then restores the company name, short code, mail
domain and time zone it changed. The employee-ID counter is put back too, if no one else has been
given an ID since the seed. Real accounts, leave types and startup migrations are never touched.

**Optional parts** run when the backend configuration in `.env` is complete:

- **HR handbook.** The seed uploads it. The **running backend** then indexes it through the AI
  service into Qdrant within about 30 seconds. Start `npm run dev` on the same `MONGO_URI` and keep
  the AI service and Qdrant up. The seed waits up to two minutes for the index; `--no-wait` skips
  the wait.
- **Payslips.** Signed PDFs need payslip storage (`PAYSLIP_S3_BUCKET`) and Chromium. Without them
  the seed prints that payslips were skipped; the CTCs are set either way.

## Structure

```
server.js        configuration loading/validation, middleware, route mounting, startup/shutdown
routes/          one Express router per area
controllers/     HTTP handlers: validate → authorise → call service → audit → respond
services/        business logic (payslips, OKRs, invitations, attendance, analytics…)
models/          Mongoose schemas with integrity rules (unique indexes, optimistic concurrency)
validators/      pure input validators
middleware/      auth (session + CSRF), roles, rate limits, uploads, webhook/internal-key checks
utils/           responses, audit log, logger, Socket.IO manager, payroll calculator, S3 client
constants/       messages, limits, rate-limit budgets, HTTP statuses
migrations/      idempotent data migrations, run in order at every startup
data/            data shipped with the server (the leave-type template seeded on first start)
scripts/         operational scripts
```

## API areas

| Mount                                                                                            | Purpose                                                                                                                                                                                                                                                                          | Access                                                                                   |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `/api/auth`                                                                                      | signup with email confirmation, login, logout, current user, password change, forgotten password reset                                                                                                                                                                           | public / signed in                                                                       |
| `/api/support`, `/api/conversations`, `/api/webhooks`                                            | support desk                                                                                                                                                                                                                                                                     | customers / staff / signed webhooks                                                      |
| `/api/admin`                                                                                     | users and roles (only an admin grants or changes administration)                                                                                                                                                                                                                 | admin, IT administrator                                                                  |
| `/api/attendance`                                                                                | punch-in (office, home or on duty), punch-out, today's board, analytics, AI regularization, manager reviews; without a base office a punch is recorded with its location as `LOCATION_LOGGED_UNASSIGNED` (no radius or shift; closed 16 h after if left open) instead of refused | employees / managers / HR                                                                |
| `/api/presence`                                                                                  | my presence setup and notice, who is available/away/offline now, daily active hours                                                                                                                                                                                              | everyone (own) / managers / HR                                                           |
| `/api/payroll`                                                                                   | tax estimates, payslips, public payslip verification                                                                                                                                                                                                                             | employees / HR                                                                           |
| `/api/analytics`                                                                                 | workforce attrition and burnout                                                                                                                                                                                                                                                  | HR, admin                                                                                |
| `/api/dashboard`                                                                                 | the dashboard, in sections by role                                                                                                                                                                                                                                               | signed in (sections by role)                                                             |
| `/api/system`                                                                                    | the health of the AI service, email, database and cache                                                                                                                                                                                                                          | admin                                                                                    |
| `/api/okrs`                                                                                      | objectives, key results, milestones                                                                                                                                                                                                                                              | employees with a profile                                                                 |
| `/api/vault`                                                                                     | employee documents                                                                                                                                                                                                                                                               | owner / HR / admin                                                                       |
| `/api/org`                                                                                       | org chart and reporting lines                                                                                                                                                                                                                                                    | staff                                                                                    |
| `/api/company`                                                                                   | company name, short code, mail domain, logo, colours, time zone, employee ID digits                                                                                                                                                                                              | public branding / HR read / admin change                                                 |
| `/api/departments`                                                                               | departments with head counts: add, change, deactivate, remove unused                                                                                                                                                                                                             | HR, admin                                                                                |
| `/api/departments/:departmentId/agent`                                                           | the department's knowledge base: agent settings, lead picker, documents (upload, list, delete); its Questions Inbox                                                                                                                                                              | the department's head and knowledge lead, admin                                          |
| `/api/departments/agents/available`, `…/agent/chat`, `…/agent/conversations`, `…/agent/feedback` | asking department agents (answers streamed, with cited passages), conversations, feedback                                                                                                                                                                                        | the agent's audience (see below); conversations: their owner                             |
| `/api/departments/:departmentId/board`, `/task-leads`, `/sprints`, `/tasks`                      | the department's task board: sprints, tasks, comments, team leads, team work                                                                                                                                                                                                     | the department's people (leads: head, named task leads, admin)                           |
| `/api/notifications`                                                                             | in-app notifications: list, mark read                                                                                                                                                                                                                                            | signed in (each sees only theirs)                                                        |
| `/api/knowledge-bases`                                                                           | the knowledge bases this user manages, with agent status and document counts (read only)                                                                                                                                                                                         | signed in (each sees only theirs)                                                        |
| `/api/people`, `/api/invitations`                                                                | onboarding by email invitation                                                                                                                                                                                                                                                   | HR, admin / public token                                                                 |
| `/api/hr/onboarding`                                                                             | offers: CTC structure, offer letter preview, drafts reviewed before they are sent, dispatch with a locked letter and a 48-hour activation link                                                                                                                                   | HR, admin                                                                                |
| `/api/offices`                                                                                   | offices: location, time zone, shift, weekly offs                                                                                                                                                                                                                                 | HR, admin                                                                                |
| `/api/employees`                                                                                 | current employees for pickers (invited people included); base office assignment; bulk CSV import; annual CTC (`/compensation`)                                                                                                                                                   | HR, admin (annual CTC: `manage_compensation`)                                            |
| `/api/work-calendar`                                                                             | holidays and the day-by-day calendar                                                                                                                                                                                                                                             | HR, admin edit / employees read their office                                             |
| `/api/leave`                                                                                     | leave settings and types, balances, ledger, adjustments, encashments, leave job; leave requests, approvals, payroll export                                                                                                                                                       | HR, admin manage / employees their own / reporting managers decide their team's requests |
| `/api/nsk-bot`                                                                                   | the NSK assistant: sessions (list, open, delete, resume), turns with cited sources, suggestions and action cards; offboarding (settlement preview, start, cases, IT checklist, document downloads); web research through its tools                                               | everyone with `use_nsk_assistant` (every role); sessions: their owner                    |
| `/api/tax`                                                                                       | the Form 16 portal: eligible employees (annual CTC above ₹12,00,000), their CTC split and TDS, Form 16 uploads with versions; one's own Form 16 and its download                                                                                                                 | `manage_form16` (chartered accountant, admin) / `view_own_form16` (own)                  |
| `/api/insights`                                                                                  | the daily briefing: leave to approve with balances and team overlaps, task revisions, up next, reviews, overdue and due-today work, team queues                                                                                                                                  | signed in (cards follow the person's capabilities and teams)                             |
| `/api/internal`                                                                                  | calls from the AI service                                                                                                                                                                                                                                                        | internal API key                                                                         |

## Dashboard and service health

`GET /api/dashboard/overview?range=today|7d|30d` (default `today`) returns the signed-in person's
dashboard in sections. Each section is built only for the roles allowed to see it; the others are
`null` (`services/dashboardOverview.js`):

| Section    | Roles                           | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `people`   | HR, admin                       | attendance today (same counts as `/api/attendance/today`), presence now (`null` when switched off), leave requests and changes the viewer can decide, attendance corrections pending, headcount by department and joiners this month, the next 3 holidays                                                                                                                                                                                                           |
| `support`  | admin, agent                    | the queue now (waiting for an agent, assigned to you, with agents, with the AI); over the conversations opened in the range: share handled by the AI alone, escalation share, average first response, share within the target (`DASHBOARD_SETTINGS.FIRST_RESPONSE_TARGET_MS`, 60 s), median AI reply time; the change from the same stretch of the previous period; AI and agent replies per local hour (today) or day; the newest conversations the viewer may see |
| `accounts` | admin                           | accounts per role, new in the last 7 days, unconfirmed                                                                                                                                                                                                                                                                                                                                                                                                              |
| `me`       | anyone with an employee profile | today's attendance and punch, leave balances, pending leave requests, latest payslip, next holiday                                                                                                                                                                                                                                                                                                                                                                  |

- **Ranges are in the company's time zone** (`services/dashboardRange.js`): "today" starts at the
  company's midnight even while the server's UTC date is still yesterday, and the chart groups
  replies by local hour or day.
- **Nothing is estimated.** A figure with nothing to measure is `null`; shares are fractions 0..1,
  durations whole milliseconds. AI replies are `ai_supervisor` and `ai_worker` messages, agent
  replies `human_agent`.

`GET /api/system/health` (admins only) checks the AI service (`/health` within 2 s; 503 means
degraded), email (an SMTP check, reused for 5 minutes), the database (ping) and the cache (Redis ping
or in-memory). Each is `operational`, `degraded`, `down` or `not_configured`, with its response
time; `overall` is down when the database is. Only states and timings are returned, never hosts,
addresses or error texts.

## Attendance analytics

`GET /api/attendance/analytics?month=YYYY-MM&departmentId=<id>` (services/attendanceAnalytics.js) covers
the same people as the Today board: HR and administrators see everyone (or one department), a team
lead their direct reports, anyone else gets 403 `ANALYTICS_FORBIDDEN`. Without `month`, the company's
current month; a later month is refused (`ANALYTICS_MONTH_AHEAD`).

| Field         | What it holds                                                                                                                                                                                                                                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `people`      | each person's days of the month (`on_time`, `late` (half days included), `leave`, `absent`, `holiday`, `weekly_off`, `not_joined`, `upcoming`), judged by their office's calendar and approved leave; `expectedDays`, `presentDays`, `lateDays` and `completion` (present ÷ expected; `null` without a base office) |
| `departments` | the same sums per department, with headcount                                                                                                                                                                                                                                                                        |
| `arrivals`    | punch-in times over the last `ATTENDANCE_ANALYTICS.ARRIVAL_DAYS` days, in office time, counted per `ARRIVAL_SLOT_MINUTES` slot and day (busy slots only), with each day's median                                                                                                                                    |

Expected days are working days from joining to today (today only once punched in), less approved
leave (a half day counts half). A working day with a punch counts present up to what was expected of
it; a half-day leave without a punch is the other half missed (`absent`).

## Signup, email confirmation and password reset

Signing up creates an **unverified** account and emails a 6-digit code and a confirmation link; the
account cannot sign in until one of them is used (`services/accountEmailFlows.js`,
`controllers/accountEmailController.js`).

| Endpoint                                                                                                                                         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /api/auth/signup` `{ firstName, lastName, email, phoneCountry, phoneNumber, dateOfBirth, gender, password, confirmPassword, acceptTerms }` | 202 "check your email" with `resendAfterSeconds` and `codeDigits`; no session yet. The phone is checked for the picked country (`phoneCountry`, e.g. `IN`; India when left out) with libphonenumber-js and stored in E.164 (not verified yet). `dateOfBirth` is `YYYY-MM-DD`, at least 18 years ago; `gender` is one of the published choices. Both are checked and stored when sent, and become required with `SIGNUP_PROFILE_SETTINGS.BIRTH_DATE_AND_GENDER_REQUIRED`. The terms version and time agreed to are stored too |
| `POST /api/auth/verify-email` `{ token }` or `{ email, code }`                                                                                   | confirms the email and signs in (200, with the session)                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `POST /api/auth/verify-email/resend` `{ email }`                                                                                                 | a new code and link                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/auth/login` `{ email, password, rememberDevice }`                                                                                     | signs in; with `rememberDevice` the cookies last `REMEMBERED_SESSION_DAYS` (default 30), otherwise they end with the browser                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST /api/auth/password/forgot` `{ email }`                                                                                                     | a reset email with a 6-digit code and a link, for an active account (a confirmation email for an unverified one); answers with `linkValidMinutes`                                                                                                                                                                                                                                                                                                                                                                            |
| `GET /api/auth/password/reset/:token`                                                                                                            | whether a reset link still works, and until when                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `POST /api/auth/password/reset` `{ token, password, confirmPassword }` or `{ email, code, password, confirmPassword }`                           | new password, with the emailed link or code; every session ends; the owner is emailed                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `GET /api/auth/password-policy`                                                                                                                  | the password rules (each check's label and pattern) and the strength meter's levels, so screens show the server's own rules                                                                                                                                                                                                                                                                                                                                                                                                  |
| `GET /api/auth/options`                                                                                                                          | `rememberedSessionDays`, `verificationCodeDigits` (confirmation and reset codes), `passwordResetLinkMinutes`; for signup `birthDateAndGenderRequired`, `minimumSignupAgeYears`, `genders` (`{ value, label }` in order), `defaultPhoneCountry` and `phoneCountries` (`{ code, name, callingCode }` by name)                                                                                                                                                                                                                  |

The signed-out screens also read `GET /api/company/branding`, which includes the company's
`supportEmail`, `termsUrl`, `privacyUrl` and `websiteUrl` ("Back to Home"), all set by the admin. The invitation preview
(`GET /api/invitations/:token`) names the inviter and the employee ID, and accepting it takes
`{ password, confirmPassword, acceptTerms }`. Every password form's repeat is checked on the server
(`PASSWORDS_DO_NOT_MATCH`).

- **Messages come from the server.** Every answer carries a `message` from `constants/messages.js`,
  and errors a stable `code`: `EMAIL_NOT_VERIFIED` (403 at login, right password only),
  `VERIFICATION_LINK_INVALID` / `VERIFICATION_CODE_INVALID` / `RESET_LINK_INVALID` / `RESET_CODE_INVALID` (400), `EMAIL_COOLDOWN` (429, with
  `Retry-After` and `error.context.retryAfterSeconds`), `EMAIL_UNAVAILABLE` (503, no SMTP).
  Screens show these texts; they do not write their own.
- **Links** are 32 random bytes; only their SHA-256 is stored (`models/AccountToken.js`). A link works
  once, expires (confirmation 24 h, reset 15 minutes: `ACCOUNT_EMAIL_SETTINGS`), and issuing one revokes
  the account's earlier ones, so only the newest works.
- **Codes** are stored as an HMAC keyed from `JWT_SECRET`, never in plain text. A code and the link
  of the same email are **one record**: using either one uses up the other at once, they expire
  together, the fifth wrong code cancels both, and asking for a new email replaces both. This holds
  for confirmation and for password reset alike.
- **Nothing reveals which emails are registered.** Signup, resend and forgot answer alike for every
  address; signing up with a registered one emails its owner instead.
- **Unconfirmed accounts can be taken over** by a new signup (its earlier links are revoked first)
  or by HR's invitation, so whoever types an address first cannot lock its owner out. The configured
  first administrator (`BOOTSTRAP_ADMIN_EMAIL`) confirms like everyone else. Accepting an invitation
  confirms the address.
- **Rate limits:** one account email per address per minute of each kind (`models/EmailCooldown.js`,
  stored in MongoDB, claimed for every address alike), plus per-IP budgets keyed on `req.ip`
  (X-Forwarded-For is trusted for exactly `TRUST_PROXY_HOPS` proxies).
- Accounts that existed before confirmation was required count as confirmed (startup migration).

## Onboarding: invitations and bulk import

Inviting someone (one at a time, or by CSV) creates their account and profile at once
(`services/employeeProvisioning.js`): the account is `invited` (no password, cannot sign in) and the
profile gets an employee ID from the company's short code (`NSK0001`, never reused). The emailed
link lets the person choose a password, which makes the account `active`. Each account keeps a
personal email (where invitations go, and the sign-in email for now) and, when the company has a
mail domain, a reserved company address (`firstname.lastname@domain`, numbered when taken).
Revoking an invitation disables the account; inviting the person again reuses it and their ID.

Bulk import (`/api/employees/bulk-upload`):

1. Upload a CSV (template: [docs/employee-import-template.csv](../docs/employee-import-template.csv);
   at most 2 MB and 5,000 rows). Every row is checked and nothing is created: emails, duplicates,
   roles the uploader may give, joining dates (YYYY-MM-DD), departments (unknown codes are created
   by the import), managers (a current employee, or a row in the same file), offices.
2. Start it (`POST /:jobId/confirm`). It runs in the background, managers before their teams, through
   the same path as a single invitation. With `REDIS_URL` it runs on a BullMQ queue (any instance's
   worker); without, in the backend process. Its state is in MongoDB either way, so a restart
   resumes it without creating anyone twice. Emails are paced by `IMPORT_EMAILS_PER_MINUTE`.
3. Poll `GET /:jobId` for progress; `GET /:jobId/results` gives every row's outcome, with the
   activation links that could not be emailed (stored encrypted until then, `utils/secretBox.js`).

Columns (case, spaces and hyphens do not matter): `name`, `personal_email`, `department_code`,
`designation`, `date_of_joining` are required; `company_email`, `department_name` (for a new
department), `role` (employee, agent; an admin also hr, finance, it_admin), `manager_email`,
`work_type` (Onsite, Hybrid, Remote), `employment_status` (Probation, Active), `office_code`,
`job_level` (a value or label, e.g. `cto` or "Team Lead"; Individual Contributor when empty) and
`employment_type` (full_time, contractor, intern; full-time when empty) are optional.

## Onboarding offers: CTC structure and offer letters

HR prepares an offer, reviews it, and only then sends it (`/api/hr/onboarding`,
`services/onboardingService.js`). Nothing reaches the candidate until a person presses dispatch.

| Endpoint                                                                      | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET` / `PATCH /settings`                                                     | the compensation policy (Basic share, HRA rates by city, PF on full Basic, gratuity in CTC), the offer form's `choices` (professional tax states, tax regimes and genders with their labels, and the limits), and offer terms (probation, notice, weekly hours, shift timings, offer validity, signatory, extra clauses, the confidentiality, IP assignment, non-solicitation (with its months) and background verification clauses, the stock option note, the joining checklist); changes take `version`. The policy needs `manage_compensation` (admin, HR, finance), the terms `manage_offers` (admin, HR) |
| `POST /calculate`                                                             | the salary structure for an offer (`annualCtc`, optional `variablePayAnnual`, `esopUnits`, `components` `{ basicAnnual, hraAnnual, specialAllowanceAnnual }`, `terms` `{ probationMonths, noticePeriodDays, offerValidUntil }`); with `includePreview`, a watermarked, unlocked letter (base64). Saves nothing                                                                                                                                                                                                                                                                                                 |
| `POST /create-draft`                                                          | saves the offer for review (`PENDING_REVIEW`) with the structure as calculated, and its terms: the settings' probation and notice unless HR set others, and its deadline (null: the settings' validity from the day it is sent)                                                                                                                                                                                                                                                                                                                                                                                |
| `GET /drafts?status=`, `GET` / `PATCH /drafts/:id`, `POST /drafts/:id/cancel` | list, read, change while waiting for review, cancel (`version` required); each with its `lifecycle` (below) and `acceptedAt`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `POST /drafts/:id/dispatch`                                                   | recalculates and refuses (`DRAFT_FIGURES_CHANGED`) if the figures moved since review, refuses an offer whose deadline has passed (`OFFER_EXPIRED`), then creates the employee, renders the final letter, locks it and emails it with an activation link that works until the end of the deadline day (company time zone). 200 when sent; 202 when the employee exists but the email failed (dispatch again to resend)                                                                                                                                                                                          |
| `POST /drafts/import` (multipart, field `file`)                               | offers from a CSV (at most `IMPORT_MAX_ROWS`): every row a draft waiting for review, worked out exactly as `create-draft` would (201); nobody is invited and nothing is sent. When any row has a problem, nothing is created and every problem is returned (400, `details` of `{ line, field, message }`, the field being the column)                                                                                                                                                                                                                                                                          |
| `POST /drafts/bulk-send` `{ draftIds }`                                       | sends 1 to `BULK_SEND_MAX` chosen drafts one by one, each as `dispatch` would (the same rules: one claim, reviewed figures, signatory, deadline); 200 with every draft's outcome (`sent`, `email_failed`, `refused` with the code and message a single send gives) and the counts                                                                                                                                                                                                                                                                                                                              |

- **Offer CSV columns** (case, spaces and hyphens do not matter; `services/offerImport.js`):
  `name`, `personal_email`, `department_code` (an active department), `designation`,
  `date_of_joining` (or `joining_date`), `date_of_birth`, `ctc` (`annual_ctc`), `work_city` and
  `professional_tax_state` (KA, MH, NONE) are required; `company_email`, `role`, `manager_email` (a
  current employee), `work_type`, `employment_status`, `job_level`, `employment_type`, `gender`,
  `tax_regime`, `fixed_base` (Basic), `hra`, `special_allowance`, `variable_pay`, `esop_units`,
  `probation_months`, `notice_period_days` and `offer_valid_until` are optional. Amounts may be written
  "25,00,000" or "₹ 25,00,000". A row is refused for anything a single offer is refused for (with the
  same words, such as a split that does not add up), and for the same email twice in the file, an
  email that already has an account or an offer not yet settled, or a role the importer may not give.
- **The letter** follows the formal Indian offer-cum-appointment format, each section starting a page
  (Annexure B usually runs over two):
  - **Offer letter:** the letterhead (legal name, registered office, logo), the reference number
    (`<short code>/HR/OL/<year>/<end of the draft id>`, none on a preview of an unsaved offer) and
    date, and the addressee. Then the offer: designation, department and manager, the CTC in figures
    and in words (`utils/rupeesInWords.js`), work location, date of joining, and how and by when to
    accept. It ends with both signature blocks, the authorised signatory left and the candidate right.
  - **Annexure A, details of compensation:** a ruled monthly and annual table grouped into earnings,
    employer contributions, CTC and estimated deductions, with the net take-home, then the stock
    options.
  - **Annexure B, standard terms and conditions:** place of work, background verification,
    probation, working hours, leave (from the active leave types), notice and separation,
    confidentiality, IP, non-solicitation, further terms and company policies.
  - **Annexure C:** the numbered documents to submit on joining, and the declaration and acceptance
    with both signature blocks.

  Every page footer carries the legal name, registered office, `COMPANY_CIN`, `COMPANY_GSTIN`, and
  the website and support email from the company settings (whichever are set), plus "Page n of N".
  The logo is `COMPANY_LOGO_FILE` (default: the bundled NSK logo, `assets/brand/company-logo.png`),
  read once at startup and embedded, so the letter loads nothing from outside. Tables, terms and
  signature blocks never split across pages. The clause and checklist texts are settings with plain
  defaults (`ONBOARDING_SETTINGS.DEFAULT_OFFER_TERMS`) that a company should have its counsel review.

- **Variable pay and a split HR sets:** `annualCtc` is the total; `variablePayAnnual` (at most
  `VARIABLE_PAY_MAX_BASIS_POINTS` of it) is set aside, and the rest, the fixed CTC, is split. HR may
  set Basic and HRA; Special allowance stays the balancing figure, so a split that cannot add up is
  refused (`SPLIT_EXCEEDS_GROSS`, or `SPLIT_DOES_NOT_ADD_UP` naming the special allowance it would
  be when HR stated another). Stock options are shown, not counted in the CTC.
- **Lifecycle**, worked out from the draft and its invitation (never stored): `INVITED` (prepared,
  not sent) → `OFFER_SENT` → `ACCEPTED` (the candidate activated their account from the offer
  email: that is how an offer is accepted) → `PROBATION` (from the joining date, for the offer's
  probation months) → `JOINED`; `WITHDRAWN` when the draft was cancelled or the invitation revoked.
- **The structure is deterministic** (`services/ctcStructure.js`), in whole rupees: Basic, HRA (by
  default 50 % in the eight cities of `HRA_FIFTY_PERCENT_CITIES`, 40 % elsewhere; both rates are
  settings), special allowance, employer PF
  (12 % up to the wage ceiling in force on the joining date), employer ESI when covered, optional
  gratuity (15/26 of a month's Basic per year), and the employee's PF, ESI, professional tax (by
  state) and income tax from the same engine as payslips (`utils/payrollCalculator.js`). Each
  figure is `{ annual, monthly, annualRemainder }`: 12 × monthly + remainder is exactly the annual
  figure. Pinned bands and 500 random CTCs are checked in `tests/unit/ctcStructure.test.js`.
- **Final letters are locked** with the candidate's date of birth as `DDMMYYYY` (AES-256 with qpdf,
  `services/pdfProtection.js`); they can be printed, not edited or copied from. Previews are never
  locked and carry `DRAFT – NOT AN OFFER`.
- **One dispatch at a time:** a draft is claimed atomically, so two clicks cannot send two offers.
  An offer cannot be sent without a signatory in the settings (`SIGNATORY_MISSING`).
- **Requirements:** a Chromium (`PDF_BROWSER_EXECUTABLE_PATH` or `PDF_BROWSER_CHANNEL`) and qpdf
  (`QPDF_PATH`, default `qpdf` on the PATH); without them previews and dispatch answer
  `PDF_UNAVAILABLE` (503). The production image installs both (`WITH_PDF_BROWSER=true`, set in
  `docker-compose.prod.yml`). `node scripts/checkOfferLetterPdf.js` renders and locks a sample
  letter, checks the password and that it prints on five pages, which is how CI tests the
  production image.
- **Email:** offers go through the configured SMTP server with the letter attached; Brevo works as
  any SMTP relay (settings in `.env.example`).

## Department knowledge bases

Each department has an AI agent (models/DepartmentAgent.js) and a knowledge base of documents its
lead uploads (models/AgentDocument.js). The API is `/api/departments/:departmentId/agent`
(routes/departmentKnowledgeRoutes.js); everything behind it goes through
services/knowledge/knowledgeBaseService.js, and a test (tests/unit/knowledgeBoundary.test.js) keeps
every other module away from the file store, chunks and vectors.

| Endpoint                                                                   | What it does                                                                                                                                                                                                                                                                                                                      |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/knowledge-bases`                                                 | every knowledge base the caller may manage (all departments for an admin, inactive ones flagged; the ones a user heads or leads; none for anyone else, as an empty list): department, agent (`null` until someone opens it; this never creates one), lead, document counts by status and the last upload, and the caller's rights |
| `GET /lead-candidates?search=`                                             | who may become the lead: active accounts of the department's employees who are not terminated, the same rule a saved lead must meet; by name, at most 50 with `hasMore`; `search` matches the name or email as plain text                                                                                                         |
| `GET /settings`                                                            | the agent: name, instructions (`systemPrompt`), `ACTIVE`/`PAUSED`, lead, limits, whether the caller may change the lead, `version`. Created on first use, named "<department> Department Agent", with the department head as lead                                                                                                 |
| `PATCH /settings` `{ name?, systemPrompt?, status?, managedBy?, version }` | changes them; `managedBy` (a user id, or null) only by an admin or the head, and only to someone the lead picker offers (an active account of a current, not terminated, employee of the department)                                                                                                                              |
| `GET /documents`                                                           | the documents, newest first: name, type, size, status, the reason a document failed, chunk count, who uploaded it                                                                                                                                                                                                                 |
| `POST /documents` (multipart, field `file`)                                | 202 with the document (`UPLOADED`); it is read and indexed in the background                                                                                                                                                                                                                                                      |
| `DELETE /documents/:docId`                                                 | evicts its chunks from the index, then deletes the stored file and the record                                                                                                                                                                                                                                                     |

**Who may use it** (services/knowledge/knowledgeAccess.js): administrators in every department; the
department head (`Department.departmentHeadId`) in their own; the knowledge lead (`managedBy`) in
theirs. Everyone else gets 403 on every endpoint, HR included, and the refusal is audited. A scope
middleware (middleware/departmentKnowledgeScope.js) loads the department and these rights once;
handlers act only on that department, so a document of another department is "not found". An
inactive department answers 409.

**Uploads** (at most 10 MB; `KNOWLEDGE_BASE_SETTINGS` in constants/validation.js holds every limit):

- The type comes from the content (services/knowledge/fileTypes.js): PDF, Word (.docx, checked as a
  real Word zip, at most 50 MB unpacked), Markdown and plain text (strict UTF-8). The extension must
  agree; what the browser declared is ignored. Refusals: 415 `UNSUPPORTED_FILE_TYPE` /
  `EXTENSION_MISMATCH`, 413, 400 `EMPTY_FILE`; 409 `DUPLICATE_DOCUMENT` (same file in the
  department), `DOCUMENT_LIMIT_REACHED` (200 per department), `AGENT_PAUSED`. Nothing is stored
  for a refused upload, and a refused user's upload is never read.
- The file is kept in MongoDB GridFS (bucket `knowledgeFiles`, services/knowledge/fileStore.js) with
  its SHA-256, checked again whenever it is read.

**Processing** (services/knowledge/ingestionRunner.js), on the same durable queue as employee imports
(services/durableQueue.js: BullMQ with `REDIS_URL`, in the backend process without; a sweep every
30 s resumes waiting and abandoned documents; `QUEUE_PREFIX` gives each deployment its own queues
when several share one Redis):

1. A worker claims the document with a lease (`PROCESSING`), so it is processed once.
2. Its text is read in a separate thread, stopped after 60 s or 256 MB (pdfjs-dist, mammoth;
   services/knowledge/extractionThread.js). Encrypted and scanned PDFs are refused: there is no OCR.
3. It is split into chunks (services/knowledge/chunking.js): within one heading and one PDF page, about
   1,200 characters, never more than 1,800, overlapping the previous chunk.
4. Its old chunks are evicted and the new ones sent to the AI service's index in batches of 16, with
   `{ companyId, departmentId, agentId, documentId, accessLevel: "DEPARTMENT" }`, headings and page.
5. `READY` with the chunk count; or `FAILED` with a reason the lead can act on
   (`KNOWLEDGE_MESSAGES.PROCESSING_FAILURES`). An unreachable index is retried, 3 attempts in all.

A document deleted or taken over while it is processed ends without stray chunks. A delete while the
index is down answers 503 and leaves the document `DELETING` until it is deleted again.

## Department agents: questions, conversations and the Questions Inbox

Employees ask a department's agent; it answers from that department's documents through the
ai-service (`POST /ai/knowledge/answer`, services/agentChat/knowledgeAnswerClient.js), citing the
passages it used. What it cannot settle goes to the department's **Questions Inbox**, where the
department's head and knowledge lead answer the asker directly.

**Who may ask** (services/agentChat/agentAudience.js). Every role has `ASK_DEPARTMENT_AGENTS`; which
agents a person may ask is set per agent. `DepartmentAgent.audience` is `FOLLOW_DEPARTMENT` (the
default), `COMPANY` or `DEPARTMENT`; following the department means the whole company when the
department is a **shared service** (`Department.isSharedService`, set by HR or an admin on the
department, for HR, IT, Finance and the like) and the department's own people otherwise, sub-units
included. Askers need an employee record that has not ended (full-time, contractors and interns
alike); the department's head, its lead and administrators may always ask, to try their agent. An
agent answers only while it is active and has at least one `READY` document.

| Endpoint                                                                                                 | What it does                                                                                                                                                                                                                       |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/departments/agents/available`                                                                  | the agents this person may ask, with their audience                                                                                                                                                                                |
| `POST /api/departments/:departmentId/agent/chat`                                                         | `{ question, conversationId?, stream? }`: one question. `stream: true` answers as NDJSON: `started` (the stored question), `delta` (text as it is written), then `final` (the stored answer, which replaces the deltas) or `error` |
| `GET …/agent/conversations`, `GET …/agent/conversations/:conversationId`                                 | the person's own conversations with the agent, and one with its messages                                                                                                                                                           |
| `DELETE …/agent/conversations/:conversationId`, `DELETE …/agent/conversations`                           | delete one, or all of theirs with this agent (questions already in the inbox stay there)                                                                                                                                           |
| `POST …/agent/feedback`                                                                                  | `{ messageId, rating: UP\|DOWN, comment? }` on one of the agent's answers                                                                                                                                                          |
| `GET …/agent/questions?status=`                                                                          | the Questions Inbox (head, lead, admin), with counts by status                                                                                                                                                                     |
| `POST …/agent/questions/:questionId/answer`                                                              | `{ answer, saveAsFaq?, faqQuestion? }`: closes it, adds the reply to the asker's conversation, and tells them in the app and by email                                                                                              |
| `POST …/agent/questions/:questionId/dismiss`                                                             | closes it without an answer                                                                                                                                                                                                        |
| `POST …/agent/questions/:questionId/faq`                                                                 | `{ faqQuestion? }`: saves an answered question as an FAQ entry                                                                                                                                                                     |
| `GET /api/notifications?unread=`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all` | the person's notifications (also pushed to open sessions as `NOTIFICATION_CREATED`)                                                                                                                                                |

**Asking.** A question counts against the daily quota (`AGENT_DAILY_QUESTION_LIMIT`, default 50 per
UTC day, kept in its own counter so deleting conversations does not reset it) and the per-minute rate
limit. The recent messages of the conversation (`AGENT_CHAT_SETTINGS.HISTORY_MESSAGES`) go with it.
The answer is stored with its outcome (`ANSWERED`, `NOT_FOUND`, `REFUSED`), the cited passages as
they were (document name, headings, page, a quoted excerpt; never the whole document) and the model's
token use. When the ai-service fails, nothing of the question is kept and the quota is given back.

**Escalation.** A `NOT_FOUND` or `REFUSED` answer sends the question to the inbox at once, and the
person reads that it was sent; a thumbs-down (`DOWN`) sends it too. One question per answer. The
department's head and knowledge lead are notified in the app (administrators when the department has
neither). Answering adds the reply to the asker's conversation as a `LEAD` message and notifies them
in the app and by email. **Save as FAQ** writes the question and answer as a Markdown document
(`source: FAQ`) into the knowledge base, processed and indexed like any upload, so the agent can
answer it next time; leads see and delete it with the other documents.

**Retention.** Conversations and messages are deleted 90 days after their last message
(`AGENT_CHAT_SETTINGS.RETENTION_DAYS`, MongoDB TTL indexes); closed questions a year after they were
closed; open ones stay until handled; notifications after 90 days. Every question, deletion, rating
and inbox action is audited (categories `agent_chat` and `agent_questions`) with ids and outcomes,
never the text.

## The NSK assistant

The HR portal's assistant (`routes/nskBotRoutes.js`, `services/nskBot/`), for every role with
`use_nsk_assistant` (route check, 403 otherwise). It answers from the person's own data and the
documents they may read; what it may do follows their other capabilities.

| Endpoint                                              | What it does                                                                                            |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /api/nsk-bot/sessions`                           | their sessions, newest first, and `resume`: the latest one (within 7 days) with starter chips           |
| `GET /api/nsk-bot/sessions/:sessionId`                | one session with its messages                                                                           |
| `DELETE /api/nsk-bot/sessions/:sessionId`             | delete one, with its messages and its cached context                                                    |
| `POST /api/nsk-bot/message` `{ message, sessionId? }` | one turn: the reply with its outcome, citations, three suggestions and, when urgent, an escalation hint |

**A turn.** The daily quota (`NSK_DAILY_MESSAGE_LIMIT`, default 100 per UTC day, its own counter) and
the per-minute rate limit apply. The ai-service (`POST /ai/nsk/turn`) gets the person's name, role
label, today and time zone, the session's recent messages (cached in Redis for 6 hours, from MongoDB
on a miss), the memory of earlier sessions (the most recent and those whose title, topics or names
match the message, by a text index), the intents and tools this role may use, and a fresh **actor
token**. It classifies the message (intent `PROFILE_LOOKUP`, `OFFBOARDING_WORKFLOW`,
`ATTENDANCE_AUDIT`, `POLICY_QA`, `WEB_MARKET_RESEARCH`, `GENERAL_HELP`; sentiment `POSITIVE`,
`NEUTRAL`, `URGENT`, `FRUSTRATED`, `SENSITIVE_HR`; entities; a short topic), answers with tools, and
predicts the next three questions. Outcomes: `ANSWERED`, `CLARIFY`, `NOT_FOUND` (says what is
missing), `NOT_ALLOWED` (an intent this role may not use), `REFUSED` (an answer whose numbers or
policy could not be traced to a source is not sent). When the ai-service fails, nothing of the turn
is kept and the quota is given back.

**Tools and access.** Tools run in this backend, through `POST /api/internal/nsk/tools/:tool` (internal
API key) with the actor token: `v1.<payload>.<HMAC-SHA256>`, naming the person and their session,
valid for 120 seconds, signed with a key derived from `JWT_SECRET` (HKDF, so no new secret). On every
call the token is checked (401), the account must be active and own the session (401), the tool must
exist (404), and the role must have the tool's capability, read from the database then (403,
audited as denied). No tool takes a person as an argument. Every role has the self-service tools:
`my_attendance_today`, `my_attendance_month` (`month`, up to 12 months back), `my_leave_balances`,
`my_leave_requests` (`status`), and `knowledge_scope` (the departments whose knowledge bases the
person may read, by the department agents' audience rules; the ai-service searches only those).
Offboarding and web research have their own capabilities (below).

**People tools.** `run_people_lookup` (admin, HR, finance, IT administrator) gives the whole company;
a **department head** of any role gets the same tools for the departments they head
(`Department.departmentHeadId`, read on every call, not the units under them), and the
`PROFILE_LOOKUP` intent with them (`services/nskBot/nskAccess.js`).

- `lookup_employee_profile` (`query`: a name or part of one, an employee ID, a work email): among
  current employees in scope. One match (an employee ID always wins) gives the profile: name, employee
  ID, role, designation, department, reporting manager, joining date, employment status, work
  location type, office, shift, attendance today, leave balances, phone, salary. Several give up to 8
  candidates (name, ID, designation, department) to pick from; the AI service offers each as a card.
  None gives nothing (a head is told only their departments are searched; nothing reveals people
  elsewhere).
- `get_department_metrics` (`department`: name or code, optional for a head of one department):
  headcount, attendance today by status (and late), the active sprint with its tasks by status, open
  tasks, and pending approvals (leave requests, leave changes, attendance regularizations). Without a
  match: the departments in scope to choose from.

What a profile shows is one table, `services/nskBot/profileMasking.js`: the phone number is masked for
every role (`+••••••••••10`); salary (the latest issued payslip: gross, deductions, net, earnings) is
read and shown only for roles with `manage_compensation` (admin, HR, finance), and replaced by a
note for everyone else; fields not in the table (personal email, date of birth, bank, identity, device
and location data) are never read. Every people tool call is audited (`nsk_bot.nsk_people_lookup`)
with the person it acted for, their role and session, the employees or department read and the
fields shown, never the values.

**Offboarding.** "Rahul is leaving" is the `OFFBOARDING_WORKFLOW` intent, open to `run_offboarding`
(admin, HR). Its tool, `find_offboarding_employee`, finds the person among everyone still employed
(as the people lookup does: an employee ID wins; several matches become "Offboard {name} ({ID})"
cards). One match answers with action cards: **Start offboarding package** (unless it has started)
and **View profile first**, and `confirm_prompt` ("Did you mean: Start offboarding for {name}
({ID})?"), which the reply opens with. When the backend keeps a Start card, the reply's first chip is
**Yes, start offboarding for {name}**: it carries the card's `actionKind` and `employeeId`, so the
drawer opens the same form.

**Misspelled names.** When no name matches exactly, both people tools fall back to the closest
spellings (`utils/fuzzyNames.js`: edit distance with swapped letters; 1 edit for words of up to 4
letters, 2 up to 8, 3 beyond; only the closest names kept), among people whose name has a word
starting with the same three letters (`NSK_BOT_SETTINGS.FUZZY_PREFIX_CHARS`), still within the
person's scope. Such matches are marked `approximate` with a note. A profile lookup then offers them
as candidates to confirm and never shows the profile straight away. `find_offboarding_employee`
gives the cards and the "Did you mean" line, so nothing starts until HR confirms.

**Type-ahead.** `GET /api/nsk-bot/sessions` also returns `promptHelpers`: the sentence starters
(`NSK_BOT_MESSAGES.PROMPT_HELPERS`: label, fill text, keywords) for the intents this person may use. The ai-service proposes cards. The backend keeps only kinds the person may
use (`NSK_ACTION_CAPABILITIES`), for someone still employed, with Start only before offboarding has
started, and writes the labels itself. The card opens the preview below.

| Route (under `/api/nsk-bot`)          | Who                                                 | What                                                                                                                                                                                                                                                                                 |
| ------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /offboarding/preview`           | `run_offboarding`                                   | `{ employeeId, separation: { kind, noticeDate, lastWorkingDay, reason? }, adjustments?, version? }`. Computes the settlement and saves it as the person's draft case; previewing again replaces it (409 if `version` is stale). Returns the figures, the banner, notes and blockers. |
| `POST /offboarding/execute`           | `run_offboarding`                                   | `{ caseId, version }`. Recomputes the settlement and refuses figures that changed since the preview (409 `PREVIEW_OUT_OF_DATE`) or still need input (422). Then 202: status Notice, documents queued. On a failed case, generates the documents again.                               |
| `GET /offboarding/cases[/:caseId]`    | `view_final_settlement` (admin, HR, finance)        | Cases with their settlement, progress and documents (each marked downloadable or not for this role). Read-only.                                                                                                                                                                      |
| `DELETE /offboarding/cases/:caseId`   | `run_offboarding`                                   | `?version=`. Cancels a draft.                                                                                                                                                                                                                                                        |
| `GET /offboarding/it-checklist`       | `view_it_offboarding` (admin, HR, IT administrator) | Everyone serving notice, their last working day, days left and work email, with the access to revoke on that day. No pay figures.                                                                                                                                                    |
| `GET /artifacts/:artifactId/download` | the document's roles                                | A 60-second S3 link. Relieving letter and audit: `run_offboarding`. Settlement statement: `run_offboarding` or `view_final_settlement`. Every download is audited, allowed or refused.                                                                                               |

The settlement is a pure calculator, `utils/payroll/finalSettlement.js`, with the rules in
`FINAL_SETTLEMENT_RULES` (`utils/payroll/rules.js`):

- **Salary.** It starts from the latest issued payslip (gross; Basic + DA; provident fund, ESI,
  professional tax). Without a payslip it uses the accepted offer's structure (the dispatched draft
  that created the account). HR may enter it instead. Notice period: the accepted offer's, else the
  onboarding settings'. Encashable days: the available balance of every encashable leave type.
- **Final month.** Gross ÷ calendar days × days from the 1st (or joining day) to the last working day.
  It is 0 when that month's payslip was already issued; HR may set the days.
- **Leave encashment.** Basic ÷ 26 × encashable days.
- **Gratuity.** 15 ÷ 26 × Basic × completed years, from 5 completed years (1 for fixed-term, which HR
  marks), at most ₹20 lakh. A final part year of more than six months counts as a full year
  (Payment of Gratuity Act, s.4(2)), so 4 years and 7 months qualifies as 5; fixed-term needs one
  whole year first.
- **Notice shortfall.** Gross ÷ 30 × the notice days not served, editable or waivable.
- **Statutory deductions.** Provident fund and ESI are prorated to the salary days; professional tax
  is taken whole.
- **TDS.** The FY 2026-27 tax engine on the year's issued payslips plus the taxable settlement, under
  the person's regime, less TDS already deducted, never below zero. Gratuity is exempt to ₹20 lakh and
  encashment to ₹25 lakh. HR may override it; outside the engine's year they must (422
  `TDS_REQUIRED`).
- **HR's own lines.** Other earnings (taxable or not) and other deductions. A negative net is shown as
  recoverable.
- **Due date.** Every preview and statement carries the date payment is due: 2 working days after the
  last working day (Code on Wages, 2019, s.17(2)), counted on the person's office calendar.

Execute is one conditional update (status still draft at the reviewed version). It records the
previous status and moves the person to Notice; the account stays active for IT to revoke on the last
working day. The documents are then generated on the shared durable queue
(`services/nskBot/offboarding/offboardingQueue.js`: BullMQ with Redis, in-process without), claimed
with a lease, and resumed where a run stopped. Each step is pushed over Socket.IO
(`OFFBOARDING_PROGRESS`) to the person who started it. After 3 failed attempts the case is `FAILED`
with an error code. The documents:

1. **Relieving and experience letter (PDF).** On the letterhead (`COMPANY_LEGAL_NAME`,
   `COMPANY_REGISTERED_ADDRESS`, brand colour), dated the last working day, worded per separation,
   signed by the onboarding settings' signatory.
2. **Full and final settlement statement (PDF).** The person and their service, the due-date banner,
   earnings, deductions, net payable or recoverable, how each figure was worked out, and signature
   blocks for HR, the signatory and the employee.
3. **Attendance and leave audit (.xlsx, exceljs).** The 3 months to the last working day (or today).
   - `Summary`: totals.
   - `Daily Attendance Log`: every day with status, punches in office time, hours, mode, lateness,
     regularization, and the approved or pending leave with full or half day and reason.
   - `Leave Breakdown`: every leave day whatever became of the request, with type, full or half day,
     days charged, status, reason, range, applied and decided dates; sandwich days are marked.

They are stored in the `OFFBOARDING_S3_*` bucket under `company-offboarding/<caseId>/` (ids only,
server-side encryption, SHA-256 recorded). The upload and download code is shared with payslips
(`utils/s3ObjectStore.js`). Without that bucket or a PDF browser, previews still work and execute
answers 503. Every change and download is audited (category `offboarding`) with ids, never figures.

**Web research.** `run_web_research` (admin, HR, finance, IT administrator) gives NSK three live
tools; everyone else gets `WEB_MARKET_RESEARCH` answers from approved cached pages only
(`services/webResearch/`, `services/nskBot/webTools.js`):

- `web_search` (`query`): results from the company's own SearXNG (`SEARXNG_URL`, self-hosted in the
  compose stack, `deploy/searxng/settings.yml`). Blocked domains and non-http results are left out.
- `fetch_web_page` (`url`): one page, read by the SSRF-safe fetcher and kept as external knowledge:
  - **URL:** http or https only; no user name or password; ports 80 and 443 (`WEB_FETCH_ALLOWED_PORTS`).
  - **Admin's lists:** the host is checked against them (below).
  - **DNS first:** the name is resolved before connecting, and the page is refused if any address is
    private, loopback, link-local (cloud metadata), carrier-grade NAT, reserved, multicast, or an IPv6
    form carrying one of those (mapped, NAT64, 6to4, Teredo).
  - **Pinned connection:** the request goes to the address that was checked (no DNS rebinding).
  - **Redirects:** at most 5, each checked again.
  - **Limits:** 10 seconds for the whole fetch, 2 MB, HTML or plain text only.
  - **Extraction:** Mozilla Readability, then chunked like knowledge base documents and indexed in
    the ai-service's `external_knowledge` collection with its URL, fetch date and expiry
    (`EXTERNAL_KNOWLEDGE_TTL_DAYS`, default 7).
  - **Cache:** a page read again before it expires is answered from the cache. If the index is down,
    the page is still answered once.
- `get_stock_quote` (`symbol`, `exchange` NSE or BSE): Alpha Vantage's end-of-day quote
  (`ALPHA_VANTAGE_API_KEY`). Without a key, when its free daily limit is used up, or when it has no data
  for the symbol, it falls back to web search snippets with a note that they are unverified. The
  provider is an interface, so another market data source can be added.
- `external_knowledge_scope`: tells the ai-service which cached pages it may search for this person.

**The admin's lists** (`/api/web-research`, `manage_company_settings`: admin, IT administrator):

| Route                 | What                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------- |
| `GET /settings`       | The lists and the unlisted-domains switch.                                            |
| `PUT /settings`       | `{ allowedDomains, blockedDomains, allowUnlistedDomains, version }` (409 when stale). |
| `GET /sources`        | The cached pages, newest first.                                                       |
| `DELETE /sources/:id` | Removes a cached page, record and chunks.                                             |

- **Allowlist:** pages from these domains are approved, cached for everyone.
- **Blocklist:** never read; saving removes the cached pages of a newly blocked domain.
- **Other domains:** read only for people with live research, and cached for them only. Turning off
  `allowUnlistedDomains` closes them.
- **Matching:** an entry covers its subdomains; an IP address entry covers that address only.
- **Approval** follows the allowlist when it changes, in the record and the index.

**Access, limits and audits.** Each person has daily limits (`WEB_FETCH_DAILY_LIMIT` 40,
`WEB_SEARCH_DAILY_LIMIT` 60, `STOCK_QUOTE_DAILY_LIMIT` 20; 429 over them). A web citation is kept only
when the page is still cached and either approved or cited for someone with live research; it shows
the page's URL and fetch date. Every live call is audited (`nsk_bot.nsk_web_research`) with the
domain, the query length or the symbol, never a query's text or a page's content. An hourly job
removes expired pages with their chunks.

`WEB_FETCH_ALLOWED_PRIVATE_CIDRS` lets a deployment reach chosen private ranges (an intranet).
Loopback, link-local, "this network" and multicast are refused in it in production.

**Citations.** Each reply's sources are checked before they are stored: a document must belong to a
knowledge base the person may read (named, with its page), an earlier session must be one of the
memories sent (labelled with its title and date), and tool reads keep the tool's label ("Your leave
balances, 2026-04-01 to 2027-03-31"). Anything else is dropped. Suggestions outside the person's
intents are dropped too.

**Memory and retention.** A session keeps its last 8 topics and 12 names (people, dates, departments,
tickers) and its last suggestions, which are offered again as starter chips when it is resumed.
Sessions and messages are deleted 90 days after their last message (`NSK_BOT_SETTINGS.RETENTION_DAYS`,
MongoDB TTL indexes). Every turn and deletion is audited (category `nsk_bot`) with the session, the
intent, the sentiment, the outcome and the tools used, never the text.

## Form 16 portal

A chartered accountant (role `ca`, given only by an admin in Users & roles) works in the Form 16
portal and nowhere else: their only capability is `manage_form16`, which admins also have. Every
other role has `use_employee_workspace` (attendance, presence, leave, payroll, analytics, OKRs,
vault, work calendar, dashboard) and `view_own_form16`; those routes refuse a CA (403).

**Who is in it.** Employees whose annual CTC (`EmployeeProfile.compensation.annualCtc`) is strictly
above `FORM16_SETTINGS.CTC_THRESHOLD` (₹12,00,000). The filter is part of every query
(`services/tax/form16Eligibility.js`), so anyone at or below it never appears in a CA's list,
counts or search, and any CA request naming them answers 404, as does a request for someone else's
Form 16. This is the company's rule for the portal; the law asks for a Form 16 wherever tax was
deducted at source.

**Annual CTC.** Set when an offer is sent (the person it creates gets the offer's CTC), filled once
for offers sent before the field existed (`migrations/addEmployeeCompensation.js`), and editable by
`manage_compensation` (`PUT /api/employees/:employeeId/compensation`). No CTC means not eligible.

**Endpoints** (`routes/taxRoutes.js`): `GET /years` (the current financial year and the one
before, in the company's time zone); `GET /ca/employees?fy=&search=&status=` (counts: eligible,
uploaded, pending; the employees with their active Form 16); `GET /ca/employees/:employeeId?fy=`
(CTC and its split from the sent offer while the CTC is still the offer's, the year's payslip TDS by
month, Form 16 history); `POST /ca/employees/:employeeId/form16` (multipart: the PDF, at most 10 MB
and starting with `%PDF-`, `financialYear`, `partType` CONSOLIDATED, PART_A or PART_B, and an
optional `computationSummary` JSON); `GET /my-form16?fy=` (`{ eligible, documents }`);
`GET /form16/:documentId/download` (a 60-second link for the owner or `manage_form16`).

**Versions.** One active Form 16 per employee, year and part (`models/Form16Record.js`). A new
upload marks the active one SUPERSEDED (`supersededAt`, `supersededBy`) and becomes version n+1;
two uploads at the same moment cannot both win (409), and the loser's PDF is removed. Files go to
the `TAX_DOCS_S3_*` bucket under `company-tax-docs/form16/<FY>/<employeeId>/<recordId>.pdf` with
server-side encryption and their SHA-256. Uploads and downloads are audited (category `form16`,
actions `FORM16_UPLOADED`, `FORM16_DOWNLOADED`) with ids only.

## Daily briefing

`GET /api/insights/daily-briefing` (any signed-in person; `services/insights/`) returns what needs them
today as cards, from deterministic queries only (no model writes any figure), urgent first:

| Card                                   | For                                         | What it says                                                                                                                                                                  |
| -------------------------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TASK_REVISION` (urgent)               | the assignee                                | a lead asked for changes, with the note                                                                                                                                       |
| `LEAVE_APPROVAL` (high; urgent > 48 h) | whoever may decide it (manager, HR, admins) | dates, days, type; the balance left in that type and days taken this year; teammates (same manager, else same department) off over the same dates as `Naren: 25 Dec – 30 Dec` |
| `TASK_REVIEW` (high)                   | the board's leads                           | who submitted which task, and the next task they moved on to                                                                                                                  |
| `TASK_UP_NEXT` (high)                  | the assignee                                | a To do task whose predecessor is in review or done: start it now                                                                                                             |
| `TASK_OVERDUE` (high)                  | the assignee                                | due before today (tasks without a due date never are)                                                                                                                         |
| `TASK_DUE_TODAY`                       | the assignee                                | due today, or High/Urgent and not yet past due                                                                                                                                |
| operations counts                      | by capability                               | support chats waiting for an agent, attendance corrections to review, offers to send, Form 16s missing this year                                                              |

Each card has a label, title, body, facts and actions: `APPROVE_LEAVE` / `DECLINE_LEAVE` (with the
request and the step it waits on; a decline needs a reason), `OPEN_TASK` / `REVIEW_TASK` (the task's
`/boards/:departmentId?task=<id>`), `ASK_NSK` (a prompt to put in the box) and `OPEN_PAGE`. The response
also has a `headline` ("1 revision needed · 2 overdue · 1 leave request to approve") and counts by
severity and kind, and `queues`: exact counts of what waits on the person, never capped like the cards
(`LEAVE_DECISIONS`: leave requests and changes to decide, `ATTENDANCE_CORRECTIONS`, `SUPPORT_WAITING`,
`OFFERS_PENDING`, `FORM16_PENDING`; 0 when not theirs, left out when its area failed). The web app's
My Access badges read these, so the launcher makes no requests of its own. Every text is in
`constants/messages.js` (`INSIGHT_MESSAGES`); dates are the company's (`services/companyToday.js`).

A briefing is cached per person for 60 seconds (`INSIGHT_SETTINGS.CACHE_TTL_SECONDS`). A leave request
changing (submitted, decided, cancelled, changed) clears the applicant's, their approver's and HR's
and administrators' briefings; a task changing (created, edited, submitted, reviewed) clears its
board leads', its assignee's before and after, its reporter's and the assignees of the tasks that
follow it; an attendance correction filed or decided clears its reviewers' (the employee's manager, HR
and administrators). Their open sessions get Socket.IO `INSIGHTS_CHANGED` and fetch again, so a banner never
waits for the cache to run out. A failing area (leave, tasks, operations) is logged and left out
rather than failing the briefing.

## Department task boards

Each department has a Jira-style board (services/tasks/): sprints, and tasks of type `TASK`, `BUG` or
`STORY` moving through `TODO` → `IN_PROGRESS` → `IN_REVIEW` → `DONE`, with a priority, an assignee,
story points and an order within their column. Tasks are numbered per department (`ENG-12`); a
number is never reused. Every change is recorded in the task's activity (who, which field, from and
to; text fields without their content), next to its comments.

**Who may do what** (services/tasks/boardAccess.js). The board belongs to the department's people
(employee records in the department that have not ended), and nobody else, HR included. Its **leads**
are the department's head, the **task leads** the head names (`PUT /task-leads`, people in the
department; this is how a head delegates), and administrators (`MANAGE_ALL_TASK_BOARDS`).

|                                                                    | Members                                | Leads                 |
| ------------------------------------------------------------------ | -------------------------------------- | --------------------- |
| See the board, sprints, tasks, activity                            | ✓                                      | ✓                     |
| Create tasks (members: in the backlog)                             | ✓                                      | ✓, also into a sprint |
| Change title, description, type, priority, points, assignee, order | tasks they reported or are assigned to | any task              |
| Change the status (not to Done)                                    | tasks assigned to them                 | any task              |
| Mark a task done (only from In review)                             | tasks they reported                    | any task              |
| Plan a task into or out of a sprint                                | their backlog task into the active one | ✓                     |
| Create, edit, start and complete sprints                           |                                        | ✓                     |
| Comment                                                            | ✓                                      | ✓                     |
| See the team's work (`GET /tasks/metrics`)                         |                                        | ✓                     |

Tasks are assigned only to people in the department, who are notified in the app
(`TASK_ASSIGNED`, linking to `/boards/:departmentId?task=<id>`). Sprints go `PLANNING` → `ACTIVE` →
`COMPLETED`, one active at a time (a unique index enforces it even under concurrent starts);
completing a sprint sends its unfinished tasks back to the backlog, and a completed sprint takes no
more tasks. A task reaches Done only from In review (`TASK_DONE_NEEDS_REVIEW` otherwise), and only by
a lead or its reporter (`TASK_DONE_NOT_ALLOWED`): nobody approves work they were only assigned. Tasks, sprints and the board are versioned: an edit based on an old version is refused
with `STALE_VERSION`.

**Dates, the next task, and reviews.** A task may have a `startDate` and `dueDate` (calendar dates in the
company's time zone; the due date is not before the start) and `dependsOnTaskId`, the task it follows
on the same board (`TASK_DEPENDENCY_NOT_FOUND` otherwise, `TASK_DEPENDENCY_LOOP` for itself or a loop). A
task's detail names what it follows (`dependsOn`) and what follows it (`followedBy`). Tasks from before
these fields keep them null, so they are never reported overdue. Moving a task to In review submits it
(`review.state` `SUBMITTED`) and notifies the board's leads (`TASK_REVIEW_REQUESTED`); the assignee is
free to start what follows at once. A lead decides with `POST /tasks/:taskId/review` `{ decision, note?,
version }`: `APPROVE` marks it Done without telling anyone (`APPROVED`); `REQUEST_CHANGES` needs a note,
sends it back to In progress (`CHANGES_REQUESTED`, no new column) and notifies the assignee
(`TASK_CHANGES_REQUESTED`). A lead moving it from In review to Done also approves it; taking it back out
of review without a decision clears the waiting review. `TASK_NOT_IN_REVIEW` refuses a review of a task
that is not in review.

| Endpoint                                                    | What it does                                                                                                                                                                                                                                                |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/task-boards`                                      | the boards the person can open: their department's and those they head, every active department's for an admin                                                                                                                                              |
| `GET /board`                                                | the department, the viewer's role and rights, the head, the task leads, the people tasks can go to, the active sprint, `today` (company time zone, for due dates)                                                                                           |
| `PUT /task-leads`                                           | `{ leadUserIds, version }`: the head (or an admin) names the task leads                                                                                                                                                                                     |
| `GET /sprints`, `POST /sprints`, `PATCH /sprints/:sprintId` | sprints with their progress; create `{ name, goal?, startDate, endDate }`; change fields or `status`, with `version`                                                                                                                                        |
| `GET /tasks?sprintId=&assignee=&status=`                    | `sprintId` an id or `backlog`; `assignee` an id, `me` or `unassigned`                                                                                                                                                                                       |
| `POST /tasks`                                               | `{ title, description?, taskType?, priority?, assigneeId?, storyPoints?, sprintId? }`                                                                                                                                                                       |
| `GET /tasks/:taskId`, `PATCH /tasks/:taskId`                | a task with its activity; change it `{ ...changes, version }` (status, `orderIndex`, assignee, fields)                                                                                                                                                      |
| `POST /tasks/:taskId/comments`                              | `{ body }`                                                                                                                                                                                                                                                  |
| `GET /tasks/metrics?sprintId=`                              | leads: each person's tasks by status and story points, the unassigned ones, the totals; for a sprint, its burndown (points still open at the end of each day so far, days in the company time zone); the backlog's open unassigned tasks, most urgent first |

All paths are under `/api/departments/:departmentId`; every change is audited (category `tasks`).

## Leave balances

Every leave policy is data HR edits (`models/LeaveType.js`, `models/LeaveSettings.js`); a company
with no leave types gets the India standard template (`data/leave-templates/`) on first start.

- The ledger (`models/LeaveLedgerEntry.js`) is the source of truth and is never edited; balances
  (`models/LeaveBalance.js`) are its running totals. Amounts are whole hundredths of a day.
- Unique indexes make every accrual, year-end movement and payroll reference post at most once, so
  the leave job is safe to rerun and to run on several instances.
- Debits are reserved with one conditional update, so concurrent requests can never overdraw;
  `POST /api/leave/jobs/reconcile` repairs a balance if the server stopped half way through a write.
- The leave job (`services/leaveAccrualJob.js`) runs at startup and hourly: monthly or yearly
  accruals in each employee's office time zone, then each leave year's carry forward, lapse and
  encashment once the next year has started. HR can run it on demand.

## Leave requests

Employees price a leave before asking (`POST /api/leave/requests/preview`), then submit it. The
request goes to their reporting manager, or to HR's queue when they have none; HR and admins can
decide any request except their own.

- Each leave type's policy is checked on submission: who may use it, notice, how far back a request
  may start, minimum service, half days, the most days in one go, and when a supporting document
  (a Leave_Document the employee uploads to their own document vault, such as a medical
  certificate) is needed.
- Days are priced under the employee's office calendar (`services/workingDays.js`). With the
  sandwich rule, the weekend between two approved leaves is charged to the one approved second,
  and given back if the other is cancelled or shortened (`services/leaveRequestPricing.js`).
  Operations that price or give back these charges (approving, cancelling, deciding a change)
  run one at a time per employee under a short lease (`services/leaveEmployeeLock.js`), so two
  neighbouring leaves approved at the same moment still charge the weekend exactly once.
- Submitting claims each half day (`models/LeaveDayClaim.js`, so overlapping requests are refused
  even at the same moment) and holds the days on the balance. Approval charges today's price,
  and is refused if the balance no longer covers it.
- Long leave is approved in steps: when a leave type sets `usage.hrApprovalAfterDays`, leave
  longer than that needs HR's approval after the manager's. Only the last step charges the leave;
  a decline at any step frees the days. HR may decide any step, but not two on the same request.
  A decision names its step, so one meant for a step someone has just decided is refused (409).
- Before it starts, the employee can withdraw or cancel their leave. After that they ask for a
  change (cancel it, or end it early), and the approver or HR decides.
- Without database transactions, each change locks the request with what it will write, posts
  the ledger movement under a key that can only be posted once, then commits
  (`services/leaveRequestSettlement.js`). The hourly job and `POST /api/leave/jobs/reconcile`
  finish anything a stopped server left part-way.
- The approver is emailed about new requests and change requests, and the employee about each
  decision, when SMTP is configured.
- `GET /api/leave/payroll-export?month=YYYY-MM[&changedSince=]` gives payroll each employee's
  unpaid (Loss of Pay) days in the month, and their encashments.
- The leave assistant (`POST /api/leave/assistant`) answers an employee's questions about their own
  leave through the ai-service, whose tools read `/api/internal/leave` for that employee only. It
  can propose a draft, which is checked against the leave rules here and opens the normal apply
  form; the employee sends it. The conversation stays in the browser; nothing is stored.
