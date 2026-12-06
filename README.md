# GoALL – Every Journey. Everyone.

An inclusive public transport web app for Mauritius. It combines bus and Metro Express, shows live or scheduled arrival times honestly, and adapts to each passenger's accessibility needs.

Built with plain **HTML, CSS and JavaScript**, with no build step. Firebase is used for accounts, live data and alerts, and the app is hosted on GitHub Pages.

## Look & feel
- **Island Night palette:** navy `#1E3A8A` / `#0B1B4D`, sunshine yellow `#FACC15`, ink `#0B1220`, ground `#F7F9FC`. Every text pair passes WCAG AA. Focus rings are navy with a yellow outline. Line colours were darkened so white text on them passes 4.5:1.
- **Dodo mascot** (`js/dodo.js`): an original SVG with walk, wave, hop and idle poses, plus umbrella, sunglasses and confetti. Animations are CSS only and switch off when the phone asks for reduced motion.
- **Animated weather card:** sun, moon, clouds, rain, wind and lightning, a travel tip, the next 6 hours, and a dodo with an umbrella when it rains.
- **Maps everywhere** (`js/maps.js`): home ("Around you" with live vehicles), plan preview, journey details, stop, nearby and tracking. Online they use OpenStreetMap; offline they draw a night-style map of Mauritius.

## The three apps
| Page | Who | What |
|---|---|---|
| `index.html` | Passengers | Plan, compare, track, alerts, accessibility features |
| `driver.html` | Drivers / operators | Sends the vehicle's GPS, reports delays and cancellations, records real stop positions |
| `admin.html` | GoALL team | Alerts (incl. cyclone), reports, live vehicles, stop accessibility, network data, drivers, SUS feedback |

## How each problem is addressed
| Problem | Feature |
|---|---|
| Inaccurate GPS / arrival times | Each time is labelled **Live** or **Scheduled**, with “updated X s ago”. ETA blends the vehicle's speed with **measured** stop-to-stop times (`segmentStats`). Passengers can **report** wrong locations or times. |
| Operators without tracking | **Timetable fallback** (clearly marked). **Driver app** sends phone GPS, so no hardware is needed. Passengers can **share the bus location** from on board (anonymous, auto-stops after 90 min). |
| Fragmented information | One **network database** (Firestore `network/current`) for all operators and the Metro. Planner handles **walking + transfers**. GTFS converter for official data. |
| Disruptions | **Live alerts** from admin and drivers, **push/system notifications**, **automatic reroute** when a line is cancelled, **weather warnings** (Open-Meteo) and **cyclone alerts**. |
| Accessibility | **Text version of the map**, **full voice control**, “bus arriving” alerts, **distinct vibration patterns**, **stop accessibility details** (Yes / No / Not confirmed), **English / Français / Kreol Morisien**, larger text, high contrast, **works offline**. |

## Data – what is real and what is not
- **Metro Express:** the 20 stations on Line 1 (Place d'Armes – Curepipe Central) and the Rose Hill – Réduit branch are real names in real order. Coordinates are **approximate** (`"approx": true`); a driver can record exact positions.
- **Bus lines:** the terminals are real towns, but the 9 lines are **representative**. No public GTFS feed for Mauritius was found. Replace them with NTA data via `tools/gtfs_to_network.py` or admin → Network → Upload JSON.
- **Timetables:** frequencies are **assumed** (`"assumed": true`), so the app always labels them **Scheduled**.
- **Fares:** metro fares come from public 2020–21 sources (free for disabled passengers). Bus fares are estimated from distance and shown with an asterisk.
- **Accessibility:** metro stations are step-free (public information). Bus stops are **Not confirmed** until someone verifies them in admin → Stops.

## Firebase setup (one time)
Project: `goall-2b7fe` (config already in `js/firebase-config.js`).

1. **Authentication → Sign-in method:** enable **Email/Password** and **Anonymous**. Phone needs the Blaze plan (SMS is billed); if it's off, the app tells users to use email.
2. **Authentication → Settings → Authorized domains:** add `<username>.github.io`.
3. **Firestore → Rules:** paste the contents of `firestore.rules` and click Publish.
4. **Make yourself admin:** sign up in the app with email, open `admin.html`, copy the ID it shows, then in Firestore create the collection `admins` → document ID = that ID (no fields needed). Reload admin.html.
5. **admin.html → Network → “Publish data/network.json to cloud”.**
6. **Drivers:** the driver signs up in the app, opens `driver.html`, and sends you their ID. Add it in admin → Drivers.
7. *(Optional)* **Real push when the app is closed:**
   - Get a VAPID key: Project settings → Cloud Messaging → Web Push certificates → Generate. Paste it into `FCM_VAPID_KEY`.
   - Deploy `functions/` (needs the Blaze plan; see the comment in `functions/index.js`).
   - Without this, alerts still appear in-app and as system notifications while GoALL is open.

## Collections
`users/{uid}` (+ `trips`), `network/current`, `segmentStats`, `vehicles`, `alerts`, `reports`, `feedback`, `pushTokens`, `admins`, `drivers`

## Network data format
```json
{ "stops":  [{ "id": "m-rose-hill", "name": "Rose Hill Central", "lat": -20.239, "lng": 57.469, "type": "metro",
               "a11y": { "stepFree": true, "ramp": true, "lift": true, "shelter": true, "seating": true,
                         "tactile": null, "lighting": null, "audio": null } }],
  "routes": [{ "id": "metro-l1", "mode": "metro", "name": "Metro Line 1", "shortName": "M1", "color": "#7c3aed",
               "stops": ["m-place-darmes", "..."], "speedKmh": 40,
               "service": { "start": "05:30", "end": "22:00", "base": 10, "headways": [{ "from": "06:30", "to": "09:00", "min": 6 }] },
               "features": { "wheelchair": true, "priority": true, "audio": true, "visual": true },
               "fare": { "type": "metro" } }] }
```
`true` = yes, `false` = no, `null` = not confirmed.

## Project structure
```
index.html  driver.html  admin.html  sw.js  manifest.json  firestore.rules
css/style.css  css/ops.css
data/network.json            bundled network (fallback + seed)
js/icons.js                  shared icon sprite
js/firebase-config.js        Firebase init
js/i18n.js                   English / French / Kreol strings
js/geo.js                    distance, projection, time helpers
js/network.js                loads network, builds timetables
js/planner.js                time-dependent Dijkstra + alternatives
js/live.js                   live vehicles, ETA, sharing, reports
js/alerts.js                 alerts, weather, push registration
js/accessibility.js          voice, vibration patterns, notifications
js/voice.js                  voice commands
js/auth.js  js/storage.js    accounts and saved data
js/app.js                    passenger UI
js/driver.js  js/admin.js
functions/                   optional push Cloud Function
tools/gtfs_to_network.py     GTFS → network.json
docs/TESTING.md              TalkBack/VoiceOver, usability, accuracy test plans
```

## Updating the live site
The app works offline because of `sw.js`. **After changing any file, bump `VERSION` in `sw.js`**, or phones will keep the old copy.

## Run locally
```bash
python3 -m http.server 8000   # http://localhost:8000
```
Location, voice and service workers need **https** or **localhost** (GitHub Pages is https).

## Known limits
- Lines on the map join stops in order; they don't follow exact roads.
- Kreol voice uses a French voice (no Kreol voice exists in browsers). Kreol text should be reviewed by a native speaker.
- iPhones don't support vibration from websites.
- Speech recognition works in Chrome/Edge (Android, desktop) and recent Safari.
