# syntraq

a roster for crews that drive, dig and haul. move a shift and it tells you what that breaks: who is in two places at once, who hasn't had their rest, which truck is in the shop.

personal project. nuxt, sqlite, one process.

<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/front-still-dark.webp">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/front-still.webp">
  <source media="(prefers-color-scheme: dark)" srcset="docs/front-dark.webp">
  <img src="docs/front.webp" alt="the front page: somebody drops a morning shift on a person who is already out, the board says why that doesn't work and puts it back. then it goes through the day, over a card model of the county where the trucks drive what the roster says">
</picture>

the front page is one tuesday at a made-up company. the board on it is the real one, and the trucks behind it drive what it says. further down it goes through the day: the checklist before anybody leaves, someone who calls in sick, what gets refused, a truck that has to go to the shop, the hours, a webhook.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/roster-dark.png">
  <img src="docs/roster.png" alt="a week on the roster, with a row for each person, a column for each day and a list of five problems beside it">
</picture>

that is a week at the sample company, once you are signed in. the five problems were left in on purpose.

## try it

you need node 22.12 or newer.

```bash
npm install
npm run db:seed
npm run dev
```

open http://localhost:3000. everything on the front page works without signing in. for the rest, the password is `harrow-creek-demo` for all three:

| sign in as | role | what that gets you |
| --- | --- | --- |
| `dana@harrowcreek.example` | admin | everything |
| `hana@harrowcreek.example` | manager | plans the week, runs the crew and the fleet, answers sign-offs |
| `marcus@harrowcreek.example` | operator | sees the roster, starts and finishes his own shifts, fills in checklists |

