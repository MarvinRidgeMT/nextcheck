# NextCheck

When a child who can't speak is upset, NextCheck tells the person caring for them what to check next, and why.

It is for children only, for now. Adults come later, because their warning signs can be different.

**Try it: https://nextcheck.deployxa.online** (made for a phone, no account needed)

Built for GenHacks 2026, health track.

> NextCheck is not a medical device and doesn't diagnose. It hasn't been tested with real caregivers. If you are worried about a child, call your local emergency number.

## The problem

A child who can't say "my ear hurts" shows it some other way, and each child does it differently. In [a study of 56 carers and 25 patients](https://doi.org/10.1111/j.1365-2788.2006.00875.x), no sign of distress pointed to one cause. (It covers people with severe communication difficulties, not children in particular.) So the caregiver has to search, often without knowing what is normal for this child or what someone else already tried.

## What it does

| Part | What the caregiver gets |
|---|---|
| **Find** | Tap "A child is upset now". After a question about emergency signs, the app gives one check at a time, with the reason. A second phone can join the same search and sees what was already tried. |
| **Know** | One screen with what is normal for this child: sleep, meals, signs of pain, what helps, the family's emergency plan. |
| **Notice** | A few taps a day. The app says when something is different for this child. It never names an illness. |
| **Learn** | Looks for things that often come before an upset, such as a short night. Most of the time it says there isn't enough data yet. |
| **Tell** | One page for the doctor that ends in one clear question. A week later the app asks if anyone acted on it. |

All five work with no signal. Only sharing between phones needs the internet.

## Try it in two minutes

1. Open the link above on a phone and tap **Try it with Maya, a made-up child**. Her notes are made up too.
2. Tap **Maya is upset now**, then **None of these**, then **Show the first check**.
3. Start a check and tap **Didn't help**. The next check changes, and a pain check always comes early.
4. Open **More**, tap **Stop searching**, then **Yes, stop**. Then open **How we tested this**. It has three made-up people and all our test results, including where the app loses.
5. To try it with two phones, tap **Leave the demo**, then **A child is upset now**, **None of these** and **Show the first check**. Open **More**, tap **Share with another caregiver** and scan the code with the second phone. Both now show the same search.

"Call 911" in the app is a real phone link, also in the demo.

Please don't enter a real person's health details. This is a demo.

## How it works

```mermaid
flowchart LR
  subgraph A["Phone A (parent)"]
    UI["Screens"] -->|"add an event"| LOG[("Event log")]
    LOG -->|"replay"| STATE["Current state"]
    STATE --> ENGINE["Decision engine"]
    ENGINE -->|"next check and why"| UI
  end
  subgraph S["Server"]
    API["FastAPI and PostgreSQL:<br/>scrambled events only"]
  end
  subgraph B["Phone B (aide)"]
    APPB["The same app"]
  end
  A <-->|"encrypted<br/>events"| S
  S <-->|"encrypted<br/>events"| B
```

- **The whole app runs on the phone.** Each tap is saved as a small event that is never edited. The app rebuilds everything on screen by replaying those events in order.
- **Two phones end up with the same record.** Events are sorted by a clock made of the phone's time, a counter and the phone's id. The same events give the same result in any order, even if some arrive twice. Tests check this with random orders.
- **The server can't read the record.** Events are encrypted on the phone with AES-256-GCM. The key travels in the part of the invite link after the `#`, which browsers don't send to servers.
- **No AI model decides what to check.** The engine is ordinary, tested code. It gives the same answer every time and can explain it.

| Folder | What is in it |
|---|---|
| `packages/engine` | The decisions. No dependencies, no network, no clock. |
| `packages/log` | Events, the clock, replay and encryption |
| `packages/sim` | The simulator, which runs the same engine as the app |
| `apps/web` | The phone app (React, Vite) |
| `apps/api` | The server (FastAPI, PostgreSQL) |

## The maths

