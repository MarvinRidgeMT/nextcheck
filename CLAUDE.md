# NextCheck

A phone app that tells a caregiver what to check next when someone who can't speak is upset. GenHacks entry, health track. Submit by noon on Sat Dec 26, 2026 (hard deadline 5:00 PM ET).

## Read first
- `docs/nextcheck-build-plan.md`: the plan. It has the types, function signatures, tests and commit messages for every task.
- `docs/nextcheck-idea.md`: the spec and the research. If the two differ on technical details, the build plan wins.

Read only the task you are on, plus sections 2 to 5 of the plan when that task uses them.

## Task order (one person doing all three streams)
The plan's table assumes three people. Working alone, go in this order, because each task needs the ones before it:

1. ~~Repo setup~~ Done on Dec 23. The packages are empty apart from one placeholder test each.
2. Task 1: decision engine
3. Task 4: event log, clock, encryption
4. Task 5: app shell and FIND screens. **Checkpoint Thu 3 PM: one full episode works on one phone.** If not, drop Task 8.
5. Task 9, first item only: put a tiny version online
6. Task 3: server
7. Task 7: two phones. **Checkpoint Thu 10 PM: two phones share an episode.** If not, drop live sync and hand over by QR code.
8. Task 6: their normal, changes, doctor page
9. Task 2: simulator
10. Task 8: patterns and Lab page

No new features after Fri 6 PM. Cut in this order: LEARN, NOTICE, live sync, sureness label. Never cut red flags, the pain guard, FIND, KNOW or TELL.

## Commands
Run from the top folder.

| Command | Does |
|---|---|
| `pnpm test` | all TypeScript tests |
| `pnpm --filter engine test` | one package's tests (`engine`, `log`, `sim`, `web`) |
| `pnpm typecheck` | type check |
| `pnpm dev` | phone app at http://localhost:5173 |
| `pnpm e2e` | browser tests against the built app |
| `pnpm api` | server at http://localhost:8000 |
| `pnpm test:api` | server tests |

Local PostgreSQL databases: `nextcheck_dev` and `nextcheck_test`. Addresses are in `.env.example`.

**Testing on a real phone needs an HTTPS address.** Browsers turn off encryption (`crypto.subtle`) and offline mode on plain `http://` addresses other than localhost, so opening the Mac's network address on a phone will not work. Use the deployed version.

## How to work
- One task at a time. Write the failing tests listed for the task, run them, see them fail, then write the code.
- A task is done when its tests pass and you have shown the output. Then tick its boxes in the plan and commit with the message the plan gives.
- Stop after each task and say what works, what doesn't, and how to try it by hand.
- If the plan is wrong or unclear, say so and suggest the smallest fix. Don't quietly do something different.
- Never weaken or delete a test to make it pass.

## Rules that can't be broken
- Never diagnose, name a medicine or dose, or say "nothing is wrong".
- Red flags are asked before any check. Read https://medlineplus.gov/ency/patientinstructions/000594.htm yourself, cover every emergency sign on it in our own words, and link to it. It is about children only.
- A pain check is always within the first two completed checks. "Couldn't try" doesn't count.
- Unknown is not "no". Missing logs change nothing.
- Screens never change state directly. They append an event, and state is rebuilt by replaying events.
- `packages/engine` has no dependencies and never uses the network, the screen, the clock or `Math.random`. Time and seeds are passed in.
- FIND, KNOW, NOTICE, LEARN and TELL all work with no network.
- The server never sees readable data. Don't log event bodies or tokens.
- No real person's health data anywhere. The demo person is made up and labelled as made up.
- Label every simulated number as simulated, and report results where the app loses.
- Don't copy wording from the NCCPC-R or RESTORE2.
- No AI model decides what to check.

## Screens
One-handed use: buttons at least 56 px, text at least 18 px, plain words, never colour alone.

## For Devpost
Keep `docs/credits.md` up to date with every AI tool, API, template and open-source package used.
