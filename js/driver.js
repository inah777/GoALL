/* ==========================================================
   driver.js – GoALL Driver
   Sends the vehicle's GPS to Firestore vehicles/{uid} and
   records real stop-to-stop times in segmentStats so the
   passenger app's arrival predictions improve over time.
   ========================================================== */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const C = window.GoALLCloud;
  let user = null, route = null, dir = 0, watch = null, wakeLock = null;
  let lastSent = 0, delayMin = 0;
  let lastStop = null;      // {idx, time} last stop we were at
  let lastPos = null;

  function show(id) { ['loginBox', 'notDriver', 'setupBox', 'runBox'].forEach(x => { $('#' + x).hidden = x !== id; }); }

  if (!C.available) { $('#foot').textContent = 'Cannot reach GoALL servers. Check your connection.'; return; }

  C.onUser(async u => {
    user = u;
    $('#signOut').hidden = !u || u.isAnonymous;
    if (!u || u.isAnonymous) { show('loginBox'); return; }
    const [d, a] = await Promise.all([C.db.collection('drivers').doc(u.uid).get(), C.db.collection('admins').doc(u.uid).get()]).catch(() => [{}, {}]);
    if (!(d.exists || a.exists)) { $('#myUid').textContent = u.uid; show('notDriver'); return; }
    await Network.load();
    fillRoutes();
    show('setupBox');
    $('#foot').textContent = 'Signed in as ' + u.email;
  });

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    $('#loginErr').textContent = '';
    try { await C.auth.signInWithEmailAndPassword($('#email').value.trim(), $('#pass').value); }
    catch (err) { $('#loginErr').textContent = 'Sign in failed: ' + (err.code || err.message); }
  });
  $('#signOut').addEventListener('click', async () => { await endTrip(); C.auth.signOut(); });

  function fillRoutes() {
    const rs = Object.values(Network.routes);
    $('#routeSel').innerHTML = rs.map(r => `<option value="${r.id}">${r.name} – ${r.longName || ''}</option>`).join('');
    const sync = () => {
      const r = Network.routes[$('#routeSel').value];
      const a = Network.stopName(r.stops[0]), b = Network.stopName(r.stops[r.stops.length - 1]);
      $('#dirSel').innerHTML = `<option value="0">Towards ${b}</option><option value="1">Towards ${a}</option>`;
    };
    $('#routeSel').onchange = sync; sync();
  }

  $('#startBtn').addEventListener('click', async () => {
    if (!navigator.geolocation) { alertBox('This device has no GPS.'); return; }
    route = Network.routes[$('#routeSel').value];
    dir = Number($('#dirSel').value);
    delayMin = 0; lastStop = null;
    try { wakeLock = await navigator.wakeLock.request('screen'); } catch (e) { /* not supported */ }
    $('#runLine').textContent = `${route.name} → ${$('#dirSel').selectedOptions[0].textContent}` + ($('#vehNo').value ? ' · ' + $('#vehNo').value : '');
    $('#stopSel').innerHTML = route.stops.map(id => `<option value="${id}">${Network.stopName(id)}</option>`).join('');
    show('runBox');
    watch = navigator.geolocation.watchPosition(onPos, err => { $('#runInfo').textContent = 'GPS error: ' + err.message; },
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 30000 });
  });

  function onPos(pos) {
    const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    lastPos = p;
    const pts = route.stops.map(id => Network.stops[id]);
    const loc = Geo.locateOnLine(p, pts);
    // next stop in our direction
    const nextIdx = dir === 0 ? Math.min(pts.length - 1, Math.floor(loc.idx) + 1) : Math.max(0, Math.ceil(loc.idx) - 1);
    $('#runNext').textContent = Network.stopName(route.stops[nextIdx]);
    $('#runInfo').textContent = `GPS ±${Math.round(pos.coords.accuracy)} m · ${loc.d < 800 ? 'on route' : Math.round(loc.d) + ' m off route'}`;

    // stop arrival detection (within 60 m)
    pts.forEach((s, i) => {
      if (Geo.dist(p, s) > 60) return;
      if (lastStop && lastStop.idx === i) return;
      const now = Date.now();
      if (lastStop && Math.abs(i - lastStop.idx) === 1) recordSegment(lastStop.idx, i, (now - lastStop.time) / 60000);
      lastStop = { idx: i, time: now };
    });

    if (Date.now() - lastSent < 10000) return;
    lastSent = Date.now();
    C.db.collection('vehicles').doc(user.uid).set({
      routeId: route.id, dir, source: 'driver', uid: user.uid, vehicleNo: $('#vehNo').value.trim(),
      lat: p.lat, lng: p.lng, speed: pos.coords.speed || 0, heading: pos.coords.heading || 0, accuracy: pos.coords.accuracy,
      delayMin, updatedAt: C.ts(), clientTime: Date.now()
    }).then(() => { $('#runSent').textContent = 'Sent ' + new Date().toLocaleTimeString(); })
      .catch(e => { $('#runSent').textContent = 'Not sent (' + e.code + ') – will retry'; });
  }

  /* Running average of real travel time between two consecutive stops */
  function recordSegment(i, j, minutes) {
    const a = route.stops[Math.min(i, j)], b = route.stops[Math.max(i, j)];
    const planned = Network.segMin[route.id][Math.min(i, j)];
    if (minutes < planned * 0.3 || minutes > planned * 4) return; // ignore GPS glitches / breaks
    const ref = C.db.collection('segmentStats').doc(route.id + '__' + a + '__' + b);
    C.db.runTransaction(async tx => {
      const d = await tx.get(ref);
      const n = d.exists ? d.data().n : 0, avg = d.exists ? d.data().avg : minutes;
      const nn = Math.min(n + 1, 200);                       // cap so old data slowly fades
      tx.set(ref, { avg: avg + (minutes - avg) / nn, n: n + 1, updatedAt: C.ts(), routeId: route.id });
    }).catch(e => console.warn('segment stat failed', e.code));
  }

  document.querySelectorAll('[data-delay]').forEach(b => b.addEventListener('click', async () => {
    delayMin = Number(b.dataset.delay);
    lastSent = 0;
    if (delayMin > 0) {
      await postAlert('delay', `${route.name}: delayed about ${delayMin} min`, `Reported by the driver${$('#vehNo').value ? ' of ' + $('#vehNo').value : ''}.`, 60);
    }
    $('#runSent').textContent = delayMin ? `Delay of ${delayMin} min reported` : 'Marked on time';
  }));

  $('#cancelTrip').addEventListener('click', async () => {
    if (!confirmTwice($('#cancelTrip'))) return;
    await postAlert('cancellation', `${route.name}: trip cancelled`, `This ${$('#dirSel').selectedOptions[0].textContent.toLowerCase()} trip will not run. Please use another route.`, 120);
    await endTrip();
  });

  async function postAlert(type, title, body, expiresMin) {
    try {
      await C.db.collection('alerts').add({
        type, title, body, routes: [route.id], delayMin: type === 'delay' ? delayMin : 0, active: true, source: 'driver', uid: user.uid,
        createdAt: C.ts(), expiresAt: new Date(Date.now() + expiresMin * 60000)
      });
    } catch (e) { alertBox('Could not post alert: ' + e.code); }
  }

  $('#recordStop').addEventListener('click', async () => {
    if (!lastPos) { alertBox('Waiting for GPS…'); return; }
    await C.db.collection('reports').add({ type: 'stop-position', stopId: $('#stopSel').value, lat: lastPos.lat, lng: lastPos.lng, uid: user.uid, status: 'open', createdAt: C.ts() });
    $('#runSent').textContent = 'Stop position saved for review';
  });

  $('#endTrip').addEventListener('click', endTrip);
  async function endTrip() {
    if (watch !== null) navigator.geolocation.clearWatch(watch);
    watch = null;
    if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
    if (user && route) await C.db.collection('vehicles').doc(user.uid).delete().catch(() => {});
    route = null;
    if (user) show('setupBox');
  }

  let armed = null;
  function confirmTwice(btn) {
    if (armed === btn) { armed = null; return true; }
    armed = btn; const txt = btn.textContent; btn.textContent = 'Tap again to confirm';
    setTimeout(() => { if (armed === btn) { armed = null; btn.textContent = txt; } }, 4000);
    return false;
  }
  function alertBox(msg) { $('#runSent').textContent = msg; }
})();