[howtorunstuff.md](howtorunstuff.md) covers a real server, the optional parts, and [coming from version one](howtorunstuff.md#coming-from-version-one).

## what it checks

every change is checked while you drag and again on the server before it is saved, by the same function (`shared/roster.ts`).

it won't save:

- one person on two shifts at once
- more people on a vehicle than it has seats

it saves these, but says so, and keeps them on a list until they are sorted out:

- too few hours off between two shifts
- too many hours in a week
- a vehicle that is in the shop that day
- a vehicle whose inspection has run out by then
- someone who has left

the limits are 10 hours off and 60 hours a week until an admin changes them. they are numbers you pick, not a reading of hours-of-service law.

## planning together

- boards that are open somewhere else follow along. nothing moves while you are holding a shift.
- if someone changes a shift while you have it open, the form says what they did and keeps what you typed. nothing of theirs is replaced before you have seen it.
- every change is kept with who made it. "history" plays the week back from empty, with what was wrong at each point next to it.
- ctrl z takes back your own last changes, up to 50, unless someone has touched the shift since.
- "fill week" copies the week before or a pattern you saved. it adds what fits and lists what it left out.
- without a connection the page stays as it was, says it may be out of date, and catches up later.

with a finger, hold a shift to pick it up. on a phone the week is a list, one day at a time, and a tap opens the shift. with a keyboard:

| keys | |
| --- | --- |
| arrows | go from shift to shift |
| alt and arrows | move the shift, saved when you let go of alt. escape puts it back |
| alt, shift and arrows | in the day view, change when it ends |
| n | add a shift |
| t, [ and ] | this week, the week before, the week after |
| w, d | week or day view |
| ctrl z, ctrl shift z | undo, redo |
| ctrl k | search |

on a mac, cmd works as well as ctrl.

## the rest of it

- **today**: who is out, who is late, what to sort out before the end of next week, which inspections are due.
- **crew and fleet**: people, vehicles, shop work. someone whose crew entry has the address they sign in with hears about changes to their own shifts, and can start and finish them.
- **checklists**: written in the office, filled in on a phone. a failed step needs a word on what is wrong.
- **sign-offs**: ask a manager to agree to a shift or to shop work. nobody can answer their own, and operators only see what they asked for.
- **chat**, in three channels, and comments on a shift.
- **hours**: rostered and worked, nights and weekends for each person, days out for each vehicle. hours, shifts, crew, vehicles and the activity log all come as csv.
- **rules**: when something happens, tell someone. "when a checklist is finished and failed is over 0" is a good first one.
- **ask**: a panel that answers questions about the next two weeks. it is off unless the server has an anthropic key, because every question sends the roster along: names, roles, vehicles, times and notes, but no email addresses or phone numbers. it can't change anything.

operators see the roster. managers also change it, along with crew, fleet and checklists, and see hours. admins do all that, and the team, settings, plan, api keys, webhooks, rules and the activity log.

## api

read only. make a key under settings, integrations, and pick what it may read.

```bash
curl -H "Authorization: Bearer $KEY" "https://your.host/api/public/shifts?date=2026-12-28"
```

| path under /api/public | the key needs | |
| --- | --- | --- |
| /employees, /employees/:id | employees | |
| /shifts, /shifts/:id | shifts | filter with `date=2026-12-28` and `status=scheduled`, `active`, `completed` or `cancelled` |
| /vehicles, /vehicles/:id | vehicles | |
| /workflows | workflows | the checklists |

a list answers `{ "data": [...], "total": 12 }`, a single one `{ "data": {...} }`. a key gets 300 requests a minute.

## webhooks

ten events, listed in `shared/events.ts`. each arrives as a post:

```json
{
  "id": "0f3c5a1be2d94c7788a1c2d3",
  "event": "shift.updated",
  "createdAt": "2026-12-28T09:30:00.000Z",
  "data": { "id": "...", "employeeId": "...", "vehicleId": null, "date": "2026-12-29", "startTime": "07:00", "endTime": "15:00", "status": "scheduled" }
}
```

`x-syntraq-signature` says `t=<seconds>,v1=<hex>`. the hex is an hmac-sha256 of the seconds, a dot and the body as it arrived, made with the webhook's secret. in node:

```js
import { createHmac, timingSafeEqual } from 'node:crypto'

export function isFromSyntraq(secret, signature, rawBody) {
  const { t, v1 } = Object.fromEntries(signature.split(',').map(part => part.split('=')))
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest()
  const given = Buffer.from(v1 ?? '', 'hex')
  const fresh = Math.abs(Date.now() / 1000 - t) < 300
  return fresh && given.length === expected.length && timingSafeEqual(given, expected)
}
```

answer with any 2xx within five seconds. otherwise it comes again after 30 seconds and once more five minutes later, with the same id, so you can tell a repeat (a restart of the server drops the ones still waiting). after ten failed deliveries in a row the webhook is switched off and the admins are told.

## how it's put together

typescript, nuxt 4, drizzle over sqlite, zod for whatever comes in. sessions, two-step codes, live updates and webhooks are plain code in here, not a service you sign up for.

- `shared/` is what the browser and the server agree on: the roster check, dates, roles, plans, events, what a request may contain.
- `server/api/` has one file for each route. each one goes through `defineRoute`, which makes it say who may call it. tests go through those files, so a new route is covered the day it's added: called signed out, as an operator, as a manager, and with ids from another company.
- `server/services/` does the work and `server/db/` holds the schema and plain sql migrations, which run when the server starts.
- `app/` is the interface. live updates are server-sent events that say what kind of thing changed, and the page asks for it again.
- `app/county/` is the model behind the front page: hills cut from sheets of card, five roads, three trucks. a worker builds it when the page opens and plain webgl draws it, with no library and nothing to download. where that would be too slow, or somebody has asked for less motion, it is one still picture for each part of the page. without webgl the page does without.

times are the company's wall clock, so a shift across the night the clocks change is an hour off in the totals.

## security

- passwords are argon2 hashes. sessions, api keys, reset and invite links are stored as hashes, two-step and webhook secrets are encrypted.
- two-step codes work once. changing a password or two-step, or connecting an account, asks who is there first.
- signing in with google or microsoft uses state, pkce and a nonce, and never opens an account just because the address matches.
- scripts need a nonce from the server, and a change has to come from the same origin.
- webhooks can't reach private addresses and don't follow redirects.
- sign-ins are limited by address and by account, requests by person.

## tests

```bash
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium firefox webkit
npm run test:e2e
```

`npm test` runs the real routes against a real database, a fresh one for each file. `test:e2e` drives the production build in chromium, firefox and safari's engine, and in two phones, and fails if the server logs an error. `-- --project firefox` runs one of them. all of it runs on every push.

## what it doesn't do

- payroll, invoices, gps or driving-hours logs.
- work offline. it waits for the connection and says so.
- run on more than one server. limits, live updates and webhook retries live in the memory of one process, next to one database file.
