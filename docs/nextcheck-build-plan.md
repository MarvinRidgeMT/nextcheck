# NextCheck Build Plan

> **For AI coding agents:** use superpowers:subagent-driven-development or superpowers:executing-plans to work through this task by task. Tick the boxes as you go.

**Goal:** a phone app that helps the people caring for someone who can't speak find out what's wrong, one check at a time, and get a doctor to act.

**Architecture:** the whole app runs on the phone, so it works with no signal. Every action is saved as a small encrypted event. A thin server passes those events between caregivers' phones and cannot read them. A decision engine written from scratch picks each next check.

**Tech stack:** TypeScript, React, Vite, Dexie (IndexedDB), WebCrypto, Web Workers, FastAPI, PostgreSQL, WebSockets, Vitest, fast-check, Playwright.

**Spec:** `docs/nextcheck-idea.md`
**Deadline:** Sat Dec 26, 2026, 5:00 PM ET. Aim to submit by noon.

---

## 1. Why this is technically hard

| # | Hard problem | Our answer |
|---|---|---|
| 1 | Which check comes next, when any check can miss the cause? | Bayesian sequential search, using a rule proven best when the numbers are right |
| 2 | Our starting numbers are guesses. How sure can the app sound? | Re-run each decision 64 times with shaken numbers and show how often the answer holds |
| 3 | The cause may not be on our list | An explicit "something else" cause that grows as checks fail and triggers "get help" |
| 4 | Two caregivers, two phones, no signal | Append-only event log that merges to the same result in any order |
| 5 | This is a disabled person's private health data | Encrypted on the phone; the server only stores scrambled data |
| 6 | Finding patterns in one person's few episodes without false alarms | Matched permutation test that corrects for checking several suspects |

No AI model decides anything. In the video, say why: a caregiver needs an answer that can be explained, tested and used offline.

### Checked before writing this (Dec 23)
- **The search rule:** on 300 small random cases, trying every possible order found nothing better. On 200 larger cases, none of 4,000 swaps beat it. It is also a known result (Black 1965, "Discrete Sequential Search", Information and Control 8, 159-162).
- **The stack:** React, Vite, the offline plugin, Dexie and WebCrypto were installed at current versions and built. The page reloaded with the network off, kept its data, and rejected tampered encrypted data.
- **"Something else" rule:** on its own it is too slow. At a 40% trigger it took about an hour (median 63 simulated minutes) to hand over. So we also use a 30-minute limit.
- **Not checked:** the hosting, real iPhones, and anything with real caregivers.

### Two changes from the idea doc
1. **The engine is TypeScript only,** not Python copied into TypeScript. One engine means the simulator tests the exact code that ships.
2. **Vite, not Next.js.** The server can't read the data, so there is nothing for it to render. The app becomes static files that load offline. It is still React.

---

## 2. System overview

```
 Phone A (parent)                          Phone B (aide)
 +---------------------------+            +---------------------------+
 | React screens             |            | React screens             |
 |   |            ^          |            |                           |
 |   v            |          |            |      same app             |
 | append event  state       |            |                           |
 |   |            ^          |            |                           |
 |   v            |          |            |                           |
 | event log -> replay ------+--> engine  |                           |
 | (IndexedDB)               |  baseline  |                           |
 |   |  encrypt / decrypt    |  patterns  |                           |
 +---|-----------------------+            +------------^--------------+
     | scrambled events                                |
     v                                                 |
   FastAPI  -- WebSocket "new events" ping ------------+
     |
   PostgreSQL (scrambled events + order number only)
```

**Rule for the whole codebase:** screens never change state directly. They append an event, the state is rebuilt by replaying events, and the engine is a pure function of that state. That makes it testable, mergeable and easy to explain.

