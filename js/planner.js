/* ==========================================================
   planner.js – journey planner
   Time-dependent Dijkstra over stops:
     • ride edges   – wait for the next scheduled departure,
                      then ride to any later stop on that route
     • walk edges   – to stops within walking distance
   Then alternatives are found by banning routes used in the
   best journey (a light version of Yen's k-shortest paths).
   ========================================================== */

const Planner = (function () {
  const TRANSFER_MIN = 2;     // minimum minutes to change vehicle
  const MAX_BOARDINGS = 4;

  function defaults(o) {
    return Object.assign({
      departAt: Clock.nowMin(),
      walkSpeed: 80,            // metres / minute (≈ 4.8 km/h)
      maxWalk: 900,             // metres per walking leg
      transferPenalty: 5,       // minutes of "annoyance" per change
      walkPenalty: 0.5,         // extra cost per walking minute
      accessibleOnly: false,
      modes: null,              // ['bus','metro'] or null for all
      banned: []
    }, o);
  }

  function routeAllowed(r, o) {
    if (o.banned.includes(r.id)) return false;
    if (o.modes && !o.modes.includes(r.mode)) return false;
    if (o.accessibleOnly && r.features && r.features.wheelchair !== true) return false;
    return true;
  }

  function stopAllowed(id, o) {
    const s = Network.stops[id];
    return !(o.accessibleOnly && s.a11y && s.a11y.stepFree === false);
  }

  /* origin: {stop:id} or {lat,lng}; dest: {stop:id} */
  function search(origin, dest, opts) {
    const o = defaults(opts);
    const L = {};       // label per node
    const done = new Set();
    const t0 = o.departAt;

    const setLabel = (id, lab) => {
      if (!L[id] || lab.cost < L[id].cost) { L[id] = lab; return true; }
      return false;
    };

    if (origin.stop) {
      setLabel(origin.stop, { time: t0, cost: t0, boardings: 0, prev: null, leg: null });
    } else {
      Network.nearestStops(origin, o.maxWalk * 1.5, 8).forEach(n => {
        if (!stopAllowed(n.id, o)) return;
        const min = n.m * 1.25 / o.walkSpeed;
        setLabel(n.id, {
          time: t0 + min, cost: t0 + min * (1 + o.walkPenalty), boardings: 0, prev: '__origin',
          leg: { type: 'walk', from: '__origin', to: n.id, meters: n.m * 1.25, start: t0, end: t0 + min, fromPoint: origin }
        });
      });
    }

    while (true) {
      // pick unvisited node with lowest cost (network is small, so a linear scan is fine)
      let cur = null;
      for (const id in L) if (!done.has(id) && (!cur || L[id].cost < L[cur].cost)) cur = id;
      if (!cur) break;
      done.add(cur);
      if (cur === dest.stop) break;
      const lab = L[cur];

      // --- walk edges (no two walks in a row) ---
      if (!lab.leg || lab.leg.type !== 'walk') {
        (Network.near[cur] || []).forEach(n => {
          if (done.has(n.id) || n.m > o.maxWalk || !stopAllowed(n.id, o)) return;
          const meters = n.m * 1.25;
          const min = meters / o.walkSpeed;
          setLabel(n.id, {
            time: lab.time + min, cost: lab.cost + min * (1 + o.walkPenalty), boardings: lab.boardings, prev: cur,
            leg: { type: 'walk', from: cur, to: n.id, meters, start: lab.time, end: lab.time + min }
          });
        });
      }

      // --- ride edges ---
      if (lab.boardings >= MAX_BOARDINGS || !stopAllowed(cur, o)) continue;
      (Network.stopRoutes[cur] || []).forEach(({ route, idx }) => {
        if (!routeAllowed(route, o)) return;
        if (lab.leg && lab.leg.type === 'ride' && lab.leg.routeId === route.id) return; // don't re-board same line
        [0, 1].forEach(dir => {
          const n = route.stops.length;
          if ((dir === 0 && idx === n - 1) || (dir === 1 && idx === 0)) return;
          const ready = lab.time + (lab.leg && lab.leg.type === 'ride' ? TRANSFER_MIN : 0);
          const nd = Network.nextDeparture(route.id, dir, idx, ready);
          if (!nd) return;
          const step = dir === 0 ? 1 : -1;
          for (let j = idx + step; j >= 0 && j < n; j += step) {
            const to = route.stops[j];
            if (done.has(to) || !stopAllowed(to, o)) continue;
            const arr = nd.trip + Network.offset(route.id, dir, j);
            const penalty = lab.boardings > 0 ? o.transferPenalty : 0;
            setLabel(to, {
              time: arr, cost: lab.cost + (arr - lab.time) + penalty, boardings: lab.boardings + 1, prev: cur,
              leg: { type: 'ride', routeId: route.id, dir, fromIdx: idx, toIdx: j, from: cur, to, trip: nd.trip, start: nd.at, end: arr }
            });
          }
        });
      });
    }

    if (!L[dest.stop]) return null;
    // rebuild legs
    const legs = [];
    let id = dest.stop;
    while (L[id] && L[id].leg) { legs.unshift(L[id].leg); id = L[id].prev; if (id === '__origin') break; }
    if (!legs.some(l => l.type === 'ride') && origin.stop) {
      if (!legs.length) return null;
    }
    return build(legs, o);
  }

  function build(legs, o) {
    const rides = legs.filter(l => l.type === 'ride');
    rides.forEach(l => {
      const r = Network.routes[l.routeId];
      const step = l.dir === 0 ? 1 : -1;
      l.stops = [];
      for (let j = l.fromIdx; j !== l.toIdx + step; j += step) l.stops.push(r.stops[j]);
      l.label = r.name; l.shortName = r.shortName; l.mode = r.mode; l.color = r.color;
      l.towards = Network.stopName(r.stops[l.dir === 0 ? r.stops.length - 1 : 0]);
      l.distM = 0;
      for (let k = 0; k < l.stops.length - 1; k++) l.distM += Geo.dist(Network.stops[l.stops[k]], Network.stops[l.stops[k + 1]]);
    });
    const first = legs[0], last = legs[legs.length - 1];
    const tri = key => {
      const vals = rides.map(l => (Network.routes[l.routeId].features || {})[key]);
      if (vals.length && vals.every(v => v === true)) return true;
      if (vals.some(v => v === false)) return false;
      return null; // unknown
    };
    const stopTri = key => {
      const ids = []; rides.forEach(l => ids.push(l.from, l.to));
      const vals = ids.map(id => (Network.stops[id].a11y || {})[key]);
      if (vals.every(v => v === true)) return true;
      if (vals.some(v => v === false)) return false;
      return null;
    };
    const hasDis = !!o.hasDisability;
    let fare = 0, fareEstimated = false;
    rides.forEach(l => {
      const f = Network.fareFor(Network.routes[l.routeId], l.stops.length, l.distM, hasDis);
      l.fare = f; fare += f.amount; if (f.note === 'estimate') fareEstimated = true;
    });
    const wheelchair = tri('wheelchair');
    const stepFree = stopTri('stepFree');
    return {
      id: rides.map(l => l.routeId + ':' + l.from + '>' + l.to).join('|') + '@' + Math.round(first.start),
      signature: rides.map(l => l.routeId).join('>'),
      legs,
      origin: first.from === '__origin' ? '__origin' : first.from,
      dest: last.to,
      depart: first.start,
      arrive: last.end,
      duration: Math.round(last.end - first.start),
      transfers: Math.max(0, rides.length - 1),
      walkMeters: Math.round(legs.filter(l => l.type === 'walk').reduce((s, l) => s + l.meters, 0)),
      fare, fareEstimated,
      features: { wheelchair, stepFree, priority: tri('priority'), audio: tri('audio'), visual: tri('visual') },
      accessible: wheelchair === true && stepFree !== false ? true : (wheelchair === false || stepFree === false ? false : null),
      modes: [...new Set(rides.map(l => l.mode))],
      title: rides.map(l => l.label).join(' + ') || 'Walk'
    };
  }

  /* Best journey + alternatives */
  function plan(origin, dest, opts) {
    const results = [];
    const seen = new Set();
    const add = j => { if (j && !seen.has(j.signature)) { seen.add(j.signature); results.push(j); } };
    const base = defaults(opts);
    const best = search(origin, dest, base);
    add(best);
    if (best) {
      // ban each line in the best journey to find genuinely different options
      best.legs.filter(l => l.type === 'ride').forEach(l => {
        add(search(origin, dest, Object.assign({}, base, { banned: base.banned.concat(l.routeId) })));
      });
      // fewer-changes variant
      add(search(origin, dest, Object.assign({}, base, { transferPenalty: 25 })));
    }
    // accessible variant, if not already required
    if (!base.accessibleOnly) add(search(origin, dest, Object.assign({}, base, { accessibleOnly: true })));
    const rides = results.filter(j => j.legs.some(l => l.type === 'ride'));
    if (!rides.length) return rides;
    const bestArr = Math.min(...rides.map(j => j.arrive));
    const bestDur = Math.min(...rides.map(j => j.duration));
    // drop silly options (e.g. waiting until tomorrow when tonight works)
    return rides.filter(j => j.arrive - bestArr <= Math.max(60, bestDur));
  }

  function forTab(list, tab) {
    const a = list.slice();
    if (tab === 'fewest') return a.sort((x, y) => x.transfers - y.transfers || x.arrive - y.arrive);
    if (tab === 'accessible') return a.filter(j => j.accessible === true).sort((x, y) => x.arrive - y.arrive);
    return a.sort((x, y) => x.arrive - y.arrive);
  }

  function recommend(list, settings) {
    if (!list.length) return null;
    const score = j => j.arrive + j.transfers * 4 + j.walkMeters / 200
      + (settings.preferAccessible ? (j.accessible === true ? 0 : j.accessible === null ? 15 : 60) : 0)
      + (settings.voice && j.features.audio !== true ? 4 : 0);
    return list.slice().sort((a, b) => score(a) - score(b))[0].id;
  }

  return { plan, search, forTab, recommend };
})();
