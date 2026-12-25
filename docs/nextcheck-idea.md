# NextCheck (working name): GenHacks entry

Status: **CHOSEN by Sid, Dec 23, 2026.** Widened the same evening from one tool to a system covering the whole area, built around what the research has not solved.
Deadline: Sat Dec 26, 2026, 5:00 PM ET. Health track.

## One sentence
NextCheck helps the people caring for someone who can't speak to know what's normal, notice a change, find the cause, learn the pattern, and get a doctor to act.

## Who it is for
Parents, school aides, sitters, group-home staff and nurses caring for people who use few or no words. First group: nonspeaking children and adults with several caregivers.

## What the research has not solved
| # | Limitation | Evidence | What we do about it |
|---|---|---|---|
| 1 | Signs of distress don't reveal the cause, and each person's signs differ | DisDAT study: 56 carers, 25 patients. No sign was specific to a cause; different carers noticed different signs. https://doi.org/10.1111/j.1365-2788.2006.00875.x | Never guess the cause from behaviour. Record each person's own signs, then search by checking. |
| 2 | Pain checklists are hard to use day to day | 2026 review: time-consuming, need training, scoring varies by observer, no gold standard. Some parents said the key sign was a child going quiet. https://doi.org/10.3389/fpain.2026.1751604 | Short personal questions, including "quieter than usual". No invented pain score. |
| 3 | Wearables predict when, not why | 70 young inpatients with autism: outbursts predicted 3 minutes ahead (AUROC 0.80). 8 of the 86 enrolled would not wear the band. https://doi.org/10.1001/jamanetworkopen.2023.48898 | Work on the "why". No wearable needed. |
| 4 | A health record alone didn't change care | Review of 7 articles: carried records led to more discussion and knowledge, but no short-term rise in healthcare activity. https://doi.org/10.1111/jir.12104 | The doctor page ends in one clear question, and the app tracks whether it was answered. |
| 5 | Noticing illness isn't enough if nobody acts | Carers liked RESTORE2 Mini, but said its benefits won't be realised unless hospital staff are trained too. https://researchportal.northumbria.ac.uk/en/publications/an-exploration-and-evaluation-of-mechanisms-to-aid-recognition-of/ | Same page: what changed from this person's normal, what was tried, what is being asked. |
| 6 | Knowledge leaves with the caregiver | US disability support staff, 2024: 37% turnover; 64% of leavers had been there under a year. https://www.paproviders.org/national-core-indicators-shares-state-of-the-workforce-report | One shared record that any new caregiver can use in a minute. |
| 7 | These people are left out of research | 301 autism studies: 94% of participants had no intellectual disability. https://pmc.ncbi.nlm.nih.gov/articles/PMC6397505/ | Say our starting numbers are guesses. Learn from each person. |

