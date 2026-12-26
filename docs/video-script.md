# Video script

**Limit: under 3 minutes. Target: 2:45.** Lines marked `>` are spoken. Upload to YouTube or Vimeo with embedding on.

Every `____` is a number we don't have yet. **Fill it from the final run, or cut the line. Never guess.**

Keep this on screen in every app shot: **"Maya is a made-up child."**

## 0:00 to 0:22: The search changes its mind
**Show:** the Next check screen. Tap Didn't help and a different check appears. Jump ahead: an earlier check comes back and this time it helps.

> Maya is a child who can't speak, so she can't tell us what's wrong. Her new aide met her this morning. NextCheck gives him one thing to check. It doesn't help, so the app changes its mind. Later, it asks for a second look at something he already tried. This time, that was it.

*Record a real run and change these words to match what the app does. Don't stage it.*

## 0:22 to 0:42: The problem
**Show:** plain text on screen, with both sources.

> In a study of 56 carers, no sign of distress pointed to one cause. And the person who knows Maya best may be gone. In 2024, turnover among US staff who support disabled adults was 37 percent.

## 0:42 to 0:57: KNOW
**Show:** the Their normal screen.

> So we start with her normal. How she shows she's happy. How she shows pain. What has caused trouble before. A new caregiver can read it on one screen.

## 0:57 to 1:32: FIND and the handoff
**Show:** red flags, then a check with its reason. Second phone picks up with the tried list. Turn on airplane mode.

> Emergency signs always come first. Then one check, with the reason, and how sure the app is. A pain check always comes within the first two.

> When someone else takes over, they see what's been tried. Nobody starts blind. It works with no signal, and the server can't read Maya's records. It can still see when they're sent.

> No AI model picks the check. A caregiver needs an answer we can explain and test.

## 1:32 to 1:52: TELL
**Show:** the doctor page, then "Did anyone act on this?"

> For the doctor, one page: what's normal, what changed, what was tried, and one clear question. A week later, the app asks: did anyone act on this?

## 1:52 to 2:07: NOTICE and LEARN
**Show:** daily taps, then "Try the pattern finder" on the Lab page (Rosa, then Ana). **Label: "Made-up data."** The page says so too.

> Quick daily taps show when something is different for her. Over time, the app looks for repeating links. Most of the time it says: not enough data yet.

## 2:07 to 2:32: Results
**Show:** both tables, app and comparison side by side. **Labels: "Simulated. The rates are our guesses, not patient data." and "Role-play with friends. Too small to prove anything."**

> In simulation, the app lost. It solved 42 percent within 30 minutes. A sensible caregiver solved 48. For pain, it was 41 against 45. Given an hour, the app passed one caregiver, but not two.

*Numbers: seed 2, app beliefs wrong by 0.4, from `apps/web/public/sim.json`. By an hour it was 58 against 53, and two caregivers solved 64. Show the two-caregiver row on screen. If the engine changes, rerun and update this line.*

> With friends acting out cases, the app solved ____ of ____, and paper solved ____ of ____. The app did worse at ____.

## 2:32 to 2:45: What it can't do
**Show:** the app's home screen and the live link.

> NextCheck is for children only, for now. Adults come later. It doesn't diagnose, and it hasn't been tested with real caregivers. It gives the next person somewhere to start.

---

## If something gets cut
| Cut | Change |
|---|---|
| LEARN | Drop "Over time..." to the end of that part |
| NOTICE | Drop "Quick daily taps...". If LEARN is gone too, drop the whole part |
| Live sync | Show the QR code handoff. Keep "they see what's been tried" only if the QR code carries the tried list |
| Sureness label | Drop "and how sure the app is" |
| Role-play not run | Drop that paragraph and say "We haven't tested this with people yet" |

## Check before recording
- [ ] Every blank is filled from a saved result, or its line is gone
- [ ] Simulation numbers match `apps/web/public/sim.json` (seed 2), made by the engine we shipped
- [ ] The place where the app lost is said out loud. If it lost nowhere, say "This group is too small to prove anything" instead
- [ ] Airplane mode, the handoff and the encryption all work in the version shown
- [ ] If a real caregiver gave feedback, the last part says so, with their permission
- [ ] No real names, faces or health data on screen
- [ ] Final length is under 3:00

**Don't say:** "the app beats caregivers", "pain found 9 minutes sooner", "the cause is usually medical", "faster handoffs", "HIPAA", or "nothing else does this". If asked, say "we found none that join these parts".

## Sources for the spoken facts (checked Dec 23, 2026)
- Study of 56 carers and 25 patients with severe communication difficulties, not children in particular: Regnard and others, 2007. https://doi.org/10.1111/j.1365-2788.2006.00875.x
- 37% turnover, 2024, 26 states and DC, staff who support adults with intellectual and developmental disabilities: National Core Indicators. https://www.paproviders.org/national-core-indicators-shares-state-of-the-workforce-report
