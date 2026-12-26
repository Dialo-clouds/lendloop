# LendLoop

**Borrow what you need. Lend what you don't.** A shared tool shed for a neighbourhood, built as a take-home project.

Next.js (App Router), Clerk for sign-in, Convex for data and backend, n8n for notifications and reminders.

## How it fits together

```
Browser ── Clerk token ──> Convex functions ──> Convex database
                                │      ▲
      signed webhook, retried   │      │  signed HTTP calls
                                ▼      │
                              n8n workflows ──> email / Slack / Discord (a mock message for now)
```

- `convex/lib/auth.ts` holds every permission check. The pages hide buttons people can't use, but Convex makes the decision.
- `convex/tools.ts`, `loans.ts`, `users.ts` are the functions the browser can call.
- `convex/outbound.ts` sends events to n8n. `convex/http.ts` and `automation.ts` receive calls from n8n.
- `n8n/workflows/` holds the three exported workflows.

### Who can do what

| Action | Visitor | User | Admin |
|---|---|---|---|
| See names and categories of available tools | Yes | Yes | Yes |
| See full listings, ask to borrow | No | Yes | Yes |
| Edit or delete a listing | No | Own only | Own only |
| Remove any listing | No | No | Yes |
| Approve, decline, mark returned | No | Own tools only | Own tools only |
| Cancel a request | No | Own requests only | Own requests only |
| See all loans, mark a Trusted Lender | No | No | Yes |

## Run it locally

You need Node 22 or newer, a free Clerk account, and Docker for n8n. Convex can run on your computer without an account.

1. Install and start Convex. Leave it running.
   ```
   npm install
   npx convex dev
   ```
   It stops the first time and asks for `CLERK_JWT_ISSUER_DOMAIN`, which you set in step 2.
2. In the Clerk dashboard, create an application and turn on the **Convex** integration. Put the two API keys in `.env.local` (see `.env.example`), then set the Frontend API URL in Convex:
   ```
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
   ```
   Then, in Clerk under **Sessions > Customize session token**, add `given_name` next to the `aud` claim that the Convex integration put there. Without it, everyone is shown as "Neighbour":
   ```json
   { "aud": "convex", "given_name": "{{user.first_name}}" }
   ```
3. Make two different secrets with `openssl rand -hex 32` and set them in Convex:
   ```
   npx convex env set CONVEX_TO_N8N_SECRET <first secret>
   npx convex env set N8N_TO_CONVEX_SECRET <second secret>
   npx convex env set N8N_WEBHOOK_URL http://localhost:5678/webhook/lendloop-events
   ```
4. Start n8n and import the workflows:
   ```
   cd n8n
   cp .env.example .env        # then fill in N8N_ENCRYPTION_KEY
   docker compose up -d
   docker compose exec n8n n8n import:workflow --separate --input=/workflows
   ```
5. Open http://localhost:5678 and create two **Crypto** credentials with the same secrets: `LendLoop: Convex to n8n` and `LendLoop: n8n to Convex`. Open each workflow, pick the matching credential in its Crypto nodes, and publish it.
6. Start the site with `npm run dev` and open http://localhost:3000.

If Convex runs in the cloud, it can't reach `localhost`. Use n8n Cloud or a tunnel for `N8N_WEBHOOK_URL`.

**Make the first admin.** Sign in once, copy your `_id` from the `users` table (`npx convex dashboard`), then run:

```
npx convex run users:setRole '{"userId":"<id>","role":"admin"}'
```

**Checks:** `npm test`, `npm run typecheck`, `npm run build`.

## CI and deployment

GitHub Actions (`.github/workflows/ci.yml`) runs the type checks, tests, production build and a check for vulnerable packages on every push and pull request. It needs no secrets.

Deployment isn't set up, because the project isn't hosted. On Vercel, I would connect the repository, set `CONVEX_DEPLOY_KEY` and the Clerk keys there, and use `npx convex deploy --cmd "npm run build"` as the build command, so the backend and site go live together. Protecting the `main` branch would then stop anything that fails CI from being released.

## The two automations

**Request notifications.** When a request is made, answered, cancelled or returned, Convex saves a `deliveries` row and schedules the webhook in the same transaction as the change. n8n checks the signature, builds the message, confirms back to Convex and only then answers 200. If anything fails, Convex tries again up to six times over about three hours. After that, admins see it in the app with a **Try again** button.

**Overdue reminders.** Every day at 08:00 UTC, n8n asks Convex for overdue loans. For each one it *claims* today's reminder, sends it, then marks it as sent. One failing reminder doesn't stop the others. The *Run now* trigger lets you test it without waiting.

**Errors.** Any workflow that fails calls the `errors` workflow, which reports the workflow and step name to the admin page.

People see the result on each loan, for example "Reminder sent 2 days ago".

Messages are mocked: the final text is built in the *Notify (mock)* and *Remind (mock)* nodes and stays in n8n's run history. Swap those nodes for Email, Slack or Discord to send them.

## Security decisions

- **Permissions live in Convex.** Identity comes from the verified Clerk token, never from an argument. "Missing" and "not yours" give the same answer, so ids can't be probed.
- **Making an admin is an internal function,** so no browser can call it.
- **Both directions are signed** with HMAC-SHA256 over the exact bytes sent, using a different secret each way. Messages older than five minutes are refused.
- **Secrets** live in Convex environment variables and n8n's encrypted credentials. The exported workflows hold only credential names.
- **Daily limits** (20 requests, 3 per tool, 30 listings) stop one account from spamming owners or the board.
- **Security headers** stop other sites from loading LendLoop in a frame to trick people into clicking.
- **Repeats are safe.** A reminder has a unique key per loan and day, and marking it sent twice changes nothing.

## Data minimization

- The public page gets tool names and categories. Owners, descriptions and ids never leave the server.
- We store a first name from Clerk and nothing else about a person: no surname, email or phone number.
- n8n receives a first name, tool name, dates and one reference id. Its run history is deleted after three days.
- Failure reports leave out the error text, because it can contain personal data.

Sending real email needs an address. I would look it up from Clerk at the moment of sending rather than store it in Convex or put it in the webhook.

## Known limits

- Delivery is "at least once". If n8n sends a message and then can't reach Convex to confirm it, the retry can send that message again. For reminders, a claim that never finished can be taken over after ten minutes, with the same small risk.
- n8n's IF node compares signatures with a normal string comparison, not a constant-time one. Convex uses a constant-time check.
- Days are counted in UTC.
- Lists show the newest 200 items, with no paging yet. One reminder run handles up to 200 loans, and running it again continues with the rest.
- An owner can't take back an approval before the loan starts. Only the borrower can cancel it.

## What I would change for production

- Host Convex, the site and n8n properly, with n8n behind HTTPS and its editor closed to the public.
- Rate-limit the n8n webhook at the proxy, and add a full Content Security Policy.
- Let admins suspend an account. Today they can only remove its listings.
- Send real messages, with a way to opt out, and alert someone when automations fail instead of waiting for an admin to look.
- Keep an audit log of admin actions, and delete a person's data when they close their account.
- Rotate the signing secrets, accepting the old and new one for a short time.
- Add paging, and browser tests for the main journeys.

## Use of AI

I built this with an AI coding assistant (Claude), which wrote much of the code and tests.
