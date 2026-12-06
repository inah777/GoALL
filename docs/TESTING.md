# GoALL – Test plan

Three kinds of testing are needed for the report: screen reader testing, usability testing with real users (including disabled users), and accuracy testing of arrival times.

---

## 1. Screen reader testing (TalkBack and VoiceOver)

### Set-up
| Phone | Screen reader | How to turn on |
|---|---|---|
| Android (Chrome) | TalkBack | Settings → Accessibility → TalkBack → On (or hold both volume keys 3 s) |
| iPhone (Safari) | VoiceOver | Settings → Accessibility → VoiceOver → On (or triple-click side button) |

Basic gestures: swipe right/left = next/previous item, double-tap = activate, two-finger swipe up (TalkBack) / two-finger swipe down (VoiceOver) = read everything.

### Checklist – tick each on both phones
| # | Check | Android | iPhone | Notes |
|---|---|---|---|---|
| 1 | Welcome: language picker, slides, dots and the three buttons are all announced with names | ☐ | ☐ | |
| 2 | Sign-up form: every field announces its label; errors are read out when Create account fails | ☐ | ☐ | |
| 3 | Setup: radio buttons announce “selected / not selected”; checkboxes announce checked state | ☐ | ☐ | |
| 4 | Personalise: each switch announces name + on/off | ☐ | ☐ | |
| 5 | Every new screen: focus moves to the screen title and it is read | ☐ | ☐ | |
| 6 | Plan: From / To / Leave selects announce their label and current value | ☐ | ☐ | |
| 7 | Route options: each card reads one full sentence (option number, line, minutes, departure time, recommended) | ☐ | ☐ | |
| 8 | Live vs Scheduled is spoken on each route card | ☐ | ☐ | |
| 9 | Accessibility details: Yes / No / Not confirmed is spoken for each feature (not just “image”) | ☐ | ☐ | |
| 10 | Tracking → Text tab: the journey can be followed stop by stop without the map | ☐ | ☐ | |
| 11 | Next stop / arrival changes are announced automatically (live region) | ☐ | ☐ | |
| 12 | Report dialog: focus is trapped in the dialog; Cancel and Send work | ☐ | ☐ | |
| 13 | Bottom navigation: current tab is announced as “current page” | ☐ | ☐ | |
| 14 | Voice control button (when on) is announced and works with double-tap | ☐ | ☐ | |
| 15 | Larger text: nothing is cut off or overlaps at the largest system font size | ☐ | ☐ | |
| 16 | High contrast: all text is readable; borders visible | ☐ | ☐ | |

Record any problem as: screen, what you did, what was announced, what you expected.

### Already checked automatically (Chromium, Playwright)
- No button, input, select or link without an accessible name on any of 13 screens.
- No touch target smaller than 24 × 24 px.
- Welcome screen fits without vertical scrolling at 320 × 568 with Larger text on.

Automatic checks do **not** replace real screen reader testing.

---

## 2. Usability testing with real users

### Participants
Aim for 8–12 people. 5 per group finds most problems.
- 3+ wheelchair or mobility-aid users
- 3+ blind or low-vision users (TalkBack/VoiceOver users)
- 2+ deaf or hard-of-hearing users
- 2+ people without a disability (comparison group)
Recruit through disability associations, the university disability office, or bus users at Rose Hill / Curepipe stations.

### Ethics
- Get university ethics approval **before** testing.
- Participant information sheet + signed consent (or recorded verbal consent for blind participants).
- No names stored with results; use P01, P02…
- Participants can stop at any time.

### Tasks (time each one, note errors and help needed)
1. Create an account and set up GoALL for your needs.
2. Find a step-free journey from Curepipe Central to Port Louis Victoria.
3. Tell me whether the departure time is live or scheduled, and when it was updated.
4. Open the accessibility details for that journey and say whether audio announcements are available.
5. Select the route and follow it using the Text view (or the map).
6. Report that the bus location is wrong.
7. Check if there are any service alerts.
8. Change the app language to Kreol Morisien.
9. (Voice users) Using only voice control, plan a trip to Rose Hill and choose option 1.

### Measures
| Measure | How |
|---|---|
| Task success | completed / completed with help / failed |
| Time on task | stopwatch |
| Errors | count wrong taps / wrong screens |
| Satisfaction | **SUS** – Profile → Give feedback (results in admin.html → Feedback, CSV export) |
| Comments | think-aloud notes + final interview |

SUS above 68 is above average; above 80 is good.

### Short interview
1. What was easiest? What was hardest?
2. Did you trust the arrival times? Why or why not?
3. Was “Live” vs “Scheduled” clear?
4. What would stop you using GoALL every day?

---

## 3. Arrival-time accuracy

Measures whether the problem in the project (inaccurate times) is improved.

1. A driver runs `driver.html` on a real trip (or a tester on board shares location).
2. At chosen stops, a tester on the platform records:
   - the ETA GoALL shows 10, 5 and 2 minutes before arrival, with its label (Live / Scheduled)
   - the real arrival time.
3. Error = predicted − actual (minutes). Report mean absolute error (MAE) for Live and for Scheduled.
4. Repeat after a week of driver data. `segmentStats` should make Scheduled times closer to reality.

| Stop | Label | Predicted | Actual | Error (min) |
|---|---|---|---|---|
| | | | | |

Passenger reports (wrong location / wrong time / bus did not come) in admin.html → Reports are a second source of accuracy evidence.
