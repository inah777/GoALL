# GoALL – Every Journey. Everyone.

GoALL is an inclusive public transport web app for Mauritius. It brings buses, vans, the metro and accessible transport into one place. During first-time setup, users say what accessibility needs they have, and the app turns on the right features: voice guidance, vibration alerts, visual notifications, larger text and high contrast.

Built with plain **HTML, CSS and JavaScript**. There is no framework and no build step, so it runs directly on GitHub Pages.

## Features
| Area | What it does |
|---|---|
| First-time setup | Splash → Welcome → Create profile → Disability question → Select needs → Personalise → Done |
| Personalisation | Recommended settings based on needs, with a live preview. Saved per user |
| Home | Time-based greeting, voice search ("Where to?"), transport mode tiles, live tracking, service alerts, recent trips |
| Plan a Journey | From/To, swap, preferred transport (All / Metro / Bus / Van / Accessible) |
| Route Options | Fastest / Fewest Transfers / Accessible tabs, a "Recommended" pick for the user, delay warnings |
| Route planner | Direct routes plus journeys with 1–2 transfers (`js/journey.js`) |
| Accessibility Details | Ramp / low floor, priority seating, audio, visual display, step-free, plus a stop-by-stop timeline |
| Live Tracking | Animated vehicle on an SVG map, next stop and ETA, spoken and vibrating stop announcements |
| Tickets | Saved journeys with a demo ticket code |
| Profile | Edit needs, toggle settings, test voice and vibration, reset app |

### Accessibility built in
- Voice output: Web Speech API (`speechSynthesis`)
- Voice input: `SpeechRecognition` (Chrome / Edge)
- Vibration: `navigator.vibrate` (Android browsers; iOS Safari doesn't support it)
- Visual toasts for every alert (helps deaf and hard-of-hearing users)
- Larger text scales the whole UI (`rem` based), and high contrast mode is available
- Keyboard and screen-reader friendly: focus moves to each screen's heading, ARIA roles on tabs, switches and radios, and `prefers-reduced-motion` is respected

## Project structure
```
index.html            all screens (single-page app)
css/style.css         styles + large-text / high-contrast themes
js/data.js            SAMPLE stops, routes, alerts (not real timetables)
js/journey.js         route planner (direct + transfers, sorting, recommendation)
js/accessibility.js   voice, vibration, toasts, settings
js/storage.js         localStorage + Firebase mirror
js/firebase-config.js Firebase config + wrapper (disabled until configured)
js/app.js             screen router and UI logic
assets/logo.svg       app icon
manifest.json         lets users "Add to Home Screen"
```

## Run locally
Open `index.html` in a browser, or serve the folder:
```bash
python3 -m http.server 8000   # then visit http://localhost:8000
```
Voice features need **https** or **localhost**.

## Publish on GitHub Pages
```bash
git init
git add .
git commit -m "GoALL first version"
git branch -M main
git remote add origin https://github.com/<your-username>/goall.git
git push -u origin main
```
Then on GitHub, open **Settings → Pages → Source: Deploy from a branch → main / (root)**.

## Connect Firebase
1. Create a Firebase project and add a **Web app**.
2. Paste the config into `js/firebase-config.js`.
3. Turn on **Authentication → Anonymous**.
4. Create a **Firestore** database.
5. In `index.html`, uncomment the three Firebase `<script>` tags.

Data is saved to `users/{uid}` and `users/{uid}/trips/{tripId}`. Suggested Firestore rules:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## Note
Routes, fares, times, alerts and live positions are **sample data** for demonstration only.
