/* ==========================================================
   admin.js – GoALL Admin
   Post alerts, review reports, see live vehicles, edit stop
   accessibility, publish network data, manage drivers, read
   usability (SUS) feedback.
   ========================================================== */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const when = ts => ts && ts.toDate ? ts.toDate().toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : '';
  const C = window.GoALLCloud;
  let user = null;

  function show(id) { ['loginBox', 'notAdmin', 'panel'].forEach(x => { $('#' + x).hidden = x !== id; }); }
  if (!C.available) { $('#foot').textContent = 'Cannot reach Firebase. Check your connection.'; return; }

  C.onUser(async u => {
    user = u;
    $('#signOut').hidden = !u;
    if (!u || u.isAnonymous) { show('loginBox'); return; }
    const a = await C.db.collection('admins').doc(u.uid).get().catch(() => ({ exists: false }));
    if (!a.exists) { $('#myUid').textContent = u.uid; show('notAdmin'); return; }
    show('panel');
    $('#foot').textContent = 'Signed in as ' + u.email;
    await Network.load();
    initAlerts(); initReports(); initVehicles(); initStops(); initNetwork(); initDrivers(); initFeedback();
  });

  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    try { await C.auth.signInWithEmailAndPassword($('#email').value.trim(), $('#pass').value); }
    catch (err) { $('#loginErr').textContent = 'Sign in failed: ' + (err.code || err.message); }
  });
  $('#signOut').addEventListener('click', () => C.auth.signOut());

  $$('.tabbar [data-tab]').forEach(b => b.addEventListener('click', () => {
    $$('.tabbar [data-tab]').forEach(x => x.setAttribute('aria-selected', x === b ? 'true' : 'false'));
    $$('.tab').forEach(t => { t.hidden = t.id !== 'tab-' + b.dataset.tab; });
  }));

  /* ---------- Alerts ---------- */
  function initAlerts() {
    $('#aRoutes').innerHTML = Object.values(Network.routes).map(r => `<option value="${r.id}">${esc(r.name)}</option>`).join('');
    $('#aStops').innerHTML = Object.values(Network.stops).sort((a, b) => a.name.localeCompare(b.name)).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    $('#aType').addEventListener('change', () => { $('#cycWrap').hidden = $('#aType').value !== 'cyclone'; });
    $('#alertForm').addEventListener('submit', async e => {
      e.preventDefault();
      const type = $('#aType').value;
      const doc = {
        type, title: $('#aTitle').value.trim(), body: $('#aBody').value.trim(),
        routes: Array.from($('#aRoutes').selectedOptions).map(o => o.value),
        stops: Array.from($('#aStops').selectedOptions).map(o => o.value),
        delayMin: Number($('#aDelay').value) || 0,
        active: true, source: 'admin', uid: user.uid, createdAt: C.ts(),
        expiresAt: new Date(Date.now() + Number($('#aExp').value || 3) * 3600000)
      };
      if (type === 'cyclone') doc.cycloneClass = Number($('#aCyc').value);
      if (!doc.title) return;
      await C.db.collection('alerts').add(doc);
      e.target.reset(); $('#cycWrap').hidden = true;
    });
    C.db.collection('alerts').where('active', '==', true).onSnapshot(snap => {
      const rows = [];
      snap.forEach(d => rows.push(Object.assign({ id: d.id }, d.data())));
      $('#alertList').innerHTML = rows.length ? rows.map(a => `
        <div class="item"><div><b>[${esc(a.type)}]</b> ${esc(a.title)}<br><span class="muted">${esc(a.body)} · ${(a.routes || []).map(id => esc(Network.routes[id] ? Network.routes[id].name : id)).join(', ')} · ${when(a.createdAt)} · by ${esc(a.source)}</span></div>
        <button class="btn ghost small" data-resolve="${a.id}">Resolve</button></div>`).join('') : '<p class="muted">No active alerts.</p>';
      $$('[data-resolve]').forEach(b => b.onclick = () => C.db.collection('alerts').doc(b.dataset.resolve).update({ active: false, resolvedAt: C.ts() }));
    });
  }

  /* ---------- Reports ---------- */
  function initReports() {
    let unsub = null;
    const load = () => {
      if (unsub) unsub();
      let q = C.db.collection('reports').orderBy('createdAt', 'desc').limit(100);
      unsub = q.onSnapshot(snap => {
        const rows = [];
        snap.forEach(d => rows.push(Object.assign({ id: d.id }, d.data())));
        const list = $('#showClosed').checked ? rows : rows.filter(r => r.status !== 'resolved');
        $('#repCount').textContent = rows.filter(r => r.status !== 'resolved').length || '';
        $('#reportList').innerHTML = list.length ? list.map(r => `
          <div class="item ${r.status === 'resolved' ? 'done' : ''}"><div><b>${esc(r.type)}</b>
            ${r.routeId ? ' · ' + esc(Network.routes[r.routeId] ? Network.routes[r.routeId].name : r.routeId) : ''}
            ${r.stopId ? ' · ' + esc(Network.stopName(r.stopId)) : ''}
            ${r.kindShown ? ' · app showed: ' + esc(r.kindShown) : ''}<br>
            <span class="muted">${esc(r.note || '')} ${when(r.createdAt)}
            ${r.lat ? ` · <a href="https://www.openstreetmap.org/?mlat=${r.lat}&mlon=${r.lng}#map=18/${r.lat}/${r.lng}" target="_blank" rel="noopener">map</a>` : ''}</span></div>
            <div class="row">${r.type === 'stop-position' && r.status !== 'resolved' ? `<button class="btn ghost small" data-apply="${r.id}">Apply position</button>` : ''}
            ${r.status !== 'resolved' ? `<button class="btn ghost small" data-close="${r.id}">Resolve</button>` : ''}</div></div>`).join('') : '<p class="muted">No reports.</p>';
        $$('[data-close]').forEach(b => b.onclick = () => C.db.collection('reports').doc(b.dataset.close).update({ status: 'resolved', resolvedAt: C.ts() }));
        $$('[data-apply]').forEach(b => b.onclick = async () => {
          const r = rows.find(x => x.id === b.dataset.apply);
          await updateNetwork(net => { const s = net.stops.find(x => x.id === r.stopId); if (s) { s.lat = r.lat; s.lng = r.lng; s.approx = false; s.verifiedAt = new Date().toISOString(); } });
          await C.db.collection('reports').doc(r.id).update({ status: 'resolved', resolvedAt: C.ts() });
        });
      });
    };
    $('#showClosed').addEventListener('change', load);
    load();
  }

  /* ---------- Vehicles ---------- */
  function initVehicles() {
    const render = rows => {
      $('#vehList').innerHTML = rows.length ? rows.map(v => {
        const t = v.updatedAt && v.updatedAt.toMillis ? v.updatedAt.toMillis() : v.clientTime;
        const age = Math.round((Date.now() - t) / 1000);
        return `<div class="item"><div><b>${esc(Network.routes[v.routeId] ? Network.routes[v.routeId].name : v.routeId)}</b> dir ${v.dir} · ${esc(v.source)} ${esc(v.vehicleNo || '')}<br>
          <span class="muted">${age}s ago · ±${Math.round(v.accuracy || 0)} m · ${(v.speed * 3.6 || 0).toFixed(0)} km/h${v.delayMin ? ' · delay ' + v.delayMin + ' min' : ''}
          · <a href="https://www.openstreetmap.org/?mlat=${v.lat}&mlon=${v.lng}#map=16/${v.lat}/${v.lng}" target="_blank" rel="noopener">map</a></span></div>
          <span class="badge ${age < 90 ? 'ok' : 'warn'}">${age < 90 ? 'Live' : 'Stale'}</span></div>`;
      }).join('') : '<p class="muted">No vehicles are sharing positions right now.</p>';
    };
    let rows = [];
    C.db.collection('vehicles').where('updatedAt', '>', new Date(Date.now() - 600000)).onSnapshot(snap => {
      rows = []; snap.forEach(d => rows.push(Object.assign({ id: d.id }, d.data()))); render(rows);
    });
    setInterval(() => render(rows), 5000);
  }

  /* ---------- Stops ---------- */
  const KEYS = ['stepFree', 'ramp', 'lift', 'shelter', 'seating', 'tactile', 'lighting', 'audio'];
  function initStops() {
    const fill = () => {
      $('#stopEdit').innerHTML = Object.values(Network.stops).sort((a, b) => a.name.localeCompare(b.name)).map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
    };
    const form = () => {
      const s = Network.stops[$('#stopEdit').value];
      const opt = v => ['true', 'false', 'null'].map(x => `<option value="${x}" ${String(v) === x || (x === 'null' && v == null) ? 'selected' : ''}>${x === 'true' ? 'Yes' : x === 'false' ? 'No' : 'Unknown'}</option>`).join('');
      $('#stopForm').innerHTML = `
        <label>Name <input name="name" value="${esc(s.name)}"></label>
        <label>Town <input name="town" value="${esc(s.town || '')}"></label>
        <label>Latitude <input name="lat" type="number" step="0.00001" value="${s.lat}"></label>
        <label>Longitude <input name="lng" type="number" step="0.00001" value="${s.lng}"></label>
        ${KEYS.map(k => `<label>${k} <select name="a_${k}">${opt((s.a11y || {})[k])}</select></label>`).join('')}
        <label class="span2">Source of accessibility info <input name="a11ySource" value="${esc(s.a11ySource || '')}" placeholder="e.g. Site visit 06/12/2026"></label>
        <button class="btn span2">Save stop</button>`;
    };
    fill(); form();
    $('#stopEdit').addEventListener('change', form);
    $('#stopForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const id = $('#stopEdit').value;
      await updateNetwork(net => {
        const s = net.stops.find(x => x.id === id);
        s.name = f.get('name'); s.town = f.get('town');
        const lat = Number(f.get('lat')), lng = Number(f.get('lng'));
        if (lat !== s.lat || lng !== s.lng) { s.lat = lat; s.lng = lng; s.approx = false; }
        s.a11y = s.a11y || {};
        KEYS.forEach(k => { const v = f.get('a_' + k); s.a11y[k] = v === 'true' ? true : v === 'false' ? false : null; });
        s.a11ySource = f.get('a11ySource');
        s.verifiedAt = new Date().toISOString();
      });
      fill(); $('#stopEdit').value = id;
      alert('Saved.');
    });
  }

  /* read-modify-write of network/current (seeds it from bundled data if empty) */
  async function updateNetwork(fn) {
    const ref = C.db.collection('network').doc('current');
    const snap = await ref.get();
    let net = snap.exists ? snap.data() : JSON.parse(JSON.stringify(Network.data));
    delete net.origin;
    fn(net);
    net.version = new Date().toISOString().slice(0, 10);
    net.updatedAt = C.ts();
    await ref.set(net);
    Network.index(Object.assign({}, net, { origin: 'cloud' }));
  }

  /* ---------- Network publish ---------- */
  function validate(net) {
    if (!net || !Array.isArray(net.stops) || !Array.isArray(net.routes)) throw new Error('Needs "stops" and "routes" arrays');
    const ids = new Set(net.stops.map(s => s.id));
    net.stops.forEach(s => { if (!s.id || !s.name || typeof s.lat !== 'number' || typeof s.lng !== 'number') throw new Error('Bad stop: ' + JSON.stringify(s).slice(0, 80)); });
    net.routes.forEach(r => {
      if (!r.id || !r.name || !Array.isArray(r.stops) || r.stops.length < 2) throw new Error('Bad route: ' + r.id);
      r.stops.forEach(id => { if (!ids.has(id)) throw new Error(`Route ${r.id} uses unknown stop ${id}`); });
    });
    const size = new Blob([JSON.stringify(net)]).size;
    if (size > 900000) throw new Error('Too large for one Firestore document (' + Math.round(size / 1024) + ' KB). Split it or trim fields.');
    return net;
  }
  function initNetwork() {
    const info = () => { $('#netInfo').textContent = `Loaded from: ${Network.origin} · ${Object.keys(Network.stops).length} stops · ${Object.keys(Network.routes).length} lines · version ${Network.data.version || '?'}`; };
    info();
    const publish = async net => {
      try {
        validate(net); delete net.origin;
        net.updatedAt = C.ts();
        await C.db.collection('network').doc('current').set(net);
        Network.index(Object.assign({}, net, { origin: 'cloud' }));
        $('#netMsg').textContent = 'Published. Passengers get it next time the app opens.'; info();
      } catch (e) { $('#netMsg').textContent = 'Error: ' + e.message; }
    };
    $('#pubBundled').addEventListener('click', async () => publish(await (await fetch('data/network.json', { cache: 'no-cache' })).json()));
    $('#netFile').addEventListener('change', async e => {
      const f = e.target.files[0]; if (!f) return;
      try { await publish(JSON.parse(await f.text())); } catch (err) { $('#netMsg').textContent = 'Invalid JSON: ' + err.message; }
    });
    $('#dlNet').addEventListener('click', () => {
      const data = Object.assign({}, Network.data); delete data.updatedAt; delete data.origin;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
      a.download = 'network.json'; a.click();
    });
  }

  /* ---------- Drivers ---------- */
  function initDrivers() {
    $('#driverForm').addEventListener('submit', async e => {
      e.preventDefault();
      await C.db.collection('drivers').doc($('#dUid').value.trim()).set({ name: $('#dName').value.trim(), addedBy: user.uid, addedAt: C.ts() });
      e.target.reset();
    });
    C.db.collection('drivers').onSnapshot(snap => {
      const rows = []; snap.forEach(d => rows.push(Object.assign({ id: d.id }, d.data())));
      $('#driverList').innerHTML = rows.length ? rows.map(d => `<div class="item"><div><b>${esc(d.name)}</b><br><span class="muted">${esc(d.id)}</span></div><button class="btn ghost small" data-rm="${d.id}">Remove</button></div>`).join('') : '<p class="muted">No drivers yet.</p>';
      $$('[data-rm]').forEach(b => b.onclick = () => C.db.collection('drivers').doc(b.dataset.rm).delete());
    });
  }

  /* ---------- Feedback ---------- */
  function initFeedback() {
    C.db.collection('feedback').orderBy('createdAt', 'desc').limit(200).onSnapshot(snap => {
      const rows = []; snap.forEach(d => rows.push(d.data()));
      const avg = rows.length ? rows.reduce((s, r) => s + r.score, 0) / rows.length : 0;
      const byNeed = {};
      rows.forEach(r => (r.needs && r.needs.length ? r.needs : ['none']).forEach(n => { (byNeed[n] = byNeed[n] || []).push(r.score); }));
      $('#susSummary').innerHTML = rows.length ? `<p><b>${rows.length}</b> responses · average SUS <b>${avg.toFixed(1)}</b> / 100 (68 = industry average)</p>
        <p class="muted">${Object.entries(byNeed).map(([n, s]) => `${esc(n)}: ${(s.reduce((a, b) => a + b, 0) / s.length).toFixed(1)} (n=${s.length})`).join(' · ')}</p>
        <button class="btn ghost small" id="csv">Download CSV</button>` : '<p class="muted">No feedback yet.</p>';
      $('#susList').innerHTML = rows.slice(0, 50).map(r => `<div class="item"><div><b>${r.score}</b> · ${esc((r.needs || []).join(', ') || 'no needs listed')} · ${esc(r.lang)}<br><span class="muted">${esc(r.note || '')} ${when(r.createdAt)}</span></div></div>`).join('');
      const btn = $('#csv');
      if (btn) btn.onclick = () => {
        const lines = ['score,needs,lang,q1,q2,q3,q4,q5,q6,q7,q8,q9,q10,note'].concat(rows.map(r => [r.score, (r.needs || []).join('|'), r.lang].concat(r.answers).concat(['"' + (r.note || '').replace(/"/g, '""') + '"']).join(',')));
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' })); a.download = 'goall-sus.csv'; a.click();
      };
    });
  }
})();