Every starting number below is **our guess**, not patient data. They are all in [`catalog.ts`](packages/engine/src/catalog.ts).

### Which check comes next

There are 13 causes, plus "something else", which starts at 15% and can't be checked. Each cause has a chance *p*, a time to check it *t*, and a chance *q* that the check finds and fixes it.

1. **Start** with this child's own odds. The defaults count as 10 past upsets. Each cause that turned out to be right adds 0.8 of one, and that fades by half every 180 days.
2. **Add what is known**, such as the last meal or a fever. Each fact multiplies the chance of a cause by strength^0.7. The 0.7 stops related facts from counting twice in full. A fact nobody knows changes nothing.
3. **Pick the highest p × q ÷ t**, the best chance of solving it per minute. This is a [known result for this kind of search](https://doi.org/10.1016/S0019-9958%2865%2990052-5) (Black, 1965). It is the best order when the numbers are right.
4. **If it didn't help**, multiply *p* by (1 − *q*) and rescale everything. A check that often misses only drops a little, so it can come back for a second look.

For example, take three causes with nothing else known:

| Check | p | q | t | p × q ÷ t |
|---|---|---|---|---|
| Toilet, or wet | 0.09 | 0.90 | 4 min | **0.0203** |
| Hunger or thirst | 0.11 | 0.85 | 5 min | 0.0187 |
| Belly or constipation | 0.10 | 0.40 | 5 min | 0.0080 |

Toilet comes first, even though hunger is more likely, because it is quicker to check and the check works more often.

### Rules the maths can't override

- Emergency signs are asked about before any check.
- A pain check is always within the first two completed checks. If this child's own signs of pain are showing, it comes first.
- "Get help" and the family's plan appear when "something else" reaches 30%, after 30 minutes, or when no checks are left.

### How sure it sounds

Our numbers are guesses, so the engine makes each choice 64 more times with the numbers randomly shaken. If the same check wins at least 80% of the time, the app says "Best next step". From 50% it says "Good next step". Below that it says "Close call" and offers two.

### Finding a pattern

Each upset is compared with up to 8 calm days within 14 days of it. Then the app shuffles which day was the upset, 2,000 times. It shows a link only if it is stronger than the strongest link found by chance in at least 95% of the shuffles, across everything it looks at. An upset day less than 4 days after the last counted one isn't counted. Below 12 counted upsets, it says there isn't enough data. A link is something to ask about. It isn't proof of a cause.

## What we measured

**All of these numbers are simulated, on made-up people.** They are saved in [`sim.json`](apps/web/public/sim.json) and shown in the app's Lab page.

### Finding the cause: the app loses at 30 minutes

8,000 made-up upsets for each row. In 15% of them the cause isn't on the list, so nobody can fix it.

| Who is searching | Fixed in 15 min | 30 min | 60 min | Pain fixed in 30 min |
|---|---|---|---|---|
| One sensible caregiver | 40% | 48% | 53% | 45% |
| Two sensible caregivers, the second starts over | 40% | 55% | 64% | 53% |
| App, if our guesses were exactly right | 32% | 45% | 60% | 46% |
| **App, guesses somewhat wrong** (the fair row to quote) | 28% | 42% | 58% | 41% |
| App, guesses very wrong | 22% | 35% | 50% | 34% |

A sensible caregiver beats the app at 30 minutes. At 60 minutes the app beats one caregiver unless its guesses are very wrong, but it never beats two. The simulated caregivers also get a clue from the person's behaviour that the app never sees.

So we don't claim that NextCheck is faster. What it gives is a place to start, a pain check that isn't forgotten, and a record for the next person.

### Finding a pattern: slow, and it needs daily taps

How often the app finds a strong link that is really there. Strong means one thing is behind half of the upsets. There are 1,000 made-up people for each number, and the link looks back 1 day, like not eating.

| Upset days logged | 5% of taps forgotten | 30% of taps forgotten |
|---|---|---|
| 20 | 7% | 0% |
| 30 | 84% | 16% |
| 45 | 97% | 73% |
| 60 | 99% | 90% |

- **When upsets come in bad spells, it does worse:** 13% at 30 upset days and 71% at 45, with 5% of taps forgotten.
- **"No poop for 2 days" is harder to find,** because it looks back further: 60% at 30 upset days, 94% at 45, and 45% at 45 in bad spells, with 5% of taps forgotten.
- **It can be wrong.** One look shows a false link up to 6% of the time. Looking again after every upset shows at least one false link to 16% of people.

## What it can't do

- **It hasn't been tested with real caregivers.** We don't know yet if it helps anyone.
- **It is for children only, for now.** The list of emergency signs covers [this MedlinePlus page](https://medlineplus.gov/ency/patientinstructions/000594.htm) in our own words. Adults can have different warning signs, so for an adult, don't rely on it.
- **It only knows 13 causes.** If the cause is something else, the app mostly notices because 30 minutes have passed.
- **The server still sees when events happen and how many there are.** It just can't read them.
- **The record on the phone is protected only by the phone's own lock.** If every phone is lost, the record is gone. There is no backup.
- **There is no button yet to remove a lost phone.** The server can do it, but the app doesn't offer it. A removed phone would still keep what it already had.
- **Two phones with no signal can lose one answer** if both answer different "usual day" questions at the same time.
- **We make no HIPAA claim.**

## Run it

You need Node 22.12 or newer, pnpm, uv and PostgreSQL.

```bash
pnpm install
pnpm dev
```

Then open http://localhost:5173. This is enough for everything except sharing between phones.

To share between phones, also start the server in a second terminal. It makes its own tables.

```bash
createdb nextcheck_dev
pnpm api
```

A real phone needs an `https://` address, because browsers turn off encryption and offline mode on plain `http://`. Use the live link, or put your own copy online.

### Tests

| Command | What it runs | It needs |
|---|---|---|
| `pnpm test` | Engine, log, simulator and app tests | |
| `pnpm typecheck` | Type check | |
| `pnpm test:api` | Server tests | `createdb nextcheck_test` |
| `pnpm e2e` | Browser tests on the built app, with two phones and with no network | `createdb nextcheck_e2e` and `pnpm --filter web exec playwright install chromium` |
| `pnpm --filter sim bench` | Runs the simulations again and saves `sim.json` | |

### Put it online

The `Dockerfile` puts the phone app and the server in one container, at one address. The host needs to allow WebSockets, and to set:

- `DATABASE_URL`: a PostgreSQL address. Leave out `channel_binding=require` if the address has it, because the server won't start with it.
- `ALLOWED_ORIGIN`: the live address, such as `https://nextcheck.example`.
- `PORT`: only if the host doesn't use 8000.

Then check it from the outside, and run the browser tests against it:

```bash
node scripts/check-live.mjs https://the-address
E2E_URL=https://the-address pnpm e2e
```

## Credits

- **AI tools:** Claude for planning and research, and Claude Code for writing the code. The app itself has no AI model in it.
- **App:** React, Vite, vite-plugin-pwa, Dexie, zod, qrcode, TypeScript
- **Server:** FastAPI, Uvicorn, asyncpg, Pydantic, PostgreSQL
- **Hosting:** Docker, uv, Deployxa, Neon
- **Tests:** Vitest, fast-check, Playwright, pytest, HTTPX
- **Emergency signs:** based on [MedlinePlus](https://medlineplus.gov/ency/patientinstructions/000594.htm), in our own words
- **Research:** Regnard and others, 2007, [the study of 56 carers and 25 patients](https://doi.org/10.1111/j.1365-2788.2006.00875.x), and Black, 1965, "Discrete Sequential Search", Information and Control 8, 159-162

The full list is in [`docs/credits.md`](docs/credits.md). The build plan is in [`docs/nextcheck-build-plan.md`](docs/nextcheck-build-plan.md).