Why it matters: 39.5% of deaths of adults with severe or profound intellectual disability in an English dataset were avoidable (https://doi.org/10.1371/journal.pmed.1005029). Constipation is reported in up to 40% of people with intellectual and developmental disabilities and is often missed (https://doi.org/10.1155/2021/3248052).

## The system: five parts, one shared record
1. **KNOW (their normal).** A 10-minute parent interview: how they show happy, upset and unwell; what has caused trouble before; what helps; the family's emergency plan. A new caregiver sees it on one screen. *Gaps 1, 6.*
2. **NOTICE (before).** A 10-second daily check: ate, drank, slept, toilet, same as usual? It compares the person with their own normal and says "this is different", never "this is an illness". *Gaps 2, 5.*
3. **FIND (during).** The original NextCheck. Tap "Something's wrong" and get ONE next check with a reason. Tap Helped, Didn't help or Couldn't try. Checks carry over when someone else takes over. *Gaps 1, 3, 6.*
4. **LEARN (after).** Looks across episodes for a repeating link, such as days without a stool. Says "worth asking about", with the evidence. *Gap 7.*
5. **TELL (the doctor).** One page: their normal, what changed, what was tried, what helped, one clear question. Later it asks "Did anyone act on this?" *Gaps 4, 5.*

Each part feeds the next: KNOW sets the starting odds for FIND, NOTICE supplies its clues, FIND creates the data for LEARN, and all of it fills TELL.

## What to build in the time left
- **Deep:** FIND, with the shared handoff on two phones.
- **Working but simple:** KNOW and TELL.
- **Thin:** NOTICE (a few yes/no taps against their normal) and LEARN (shown on made-up data, labelled as made up).
- **Left out:** camera, wearable, sound translator, chatbot advice.

## Tests so far (all simulated; the rates are my assumptions, not patient data)
**A. FIND, run on the engine that ships (Dec 23, seed 2).** 8,000 episodes per row, 13 causes, plus 15% of episodes whose cause isn't on the list. Saved in `apps/web/public/sim.json`; rerun with `pnpm --filter sim bench`.

| Who is searching | Fixed within 15 min | Within 30 min | Within 60 min | Pain fixed within 30 min |
|---|---|---|---|---|
| Sensible caregiver, alone | 40% | 48% | 53% | 45% |
| Sensible caregivers, second one starts over after 4 checks | 40% | 55% | 64% | 53% |
| App, exact beliefs | 32% | 45% | 60% | 46% |
| App, beliefs wrong by 0.4 | 28% | 42% | 58% | 41% |
| App, beliefs wrong by 0.8 | 22% | 35% | 50% | 34% |

Gaps under about 2 points are noise. Our numbers are guesses, so quote the 0.4 row, not the exact one.

- **At 30 minutes the app loses to a sensible caregiver,** and by more to two of them.
- **At 60 minutes it beats one caregiver,** unless its beliefs are badly wrong. It never beats two.
- **For pain it also loses.** With exact beliefs it ties with one caregiver.
- **Why:** the simulated caregivers get a clue from behaviour that the app never sees: right about 40% of the time when the cause is on the list, and random 20% of the time. Gap 1 says real clues like that are shaky. They also start from a good order of checks, which makes them hard to beat.
- **Remembering what was ruled out is not proven to save time.** Starting over did better than one caregiver alone, because a second look catches missed causes, and the second person gets a fresh clue. So the engine must recommend second looks, and the handoff is sold as "nobody starts blind", not "faster".
- **When the cause isn't on the list,** the app usually says "get help" because 30 minutes have passed, not because it noticed.

**B. LEARN.** Chance of spotting one hidden cause behind 40-60% of episodes, with false flags held to about 5%.

| Logging | 12 episodes | 20 | 30 | 45 |
|---|---|---|---|---|
| Little logging, 8 suspects, 20% forgotten | 14% | 28% | 42% | 58% |
| Daily logging, 4 suspects, 5% forgotten | 35% | 54% | 71% | 86% |

*This table is from an earlier simulation, not the code we ship. Use the numbers on the Lab page.*

So LEARN is slow, and only useful with a short suspect list and easy daily logging. It must say "not enough data yet" most of the time.

### Corrections to the earlier version of this plan
- An older table here said the engine fixed 62% within 30 minutes and beat a sensible caregiver. That was an earlier simulation, not the engine we ship. Don't use it.
- The old handoff table said the app beat starting over (21.8 vs 29.5 minutes). It left out that starting over solved MORE episodes (65.0% vs 56.5%).
- Its "minutes to the cause" counted unsolved episodes, so the label was wrong.
- "Pain found 9 minutes sooner" was against a plain fixed list. Don't use it.
- "The cause is usually medical" was too strong. The 75% figure covers people already referred to a specialist psychiatric service, and appears to come from a 1997 study (Ryan and Sunada, Gen Hosp Psychiatry). It is not all nonspeaking people.

## Tech stack
Full details and tasks are in `docs/nextcheck-build-plan.md`, which wins if the two differ.
- App: installable web app (React and Vite), works offline.
- Engine: Bayesian odds over causes, personal starting odds from KNOW, ranked by chance of helping per minute, with second looks allowed. TypeScript only, and the simulator runs the same code.
- Hard rule, enforced by tests: a pain cause is always checked early.
- LEARN: matched comparison of episodes with calm days, permutation test, correction for checking several suspects.
- Shared record: FastAPI, PostgreSQL, WebSockets, encryption, offline merge as an append-only event log.
- No AI model decides checks.

## Who else is out there
- **Health Risk Screening Tool (IntellectAbility):** 22-item risk screening for people with intellectual and developmental disabilities, over 129,000 people. The biggest name here. Periodic scoring by care teams, not help in the moment.
- **RESTORE2 Mini (NHS):** signs that someone is getting sicker. Free, but may not be altered, so don't copy it.
- **Afetilu, CareLogger, Care3:** logs and doctor summaries. CareLogger also spots patterns. So a log plus a report is NOT original on its own.
- **MedConcerns:** lets the person report symptoms with pictures. Needs them to be able to choose.
- **Hackathon projects:** Waby, Roamly, Meltdown Pattern Predictor, Cleo, CalmPath, AnakUnggul, KnowMe, Hum.
- US patent 11,776,373 covers suggesting ways to relieve child distress and updating from results.
- **Our difference:** the step-by-step search, joined to the person's normal and to a doctor question that gets followed up. Say "we found none that join these", not "there are none".

## Safety
- Not a diagnosis. Never suggests a medicine or dose. Never says "nothing is wrong".
- Red flags skip everything and show the family's emergency plan. The list must come from a published source or a clinician.
- One success never makes the app certain.
- **Pain checklist:** the NCCPC-R (Breau et al.) is free to copy for clinical use or not-for-profit-funded research. A hackathon app may not fit that, and a 30-second version is not validated. Use our own plain questions with no score unless the authors agree.
- No real person's health data in the demo.

## Evidence to collect by Dec 25
- **Role-play, 5-10 friends:** each solves hidden-cause cases with and without the app, order swapped, including one handoff. Measure solved cases, time and how lost the second person felt.
- **One real voice:** a parent, special-ed teacher or aide says what is wrong with it.

## Build order
See the schedule in `docs/nextcheck-build-plan.md`. Submit by noon on Dec 26.

Cut in this order if late: LEARN, NOTICE, live sync (use a QR code handoff instead). Never cut FIND, KNOW or TELL.

## Video (3 min)
1. 0:00 Someone is in distress. A new caregiver has no idea what is normal.
2. 0:20 KNOW: their normal on one screen.
3. 0:40 FIND, with a handoff between two phones.
4. 1:30 TELL: the page and its one question. Then "Did anyone act on this?"
5. 2:00 NOTICE and LEARN, on labelled made-up data.
6. 2:25 Role-play and simulation results, including where it did not win.
7. 2:45 What it can't do.
