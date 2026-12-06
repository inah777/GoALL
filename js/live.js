/* ==========================================================
   live.js – real-time vehicle positions
   Firestore collection  vehicles/{id}
     { routeId, dir, lat, lng, speed (m/s), heading, accuracy,
       source: 'driver' | 'crowd', vehicleNo, delayMin, updatedAt }
   Written by driver.html (official) or by passengers who choose
   to share their position while on board (crowd).
   ========================================================== */

const Live = (function () {
  const FRESH_SEC = 90;     // newer than this → "Live"
  const STALE_SEC = 600;    // older than this → ignored, use timetable
  const vehicles = {};
  const subs = [];
  let unsub = null;
  let shareWatch = null, shareTimer = null, shareInfo = null;

  function cloud() { const c = window.GoALLCloud; return c && c.available ? c : null; }

  function start() {
    const c = cloud();
    if (!c || unsub) return;
    const since = new Date(Date.now() - STALE_SEC * 1000);
    unsub = c.db.collection('vehicles').where('updatedAt', '>', since).onSnapshot(snap => {
      snap.docChanges().forEach(ch => {
        if (ch.type === 'removed') delete vehicles[ch.doc.id];
        else vehicles[ch.doc.id] = Object.assign({ id: ch.doc.id }, ch.doc.data());
      });
      subs.forEach(fn => fn(vehicles));
    }, err => console.info('[GoALL] live vehicles unavailable', err.code));
  }

  function onChange(fn) { subs.push(fn); }

  function ageSec(v) {
    const t = v.updatedAt && v.updatedAt.toMillis ? v.updatedAt.toMillis() : (v.updatedAt instanceof Date ? v.updatedAt.getTime() : v.clientTime || 0);
    return Math.max(0, (Date.now() - t) / 1000);
  }

  function routePoints(route) { return route.stops.map(id => Network.stops[id]); }

  /* Fractional stop index of a vehicle along its route (in list order) */
  function progress(v, route) {
    const loc = Geo.locateOnLine(v, routePoints(route));
    return loc.d < 800 ? loc.idx : null; // more than 800 m off the line → ignore
  }

  /* Metres along the route between two fractional indexes */
  function distAlong(route, fromIdx, toIdx) {
    const pts = routePoints(route);
    const a = Math.min(fromIdx, toIdx), b = Math.max(fromIdx, toIdx);
    let m = 0;
    for (let i = Math.floor(a); i < Math.ceil(b) && i < pts.length - 1; i++) {
      const seg = Geo.dist(pts[i], pts[i + 1]);
      const s = Math.max(a, i), e = Math.min(b, i + 1);
      m += seg * (e - s);
    }
    return m * (route.pathFactor || 1.3);
  }

  /* Speed estimate (m/min): blend live speed with measured/planned segment speed */
  function speedFor(route, v, idx) {
    const i = Math.max(0, Math.min(route.stops.length - 2, Math.floor(idx)));
    const segM = Geo.dist(Network.stops[route.stops[i]], Network.stops[route.stops[i + 1]]) * (route.pathFactor || 1.3);
    const segMinutes = Network.segMin[route.id][i];
    const planned = segM / segMinutes;                 // includes dwell time
    const liveSpeed = v && v.speed > 1.5 ? v.speed * 60 * 0.85 : null; // 15 % allowance for stops
    return liveSpeed ? (planned + liveSpeed) / 2 : planned;
  }

  /* Best live vehicle approaching stopIdx on route/dir. Returns {v, idx, age} or null */
  function approaching(routeId, dir, stopIdx) {
    const route = Network.routes[routeId];
    if (!route) return null;
    let best = null;
    Object.values(vehicles).forEach(v => {
      if (v.routeId !== routeId || Number(v.dir) !== dir) return;
      const age = ageSec(v);
      if (age > STALE_SEC) return;
      const idx = progress(v, route);
      if (idx === null) return;
      const before = dir === 0 ? idx <= stopIdx + 0.05 : idx >= stopIdx - 0.05;
      if (!before) return;
      const gap = Math.abs(stopIdx - idx);
      // prefer official driver data, then the closest
      const score = gap + (v.source === 'driver' ? 0 : 0.3) + age / 600;
      if (!best || score < best.score) best = { v, idx, age, score };
    });
    return best;
  }

  /* ETA in minutes from a live vehicle to stopIdx */
  function etaFrom(routeId, found, stopIdx) {
    const route = Network.routes[routeId];
    const m = distAlong(route, found.idx, stopIdx);
    const ageMin = found.age / 60;
    return Math.max(0, m / speedFor(route, found.v, found.idx) - ageMin);
  }

  /* Status of a ride leg's departure: live if a fresh vehicle is approaching, else scheduled */
  function legStatus(leg) {
    const found = approaching(leg.routeId, leg.dir, leg.fromIdx);
    const now = Clock.nowMin();
    const delay = Alerts.delayFor(leg.routeId);
    if (found) {
      const eta = etaFrom(leg.routeId, found, leg.fromIdx);
      return {
        kind: found.age <= FRESH_SEC ? 'live' : 'stale',
        etaMin: eta,
        at: now + eta,
        ageSec: found.age,
        source: found.v.source,
        vehicle: found.v,
        vehicleIdx: found.idx
      };
    }
    return { kind: 'scheduled', etaMin: Math.max(0, leg.start + delay - now), at: leg.start + delay, delay };
  }

  /* ---------- Passenger sharing (crowd-sourced GPS) ---------- */
  function startSharing(routeId, dir, onUpdate) {
    const c = cloud();
    if (!c || !c.user) return Promise.reject({ code: 'need-login' });
    if (!navigator.geolocation) return Promise.reject({ code: 'no-gps' });
    stopSharing();
    const id = 'crowd_' + c.user.uid;
    shareInfo = { id, routeId, dir, started: Date.now() };
    let last = 0;
    shareWatch = navigator.geolocation.watchPosition(pos => {
      if (Date.now() - last < 12000) return;          // at most every 12 s
      last = Date.now();
      const data = {
        routeId, dir, source: 'crowd', uid: c.user.uid,
        lat: pos.coords.latitude, lng: pos.coords.longitude,
        speed: pos.coords.speed || 0, heading: pos.coords.heading || 0, accuracy: pos.coords.accuracy,
        updatedAt: c.ts(), clientTime: Date.now()
      };
      c.db.collection('vehicles').doc(id).set(data).catch(e => console.warn('share failed', e.code));
      onUpdate && onUpdate(data);
    }, err => { onUpdate && onUpdate(null, err); }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
    shareTimer = setTimeout(stopSharing, 90 * 60000);   // safety stop
    return Promise.resolve(id);
  }

  function stopSharing() {
    if (shareWatch !== null) navigator.geolocation.clearWatch(shareWatch);
    clearTimeout(shareTimer);
    const c = cloud();
    if (shareInfo && c) c.db.collection('vehicles').doc(shareInfo.id).delete().catch(() => {});
    shareWatch = null; shareInfo = null;
  }

  function isSharing() { return !!shareInfo; }

  /* ---------- Reports ---------- */
  function report(data) {
    const c = cloud();
    const doc = Object.assign({ createdAt: c ? c.ts() : new Date(), status: 'open', uid: c && c.user ? c.user.uid : null, lang: I18n.lang }, data);
    if (!c) {
      // keep it until we are online again
      const q = Store.pref('pendingReports') || []; q.push(Object.assign({}, doc, { createdAt: Date.now() })); Store.pref('pendingReports', q);
      return Promise.resolve('queued');
    }
    return c.db.collection('reports').add(doc);
  }

  return { start, onChange, vehicles, approaching, etaFrom, legStatus, progress, distAlong, ageSec,
           startSharing, stopSharing, isSharing, report, FRESH_SEC, STALE_SEC };
})();
