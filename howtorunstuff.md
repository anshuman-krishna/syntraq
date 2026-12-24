# how to run it

- [on your machine](#on-your-machine)
- [on a server](#on-a-server)
- [for your own company](#for-your-own-company)
- [the optional parts](#the-optional-parts)
- [coming from version one](#coming-from-version-one)
- [when something's wrong](#when-somethings-wrong)

## on your machine

you need node 22.12 or newer and nothing else. the database is a file that appears the first time the app starts.

```bash
npm install
npm run db:seed
npm run dev
```

then http://localhost:3000. `db:seed` adds a sample company and prints how to sign in. leave it out if you'd rather register your own.

there is no `.env` to fill in. if you want to change something, `.env.example` lists every setting.

- mails, such as invites and password links, are printed in the terminal instead of sent.
- to start over, stop the app and delete `db.sqlite`, `db.sqlite-wal` and `db.sqlite-shm`.

| command | |
| --- | --- |
| `npm run dev` | runs the app and reloads it as you edit. for another port, `NUXT_PUBLIC_APP_URL=http://localhost:3001 npm run dev -- --port 3001`, so that links in mails lead there too |
| `npm run build` | makes the real thing, in `.output` |
| `npm start` | runs what `build` made |
| `npm run db:seed` | adds the sample company, but only to a database with nobody in it |
| `npm run db:migrate` | brings the database up to date. starting the app does that too |
| `npm run reset-link -- someone@example.com` | prints a link that lets them choose a new password |
| `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` | the checks, see the [readme](README.md#tests) |

to change the schema, add the next numbered file in `server/db/migrations/` and change `server/db/schema.ts` to match. don't edit a file that has already run somewhere.

## on a server

```bash
npm ci
npm run build
npm start
```

`npm start` reads `.env` if there is one. these four need a value of your own:

| | |
| --- | --- |
| `NUXT_PUBLIC_APP_URL` | the address people type, such as `https://roster.example.com`. links in mails use it, and https in it turns on secure cookies |
| `AUTH_SECRET` | at least 32 characters, from `openssl rand -hex 32`. two-step and webhook secrets in the database are encrypted with it, so keep a copy where you keep your backups |
| `DATABASE_URL` | `file:/var/lib/syntraq/db.sqlite`, or anywhere else that is still there after an update |
| `TRUSTED_PROXIES` | how many proxies stand between people and the app, usually `1`. left at 0 behind a proxy, the whole world shares one address and so one allowance of sign-ins |

it listens on port 3000 on every interface. `PORT` and `HOST` change that. put something that does https in front of it, and don't let that hold back or time out `/api/live`, which stays open for as long as a tab does.

- it is one process with one file. of two copies side by side, neither would tell its open boards about changes made through the other, and a serverless host has no disk to keep the file on.
- `/api/health` answers `{"status":"ok"}` while the database can be read.
- to back up while it runs: `sqlite3 db.sqlite ".backup 'copy.sqlite'"`. copying only the file can miss what was saved last, because that sits in `db.sqlite-wal` for a while.
- to update: get the new code and run the same three commands. boards that are open reconnect by themselves.

## for your own company

register first. that makes you the admin, and everyone else comes in by invite, under settings, team.

- set `DEFAULT_PLAN=enterprise`. otherwise the free plan stops you at five crew and three sign-ins.
- registering stays open, so anyone who can reach the app can start a company next to yours. they can't see yours. if you don't want them there, have your proxy refuse `/api/auth/register`, and leave google and microsoft off, since those can start one too.

## the optional parts

each is off until its settings are there.

- **mail** goes out through resend: `EMAIL_PROVIDER=resend`, `EMAIL_API_KEY`, `EMAIL_FROM`. without it an invite gives you the link to pass on, and `npm run reset-link` makes one for a forgotten password.
- **google and microsoft**: an id and a secret for each, and `/api/auth/oauth/google/callback` or `/api/auth/oauth/microsoft/callback` after your address as the callback. people connect theirs under settings, account.
- **stripe**: the secret key, the two price ids, and a webhook to `/api/billing/webhook` for `customer.subscription.created`, `.updated` and `.deleted`, and its signing secret. without it nobody can pay, and every company is on `DEFAULT_PLAN`.
- **ask**: `ANTHROPIC_API_KEY`. every question costs you money and sends the next two weeks of the roster to anthropic.
- **a public demo**: `DEMO_MODE=true` puts a button on the front page that opens a copy of the sample company. each visitor gets their own, it is deleted after a day, and it can't send mail or webhooks, make keys or use ask.

## coming from version one

stop it and copy the database first: `db.sqlite`, and `db.sqlite-wal` and `db.sqlite-shm` if they are there. version one can't use the file once this version has opened it, so that copy is the only way back.

then `npm ci`, `npm run build`, `npm start`. there is no `db:push` any more. the tables change on the first start, all of them or none.

before that first start:

- **`AUTH_SECRET` needs 32 characters or more**, or it won't start. don't change it after that: codes from authenticator apps would stop working, and so would every webhook.
- `TURSO_*`, `STRIPE_PUBLISHABLE_KEY`, `ANALYTICS_ENABLED`, `LOG_LEVEL` and `REDIS_URL` aren't read and can go. `STRIPE_PRICE_PRO`, `STRIPE_PRICE_ENTERPRISE`, `TRUSTED_PROXIES` and `DEFAULT_PLAN` are new.

what people will notice:

- **everyone signs in once more.** passwords, authenticator apps, recovery codes and connected google or microsoft accounts are kept. one address gets 20 sign-ins in 15 minutes, and a two-step code counts as one, so a big office needs a few rounds.
- **every company starts on utc**, so "today" can begin at the wrong hour. admins are asked to pick a time zone on the today page.
- double bookings that version one let through are on the list next to the roster, along with short rest and long weeks. nothing is moved for you.
- each vehicle has one seat until you say otherwise, so two people on one truck count as a clash.
- new passwords need 10 characters. old ones still work.

what your other systems will notice:

- **webhooks are signed differently.** `x-webhook-signature`, a plain hmac of the body, is now `x-syntraq-signature`, which covers the time as well. [the readme](README.md#webhooks) has a function that checks it. the secrets are the same as before. the event is in `x-syntraq-event` and the delivery's id in `x-syntraq-delivery`. the body has `id` and `createdAt` where `timestamp` was. the address has to be https.
- **webhooks really go out now**, and so do rules that tell someone. version one only sent the ones you made with the test button.
- webhooks and rules for `workflow.created`, `escalation.created` and `escalation.resolved` are switched off, because those events are gone. so are rules that did anything other than tell someone. a webhook that listened to everything listens to the ten events there are.
- api keys and the four lists work as before, without `companyId` in the rows. `/api/public/health` and `/api/status` became `/api/health`. `/api/public/features` and `/api/public/status` are gone.

what is gone:

- recording and replaying sessions, the scores made from them, and tracking what people click
- escalations, predictions, insights and the uptime strip
- the assistant's built-in answers, and its workflow generator. without a key there is no assistant
- the tutorials, the blog, the features and about pages, and the 3d scenes
- the offline copy a browser kept. it is removed on the next visit
- picking a paid plan without paying. companies that did keep the plan they have

old tables with rows in them stay in the file, though nothing reads them: `replay_sessions`, `replay_events`, `behavior_events`, `onboarding_progress` and `escalations`. empty ones are dropped. the webhook log only goes back 30 days now and the api log 90, so older lines go on the first start.

bookmarks to the old pages lead to the new ones: dashboard is today, dispatch is the roster by vehicle, maintenance is fleet, workflows are checklists, and integrations, audit and billing are under settings.

## when something's wrong

| | |
| --- | --- |
| `AUTH_SECRET has to be set to at least 32 characters` | it does. see [on a server](#on-a-server) |
| `its secret was stored with another AUTH_SECRET` | put the old `AUTH_SECRET` back. if it is lost, people sign in with a recovery code and set up two-step again, and each webhook has to be made again |
| `the database already has people in it` | the seed only fills an empty one. point `DATABASE_URL` somewhere else, or start over |
| `address already in use` | something else is on that port. `PORT=3001 npm start` |
| `was compiled against a different Node.js version` | you changed node. `npm rebuild better-sqlite3`, then build again |
| everyone gets "too many requests" at once | the app sits behind a proxy and `TRUSTED_PROXIES` is 0 |
| "your browser didn't keep the sign-in cookie" | `NUXT_PUBLIC_APP_URL` says https but the page was opened without it |
| "that request came from another site" | `NUXT_PUBLIC_APP_URL` isn't the address in the browser, and the proxy changed the host |
| "this may be out of date" won't go away, or changes by others take a minute | the proxy holds `/api/live` back. it has to pass it on as it comes, and not cut it off |
| a change to `.env` does nothing | it is read when the app starts |
