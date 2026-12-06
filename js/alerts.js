/* ==========================================================
   alerts.js – live service alerts + weather warnings
   Firestore  alerts/{id}
     { type: delay|cancellation|diversion|roadworks|accessibility|weather|cyclone,
       title, body, routes:[routeId], stops:[stopId], delayMin,
       cycloneClass (1-4), active, createdAt, expiresAt }
   Posted from admin.html (or by drivers for their own route).
   Weather: Open-Meteo (free, no key) for rain / wind warnings.
   ========================================================== */

const Alerts = (function () {
  let list = [];
  let weather = null;
  let firstLoad = true;
  const subs = [];
  const SAMPLE = [
    { id: 's1', type: 'roadworks', title: 'Sample: roadworks near Rose Hill', body: 'Example alert shown while offline. Real alerts appear when connected.', routes: ['bus-pl-cp'], delayMin: 5, sample: true },
    { id: 's2', type: 'accessibility', title: 'Sample: lift check at Rose Hill Central', body: 'Example only.', routes: ['metro-l1'], stops: ['m-rose-hill'], sample: true }
  ];

  function cloud() { const c = window.GoALLCloud; return c && c.available ? c : null; }

  function start(onNew) {
    const c = cloud();
    if (!c) { list = SAMPLE.slice(); emit(); return; }
    c.db.collection('alerts').where('active', '==', true).onSnapshot(snap => {
      const now = Date.now();
      const fresh = [];
      snap.forEach(d => {
        const a = Object.assign({ id: d.id }, d.data());
        const exp = a.expiresAt && a.expiresAt.toMillis ? a.expiresAt.toMillis() : null;
        if (!exp || exp > now) fresh.push(a);
      });
      const added = firstLoad ? [] : snap.docChanges().filter(ch => ch.type === 'added').map(ch => fresh.find(a => a.id === ch.doc.id)).filter(Boolean);
      list = fresh.sort((a, b) => severity(b) - severity(a));
      firstLoad = false;
      emit();
      added.forEach(a => onNew && onNew(a));
    }, err => {
      console.info('[GoALL] alerts unavailable', err.code);
      list = SAMPLE.slice(); emit();
    });
  }

  function severity(a) {
    return { cyclone: 6, cancellation: 5, weather: 4, diversion: 3, delay: 3, accessibility: 2, roadworks: 2 }[a.type] || 1;
  }

  function emit() { subs.forEach(fn => fn(list)); }
  function onChange(fn) { subs.push(fn); fn(list); }

  function forRoutes(routeIds) { return list.filter(a => (a.routes || []).some(r => routeIds.includes(r)) || a.type === 'cyclone'); }
  function forStop(stopId) { return list.filter(a => (a.stops || []).includes(stopId)); }
  function delayFor(routeId) {
    return list.filter(a => (a.routes || []).includes(routeId) && a.delayMin).reduce((m, a) => Math.max(m, Number(a.delayMin) || 0), 0);
  }
  function cancelled() {
    const ids = new Set();
    list.filter(a => a.type === 'cancellation').forEach(a => (a.routes || []).forEach(r => ids.add(r)));
    return [...ids];
  }
  function cyclone() { return list.find(a => a.type === 'cyclone'); }

  /* ---------- Weather (Open-Meteo) ---------- */
  async function fetchWeather(lat, lng) {
    const key = 'goall.weather';
    try {
      const cached = JSON.parse(localStorage.getItem(key) || 'null');
      if (cached && Date.now() - cached.t < 20 * 60000) { weather = cached.w; return weather; }
    } catch (e) { /* ignore */ }
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat.toFixed(3) + '&longitude=' + lng.toFixed(3) +
      '&current=temperature_2m,precipitation,weather_code,wind_speed_10m,wind_gusts_10m' +
      '&hourly=precipitation_probability,precipitation&forecast_hours=3&timezone=Indian%2FMauritius';
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      const cur = d.current || {};
      const nextRain = Math.max(0, ...((d.hourly && d.hourly.precipitation) || [0]));
      const warnings = [];
      if ((cur.wind_gusts_10m || 0) >= 70) warnings.push('wStrongWind');
      if ((cur.precipitation || 0) >= 7 || nextRain >= 10) warnings.push('wHeavyRain');
      else if ((cur.precipitation || 0) >= 2 || nextRain >= 4) warnings.push('wRain');
      if ([95, 96, 99].includes(cur.weather_code)) warnings.push('wStorm');
      weather = { temp: cur.temperature_2m, rain: cur.precipitation, gusts: cur.wind_gusts_10m, code: cur.weather_code, warnings, time: cur.time };
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), w: weather })); } catch (e) { /* ignore */ }
    } catch (e) {
      console.info('[GoALL] weather unavailable', e.message);
    }
    return weather;
  }

  /* ---------- Push notifications (FCM) – optional ---------- */
  async function registerPush(settings) {
    const c = cloud();
    if (!c || !c.user || typeof FCM_VAPID_KEY === 'undefined' || !FCM_VAPID_KEY || !firebase.messaging || !firebase.messaging.isSupported()) return false;
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const token = await firebase.messaging().getToken({ vapidKey: FCM_VAPID_KEY, serviceWorkerRegistration: reg });
      if (token) {
        await c.db.collection('pushTokens').doc(token).set({
          uid: c.user.uid, routes: (settings && settings.watchRoutes) || [], lang: I18n.lang, updatedAt: c.ts()
        });
      }
      return !!token;
    } catch (e) { console.info('[GoALL] push registration failed', e.code || e.message); return false; }
  }

  return { start, onChange, get list() { return list; }, get weather() { return weather; },
           forRoutes, forStop, delayFor, cancelled, cyclone, fetchWeather, registerPush, severity };
})();