### Repo layout (pnpm workspaces)
```
packages/engine/src/    types.ts catalog.ts belief.ts choose.ts explain.ts
                        personal.ts baseline.ts pattern.ts question.ts
packages/log/src/       events.ts clock.ts replay.ts crypto.ts
packages/sim/src/       world.ts caregivers.ts run.ts
apps/web/src/           db.ts sync.ts patternWorker.ts screens/*
apps/api/               main.py db.py schema.sql tests/
cases/                  role-play case cards
```
`engine` has no dependencies and never touches the screen, clock or network. Time and random seeds are passed in.

### Versions checked today
react 19.3.1, vite 8.4.5, vite-plugin-pwa 2.0.0, typescript 7.1.2, dexie 4.4.7, zod 4.6.7, vitest 5.1.2, fast-check 5.0.1, playwright 1.66.1, qrcode 1.5.4, fastapi 0.168.4, uvicorn 0.58.0, asyncpg 0.32.0, pydantic 2.14.4. Commit the lockfile.

---

## 3. The decision engine

### What it knows
Each cause has a starting chance `p`, minutes to check `t`, and the chance `q` that checking it finds and fixes the problem.

| Group | Causes |
|---|---|
| Pain or illness | ear, teeth, constipation/belly, reflux, injury, fever/illness, urinary |
| Need | hunger/thirst, toilet/wet, tired, wants something |
| Surroundings | hot/cold/clothing, too loud/bright |
| Always present | **something else** (starts at 15%, can't be checked) |

Starting numbers come from the test simulation. They are **our assumptions** and the app says so.

### Step by step
1. **Start** from the person's own odds (section 4).
2. **Add facts.** Multiply each cause by how much each known fact supports it:
   `p(cause) ∝ prior × product of (strength ^ 0.7)`
   Each strength is limited to between 1/6 and 6. The 0.7 softens related facts so they don't fully count twice. **Unknown facts change nothing.** "Nobody logged a stool" is not "no stool".
   Use facts (last stool, meal, sleep, fever, noise), not behaviour. Research found behaviour doesn't reveal the cause.
   The one exception is this person's own pain signs: when they show, every pain cause becomes 3 times as likely (our guess). None showing changes nothing.
3. **Pick** the check with the highest `p × q / t`: the best chance of solving it per minute.
4. **Update** from the answer:
   - *Didn't help:* `p(cause) ×= (1 − q)`, then rescale all, including "something else". A check that often misses only drops a little, so **second looks happen naturally**.
   - *Couldn't try:* odds don't change; hide it for 15 minutes.
   - *Helped:* not solved yet. Ask "Still calm?" after 10 minutes. "No" counts as *Didn't help*.
5. **Repeat.**

### Hard rules on top of the maths
- **Red flags first.** Before any check: "First, is any of this happening?" Base the list on MedlinePlus "When to use the emergency room - child" (https://medlineplus.gov/ency/patientinstructions/000594.htm), link to it, and don't drop any item. Write it in our own words because the page's text may be copyrighted. That page is for children; find the adult page before offering the app for adults.
- **Pain guard.** A pain check must be done within the first two completed checks. If this person's own pain signs are showing, it goes first. "Couldn't try" doesn't count as done.
- **Get-help banner.** Shows the family's plan when "something else" reaches 30%, or 30 minutes pass, or the list runs dry. The search stays open.
- **Two helpers.** Starting a check reserves it for 5 minutes, so the second phone gets a different one.

### How sure it sounds
Run the choice 64 times with the numbers randomly shaken (fixed seed, spread 0.4):
- same check wins 80%+: **"Best next step"**
- 50-79%: **"Good next step"**
- under 50%: **"Close call"**, showing the top two and letting the caregiver choose

### Why it said that
Show the two facts that raised that cause most, from fixed sentences: "No stool logged for 3 days." "Constipation was the cause twice before."

---

## 4. The other four parts

### KNOW: their normal
Interview fields: usual sleep, meals and stools; signs of happy, upset and pain (their words); past causes; what helps; emergency plan and phone numbers.

**Learning:** starting odds are counts. The defaults are worth 10 past episodes. Each cause confirmed by "Still calm" adds 0.8 of an episode, and old ones fade by half every 180 days. One lucky guess can't take over.

### NOTICE: a change
Daily taps: ate, drank, slept, stool, "same as usual?".
- Numbers (sleep hours, days since stool): distance from their median in robust units, `(x − median) / (1.4826 × MAD + floor)`. Flag at 2.5 or more.
- Yes/no: flag when today is under 10% likely for them.
- Under 7 days of data: compare with the interview and say so.
- Say "This is different for Maya", never the name of an illness.

### LEARN: repeating links
- Compare each episode with up to 8 calm check-ins from the 14 days either side. A calm day is one where somebody tapped "usual self" and no upset was saved.
- **Added Dec 24, because the simulation needed it:** no calm day is used twice; an upset day less than 4 days after the last counted one isn't counted; and what came right after another upset counts as unknown. Without the first, false links rose to about 9%. Without the second, to about 19% when upsets come in bad spells. Without the third, to about 95% when upsets go on for 6 days and are why somebody doesn't eat.
- The 4 suspects: a short night, no stool for 2 days, not eating, not drinking. Food, drink and stool count from the day before, because on the day itself the upset may be the reason.
- Shuffle which one was "the episode" 2,000 times. Flag a link only if it beats the largest link found by chance 95% of the time, across all suspects.
- At most 4 suspects. Below 12 episodes: "Not enough data yet."
- Runs in a Web Worker so the screen doesn't freeze.
- Power in our simulation of the code that ships (seed 2), for a strong link (behind half of the upsets) with 5% of taps forgotten: 7% at 20 upset days, 84% at 30, 97% at 45. With 30% forgotten: 0%, 16% and 73%. When upsets come in bad spells, with 5% forgotten: 13% at 30 and 71% at 45. "No poop for 2 days" looks back further, so it is harder: 60% at 30, 94% at 45, and 45% at 45 in bad spells. One look shows a false link to at most 6%. Looking after every upset does it at least once for 16%. The Lab page shows all of this. (The older 35/54/86% came from an earlier simulation. Don't use it.)

### TELL: the doctor page
One printed page: their normal, what changed, what was tried, what helped, **one question**.

The question comes from fixed rules, first match wins:
1. A flagged pattern
2. The same pain cause confirmed twice in 30 days
3. A change from normal lasting 3+ days
4. Three or more episodes with no cause found
5. Otherwise, no question: "Nothing to raise yet"

After 7 days: "Did anyone act on this?" Yes, No or Waiting. This follow-up answers the research finding that records alone didn't change care.

---

## 5. Shared record

### Events
Every event: `id, circleId, deviceId, clock, type, data`. Checked with zod after decrypting; unknown types are kept but ignored.

| Type | Data |
|---|---|
| `profileSet` | field, value |
| `dailyLogged` | date, signal, value |
| `episodeStarted` | episodeId, facts, painSigns |
| `redFlagAnswered` | episodeId, flag or none |
| `checkClaimed` | episodeId, causeId, until |
| `checkResult` | episodeId, causeId, result: helped / didntHelp / couldntTry |
| `calmConfirmed` | episodeId, causeId, stillCalm |
| `episodeEnded` | episodeId, reason |
| `questionRaised` | questionId, rule, text |
| `questionAnswered` | questionId, answer: yes / no / waiting |

### Why phones can't disagree
- Events are never edited or deleted, so merging is just combining two sets.
- Replay sorts by a **hybrid logical clock** (phone time + counter + device id), so every phone uses the same order even when phone clocks are off.
- Same events in any order, or received twice, give the same state. A property test proves it with random orders.

### Database
```sql
CREATE TABLE circles (id uuid PRIMARY KEY, head bigint NOT NULL DEFAULT 0);
CREATE TABLE devices (id uuid PRIMARY KEY, circle_id uuid NOT NULL REFERENCES circles,
  token_hash bytea NOT NULL UNIQUE, revoked_at timestamptz);
CREATE TABLE invites (token_hash bytea PRIMARY KEY, circle_id uuid NOT NULL REFERENCES circles,
  expires_at timestamptz NOT NULL, used_at timestamptz);
CREATE TABLE events (circle_id uuid NOT NULL REFERENCES circles, seq bigint NOT NULL,
  id uuid NOT NULL, device_id uuid NOT NULL REFERENCES devices, clock text NOT NULL,
  iv bytea NOT NULL, body bytea NOT NULL,
  PRIMARY KEY (circle_id, seq), UNIQUE (circle_id, id));
```
**Trap to avoid:** don't use an auto-number for `seq`. Two saves at once can finish out of order, and a phone would skip an event forever. Instead, lock and raise `circles.head` in the same transaction as the insert.

### API
| Call | Does |
|---|---|
| `POST /circles` | creates a circle and first device, returns a device token |
| `POST /invites` | one-time invite, valid 10 minutes |
| `POST /join` | swaps an invite for a device token |
| `POST /events` | saves up to 200 events, ignores repeats |
| `GET /events?after=N` | returns events after N, 500 at a time |
| `DELETE /devices/{id}` | cuts off a lost phone |
| `WS /live` | sends only the newest number; the phone then fetches |

The socket is only a doorbell. If it fails, the phone checks every 5 seconds, so nothing depends on it. Send the socket token as the first message, never in the address. iPhones can't sync in the background, so also sync on open, on return to the app, and on reconnect.

### Encryption
- One AES-256-GCM key per circle, made on the first phone. New random 12-byte IV for every event.
- The ids and clock are bound to the scrambled data, so the server can't swap or relabel events.
- Inviting: a QR code with the key after the `#` in the link. Browsers don't send that part to servers.
- **Say these limits out loud:** the server still sees when events happen and how many. A removed caregiver keeps what they already had. The key sits on the phone, protected by its lock. If every phone is lost, so is the data. We make no HIPAA claim.

---

## 6. Screens
1. **Home:** big "Something's wrong" button, today's taps, any change flag
2. **Red flags:** one question, "None of these" button
3. **Next check:** one check, why, how sure, three buttons, "Already tried" list
4. **Get help:** family plan and call buttons
5. **Their normal:** one screen for a new caregiver
6. **Doctor page:** prints cleanly
7. **Patterns**
8. **Add a caregiver:** QR code
9. **Lab (for judges):** simulation results and a "try a case" mode with a made-up person

Usable with one hand: buttons at least 56 px, text 18 px or more, never colour alone, plain words.

---

## Global Constraints
- Never diagnose, name a medicine or dose, or say "nothing is wrong".
- No real person's health data. Demo person is made up and labelled.
- Every number from simulation is labelled as simulated.
- All five parts work with no network.
- `engine` stays free of dependencies, network and direct clock use.
- Don't copy the NCCPC-R or RESTORE2 wording.
- List all AI tools, APIs, templates and open-source packages on Devpost.

## Review Focus
1. A phone clock that is hours wrong: replay order stays the same on both phones (Task 4).
2. Missing daily logs: treated as unknown, never as "no" (Tasks 1, 6).
3. "Helped" that wasn't real: the search resumes with the right odds (Task 1).
4. Two people start the same check offline: both results are kept, nothing crashes (Task 4).
5. App closed mid-episode: reopening returns to the same check (Task 5).

---

## 7. Tasks

### Task 1: Decision engine
**Files:** `packages/engine/src/{types,catalog,belief,choose,explain}.ts`, tests beside each
**Produces:**
```ts
type Odds = Record<CauseId | 'other', number>
interface Facts { hoursSinceMeal?: number; hoursSinceToilet?: number; daysSinceStool?: number;
                  sleepHours?: number; feverC?: number; loud?: boolean }   // missing = unknown
interface Daily { date: string; ate?: boolean; drank?: boolean; sleepHours?: number;
                  stool?: boolean; same?: boolean }
interface Interview { usual: Daily; happy: string[]; upset: string[]; pain: string[];
                      pastCauses: CauseId[]; helps: string[]; plan: string; phones: string[] }
interface Change { signal: keyof Daily; days: number; text: string }
interface Pattern { suspect: string; episodes: number; chance: number; text: string }
interface Question { rule: 1 | 2 | 3 | 4; text: string }
type Result = 'helped' | 'didntHelp' | 'couldntTry'
interface Tried { cause: CauseId; result: Result; at: number; stillCalm?: boolean }
interface Episode { startedAt: number; facts: Facts; painSigns: boolean; tried: Tried[];
                    claims: { cause: CauseId; until: number }[] }
startOdds(prior: Odds, facts: Facts): Odds
applyTried(odds: Odds, tried: Tried[], catalog?: Catalog): Odds
nextCheck(prior: Odds, ep: Episode, now: number, seed: number, catalog?: Catalog): Decision
interface Decision { check: CauseId | null; runnerUp: CauseId | null; reasons: string[];
                     sureness: 'best' | 'good' | 'close'; getHelp: null | 'other' | 'time' | 'empty' }
```
- [x] Write failing tests:
  - odds always add to 1 (within 1e-9) and are never negative (fast-check, any facts and results)
  - `facts = {}` leaves the prior unchanged
  - picks the same check as brute force on 3 causes with equal minutes
  - after `didntHelp` with q = 0.4, that cause can be picked again; with q = 0.99 it falls to last
  - pain check within the first 2 completed checks, for any input; first when `painSigns` is true
  - `couldntTry` changes no odds, hides the cause for 15 minutes, and doesn't satisfy the pain guard
  - `helped` + `stillCalm: false` gives the same odds as `didntHelp`
  - a claimed cause isn't offered until `until` passes
  - `getHelp` is `'time'` at 30 minutes and `'other'` when `other >= 0.30`
  - same seed gives the same sureness
- [x] Run `pnpm --filter engine test`: fails. Implement. Run again: passes.
- [x] Commit `feat(engine): sequential search with pain guard`

### Task 2: Simulator and honest results
**Files:** `packages/sim/src/{world,caregivers,run}.ts`, output `apps/web/public/sim.json`
**Consumes:** `nextCheck` from Task 1, unchanged
**Produces:** `runSim(opts: { episodes: number; wrongness: number; seed: number }): Row[]`
- [ ] Opponents: a sensible caregiver following visible clues, alone and with a second one who starts over after 4 checks. Don't use the weak fixed list as the headline.
- [ ] Engine beliefs wrong by 0, 0.4 and 0.8. 8,000 episodes each. Include 15% of episodes whose cause isn't on the list.
- [ ] Measure: fixed by 15, 30 and 60 minutes; pain fixed by 30; time until get-help when the cause isn't listed.
- [ ] Test: same seed gives identical rows.
- [ ] **Pain is the weak spot.** Earlier it only tied with two caregivers (44% vs 43%). Tune the pain guard on seed 1, then report seed 2 only, whatever it shows.
- [ ] Commit `feat(sim): benchmark the shipped engine`

### Task 3: Server
**Files:** `apps/api/{main,db}.py`, `schema.sql`, `tests/`
**Produces:** the API in section 5
- [x] Failing tests against a real PostgreSQL:
  - 50 parallel posts give `seq` 1 to 50 with no gaps
  - posting the same event twice stores it once
  - a device can't read another circle (404)
  - a used or expired invite is refused
  - a revoked device gets 401
  - 201 events, or a body over 16 KB, is refused
- [x] Implement with raw asyncpg. Store only SHA-256 hashes of tokens. Don't log bodies or tokens. Limit joins to 10 a minute per address.
- [x] Commit `feat(api): ordered encrypted event relay`

### Task 4: Event log, clock and encryption
**Files:** `packages/log/src/{events,clock,replay,crypto}.ts`
**Produces:**
```ts
tick(last: string, deviceId: string, now: number): string
receive(last: string, remote: string, deviceId: string, now: number): string
replay(events: Event[]): State            // State.openEpisode is the Episode from Task 1
seal(key: CryptoKey, e: Event): Promise<Sealed>
open(key: CryptoKey, s: Sealed): Promise<Event>
```
- [x] Failing tests:
  - any shuffle of the same events gives the same `State` (fast-check)
  - repeats change nothing
  - a phone 3 hours behind still writes events that sort after what it has seen
  - two offline results for the same check are both kept
  - changing the id, clock or circle of a sealed event makes `open` fail
  - an unknown event type doesn't crash replay
- [x] Implement, run, commit `feat(log): mergeable encrypted event log`

### Task 5: App shell and the FIND screens
**Files:** `apps/web/src/{db,sync}.ts`, `screens/{Home,RedFlags,NextCheck,GetHelp}.tsx`
**Consumes:** Tasks 1 and 4
**Produces:** `append(type, data): Promise<void>`, `useCircle(): State`
- [ ] Playwright tests: full episode with the network off; closing mid-episode returns to the same check; red flag goes straight to Get help; "Helped" asks "Still calm?" after 10 minutes (fake clock)
- [ ] Implement. Save to IndexedDB first, sync later. Ask the browser for persistent storage.
- [ ] Commit `feat(web): offline episode flow`

### Task 6: KNOW, NOTICE and TELL
**Files:** `engine/src/{personal,baseline,question}.ts`, `screens/{Normal,DoctorPage}.tsx`
**Produces:**
```ts
personalPrior(interview: Interview, confirmed: { cause: CauseId; at: number }[], now: number): Odds
changes(history: Daily[], today: Daily, interview: Interview): Change[]
pickQuestion(s: State, patterns: Pattern[], now: number): Question | null
```
- [x] Tests: one confirmed cause moves its odds by less than 10 points; a confirmation 180 days old counts half; missing days aren't treated as "no"; under 7 days uses the interview; question rules 1 to 4 each fire on their own example, in order, and rule 5 returns null; no output contains words from a banned list (medicine names, "diagnosis", "nothing is wrong")
- [x] The doctor page fits one Letter page in Playwright's PDF output.
- [x] Commit `feat: normal, change and doctor page`

### Task 7: Two phones
**Files:** `apps/web/src/sync.ts`, `screens/Invite.tsx`
**Consumes:** Tasks 3, 4, 5
- [x] Playwright with two browsers: B joins by link and sees A's tried checks; both go offline, act, reconnect and end identical; blocking the socket still syncs within 10 seconds; the server's stored rows don't contain the demo person's name
- [x] Test on two real phones, one an iPhone if possible. (Worked on Dec 24. Which phones and browsers wasn't noted.)
- [x] Commit `feat: live handoff`

Built beyond the files above, because two phones needed it:
- `screens/{Join,Sharing}.tsx`, `src/link.ts`, `public/takeover.js` (moves phones on from the first live version).
- `packages/log`: an ending from Get help now lists the emergency signs it answers (`episodeEnded.seen`). A sign stays open until one of those covers it, whatever the other phone did.
- Two searches started offline show as one. Both stay in the record.

Left for later: removing a phone, cancelling an unused code (it stops working after 10 minutes), and joining from an app installed on an iPhone's Home Screen, which doesn't share storage with Safari.

### Task 8: LEARN and the Lab page
**Files:** `engine/src/pattern.ts`, `apps/web/src/patternWorker.ts`, `screens/{Patterns,Lab}.tsx`
**Produces:** `findPatterns(episodes, calmDays, suspects, seed): Pattern[] | 'notEnough'`
- [x] Tests: 11 episodes gives `'notEnough'`; no-pattern data is flagged at most 7% of the time over 1,000 runs; a strong planted link at 45 episodes is found at least 70% of the time
- [x] Lab shows Task 2's results, including where the app didn't win. It also runs the pattern finder on three made-up records.
- [x] Commit `feat: patterns and lab`
- Known limit: upset dates use the time zone of the phone that is looking. Phones in different time zones can find different links. Fixing it means saving the local date with each episode.
- Not built: the "try a case" mode from section 6. It isn't in this task's list.

### Task 9: Put it online and test with people
- [x] **First evening:** deploy a tiny page, a FastAPI hello, a database and a WebSocket. Try Deployxa first because it has a "Best Use" prize. Its listing names FastAPI, but I haven't confirmed WebSockets or PostgreSQL. If either fails, use another container host and move on. Pick one that doesn't sleep.
  - Done Dec 24 at https://nextcheck.deployxa.online (Deployxa, with the database on Neon). WebSockets and PostgreSQL both work there: the live check passed, and so did all 36 browser tests against that address.
- [ ] **Role-play, 5-10 friends.** 4 cases each, 2 with the app and 2 with paper, order swapped, one handoff in each. One of us plays the person from a card and answers only what a check would reveal. Record solved or not, minutes, and "How lost did you feel taking over?" (1-5).
- [ ] Report plain counts. This group is too small to prove anything, so say so.
- [ ] Ask one parent, special-ed teacher or aide what is wrong with it.

### Task 10: Submit
- [ ] Video under 3 minutes, YouTube or Vimeo, embedding on
- [ ] Devpost: code link, live link, track set under "Sponsor / Special Prizes", teammates added, tools listed
- [ ] README: how to run, the diagram, the maths, limits, credits
- [ ] Open the live link in a private window on a phone nobody has used

---

## 8. Schedule
**Owners (Dec 23):** Anish has A, and is also doing the B and C work until Friday, using Claude Code. B and C still need owners from Friday.

Three streams. If one person is doing all of them, the order is: repo setup, Task 1, 4, 5, first deploy (Task 9), 3, 7, 6, 2, 8. Task 5 needs Task 4, so A, B, C in order would get stuck.

| When | A: engine | B: phone app | C: server and proof |
|---|---|---|---|
| Wed night | Task 1 | Repo and app shell | Task 9 first deploy |
| Thu morning | Task 2 | Task 5 screens on fake data | Task 4 |
| Thu afternoon | Task 6 engine parts | Task 5 on the real event log | Task 3 |
| Thu night | Task 6 screens | Task 7 | Task 7 |
| Fri morning | Task 8 | Polish, iPhone fixes | Role-play tests |
| Fri afternoon | Lab page | Doctor page print | Devpost page |
| Fri night | Fix what testers hit | Record video | Edit video |
| Sat morning | Bug fixes only | Final phone check | Submit by noon |

**Checkpoints**
- **Thu 3 PM:** one full episode works on one phone. If not, drop Task 8.
- **Thu 10 PM:** two phones share an episode. If not, drop live sync and hand over by QR code.
- **Fri 6 PM:** no new features.

**Cut in this order:** LEARN, NOTICE, live sync, sureness label.
**Never cut:** red flags, pain guard, FIND, KNOW, TELL.

## 9. Biggest risks
| Risk | Plan |
|---|---|
| Too much for the time | The cut list above, followed at the checkpoints |
| Judges say "it's just a checklist" | Open the video with the engine changing its mind, then a second look finding a missed cause |
| The app doesn't beat people in role-play | Report it. Lead with the handoff and doctor page |
| iPhone storage or camera problems | Test Thursday, keep an invite link beside the QR code |
| Hosting fails on judging day | The app works offline; add a "try a case" demo that needs no server. Keep it up until Jan 9 |

## 10. How it maps to judging (25% each)
- **Impact:** avoidable deaths, staff turnover, and one real voice
- **Technical execution:** the proven search rule, the merge test, encryption, the same engine in app and simulator
- **Creativity:** a search that knows when it's unsure, and a doctor question that gets followed up
- **Presentation:** a live link judges can try in 30 seconds, and results that include our losses
