/* ==========================================================
   network.js – loads the transport network and timetables
   Source priority:
     1. Firestore  network/current   (edited from admin.html)
     2. data/network.json             (bundled with the app)
     3. last copy cached in localStorage (offline)
   Also loads segmentStats (real measured travel times from
   drivers) to improve journey times.
   ========================================================== */

const Network = {
  data: null,
  origin: 'none',
  stops: {},          // id -> stop
  routes: {},         // id -> route
  stopRoutes: {},     // stopId -> [{route, idx}]
  near: {},           // stopId -> [{id, m}] stops within walking distance
  segMin: {},         // routeId -> [minutes per segment]
  cum: {},            // routeId -> cumulative minutes from first stop
  deps: {},           // routeId -> terminal departure times (min)
  segStats: {},       // "route__a__b" -> {avg, n}
  CACHE_KEY: 'goall.network.v2',
  WALK_RADIUS: 1200,

  async load() {
    let net = null;
    const cloud = window.GoALLCloud;
    if (cloud && cloud.available) {
      try {
        const snap = await withTimeout(cloud.db.collection('network').doc('current').get(), 5000);
        if (snap.exists && snap.data().stops) { net = snap.data(); net.origin = 'cloud'; }
      } catch (e) { console.info('[GoALL] cloud network unavailable', e.message); }
      try {
        const ss = await withTimeout(cloud.db.collection('segmentStats').limit(3000).get(), 4000);
        ss.forEach(d => { this.segStats[d.id] = d.data(); });
      } catch (e) { /* optional */ }
    }
    if (!net) {
      try {
        const r = await fetch('data/network.json', { cache: 'no-cache' });
        if (r.ok) { net = await r.json(); net.origin = 'bundled'; }
      } catch (e) { /* offline */ }
    }
    if (!net) {
      try { net = JSON.parse(localStorage.getItem(this.CACHE_KEY)); if (net) net.origin = 'cache'; } catch (e) { /* none */ }
    }
    if (!net) throw new Error('No network data available');
    try { localStorage.setItem(this.CACHE_KEY, JSON.stringify(net)); } catch (e) { /* full */ }
    this.index(net);
    return net;
  },

  index(net) {
    this.data = net;
    this.origin = net.origin;
    this.stops = {}; this.routes = {}; this.stopRoutes = {}; this.near = {};
    net.stops.forEach(s => { this.stops[s.id] = s; this.stopRoutes[s.id] = []; });
    net.routes.forEach(r => {
      r.stops = r.stops.filter(id => this.stops[id]);
      this.routes[r.id] = r;
      r.stops.forEach((id, idx) => this.stopRoutes[id].push({ route: r, idx }));
      this.buildTimes(r);
    });
    // walking neighbours
    const ids = Object.keys(this.stops);
    ids.forEach(a => {
      this.near[a] = [];
      ids.forEach(b => {
        if (a === b) return;
        const m = Geo.dist(this.stops[a], this.stops[b]);
        if (m <= this.WALK_RADIUS) this.near[a].push({ id: b, m });
      });
    });
  },

  /* Segment minutes: measured average if we have ≥3 samples, else distance / speed */
  buildTimes(r) {
    const seg = [];
    for (let i = 0; i < r.stops.length - 1; i++) {
      const a = this.stops[r.stops[i]], b = this.stops[r.stops[i + 1]];
      const key = r.id + '__' + a.id + '__' + b.id;
      const st = this.segStats[key];
      const est = (Geo.dist(a, b) * (r.pathFactor || 1.3) / 1000) / (r.speedKmh || 20) * 60 + 0.5; // road factor + dwell
      seg.push(st && st.n >= 3 ? st.avg : Math.max(1, est));
      if (st && st.n >= 3) r.measured = true;
    }
    this.segMin[r.id] = seg;
    const cum = [0];
    seg.forEach((m, i) => cum.push(cum[i] + m));
    this.cum[r.id] = cum;
    this.deps[r.id] = this.generateDepartures(r.service);
  },

  generateDepartures(svc) {
    const out = [];
    if (!svc) return out;
    const start = Clock.parse(svc.start), end = Clock.parse(svc.end);
    let t = start;
    while (t <= end) {
      out.push(t);
      const hw = (svc.headways || []).find(h => t >= Clock.parse(h.from) && t < Clock.parse(h.to));
      t += hw ? hw.min : (svc.base || 15);
    }
    return out;
  },

  /* minutes from the trip's first stop to stop index idx, in direction dir (0 = list order, 1 = reverse) */
  offset(routeId, dir, idx) {
    const cum = this.cum[routeId];
    return dir === 0 ? cum[idx] : cum[cum.length - 1] - cum[idx];
  },

  /* Next departure from stop idx at or after time t. Rolls over to tomorrow. */
  nextDeparture(routeId, dir, idx, t) {
    const deps = this.deps[routeId];
    if (!deps || !deps.length) return null;
    const off = this.offset(routeId, dir, idx);
    for (let day = 0; day < 2; day++) {
      for (const d of deps) {
        const at = d + off + day * 1440;
        if (at >= t) return { trip: d + day * 1440, at };
      }
    }
    return null;
  },

  /* Upcoming departures from a stop (for timetable screens) */
  departuresFrom(stopId, fromT, count) {
    const out = [];
    (this.stopRoutes[stopId] || []).forEach(({ route, idx }) => {
      [0, 1].forEach(dir => {
        const last = dir === 0 ? route.stops.length - 1 : 0;
        if (idx === last) return;
        let t = fromT;
        for (let k = 0; k < count; k++) {
          const nd = this.nextDeparture(route.id, dir, idx, t);
          if (!nd) break;
          out.push({ route, dir, idx, at: nd.at, trip: nd.trip, towards: this.stops[route.stops[last]].name });
          t = nd.at + 0.5;
        }
      });
    });
    return out.sort((a, b) => a.at - b.at);
  },

  stopName(id) { return this.stops[id] ? this.stops[id].name : id; },

  nearestStops(p, maxM, limit) {
    return Object.values(this.stops)
      .map(s => ({ id: s.id, m: Geo.dist(p, s) }))
      .filter(x => x.m <= maxM)
      .sort((a, b) => a.m - b.m)
      .slice(0, limit || 6);
  },

  /* Simple search by name / town, accent-insensitive */
  search(q) {
    const n = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/['’]/g, '');
    const query = n(q.trim());
    if (!query) return [];
    const scored = Object.values(this.stops).map(s => {
      const name = n(s.name), town = n(s.town || '');
      let score = 0;
      if (name === query || town === query) score = 3;
      else if (name.startsWith(query) || town.startsWith(query)) score = 2;
      else if (name.includes(query) || town.includes(query) || query.includes(town)) score = 1;
      // prefer metro/interchange for a town match
      if (score && (s.type === 'interchange' || s.type === 'metro')) score += 0.2;
      return { s, score };
    }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
    return scored.map(x => x.s);
  },

  fareFor(route, nStops, distM, hasDisability) {
    const f = route.fare || {};
    if (f.type === 'metro') {
      if (hasDisability && f.freeForDisabled) return { amount: 0, note: 'free' };
      return { amount: nStops > 8 ? f.long : f.short, note: 'metro' };
    }
    // Bus fares are regulated by stage; estimate from distance (Rs 24–47 range)
    const km = distM / 1000;
    return { amount: Math.max(24, Math.min(47, Math.round(20 + km * 0.9))), note: 'estimate' };
  }
};

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
}
