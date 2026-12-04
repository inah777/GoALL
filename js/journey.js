/* ==========================================================
   journey.js – route planner
   Finds direct journeys and one-transfer journeys between two
   stops, then sorts them for the Fastest / Fewest Transfers /
   Accessible tabs.
   ========================================================== */

const Planner = (function () {
  const TRANSFER_PENALTY = 5; // minutes added for each change
  const MAX_LEGS = 3;         // up to 2 transfers

  const routeById = id => ROUTES.find(r => r.id === id);

  /* Build one leg: ride `route` from stop a to stop b (either direction). */
  function makeLeg(route, a, b) {
    const i = route.stops.indexOf(a);
    const j = route.stops.indexOf(b);
    if (i < 0 || j < 0 || i === j) return null;
    const stops = i < j ? route.stops.slice(i, j + 1) : route.stops.slice(j, i + 1).reverse();
    const segments = stops.length - 1;
    return {
      routeId: route.id,
      label: route.label,
      mode: route.mode,
      color: route.color,
      stops,
      minutes: Math.round(segments * route.minPerStop),
      minPerStop: route.minPerStop,
      fare: route.fare,
      features: route.features,
      accessibleService: !!route.accessibleService
    };
  }

  function buildJourney(legs) {
    const transfers = legs.length - 1;
    const ride = legs.reduce((s, l) => s + l.minutes, 0);
    const duration = ride + transfers * TRANSFER_PENALTY;
    const fare = legs.reduce((s, l) => s + l.fare, 0);
    const all = key => legs.every(l => l.features[key]);
    return {
      id: legs.map(l => l.routeId + ':' + l.stops[0] + '>' + l.stops[l.stops.length - 1]).join('|'),
      legs,
      from: legs[0].stops[0],
      to: legs[legs.length - 1].stops[legs[legs.length - 1].stops.length - 1],
      title: legs.map(l => l.label).join(' + '),
      duration,
      fare,
      transfers,
      accessible: all('wheelchair'),
      features: {
        wheelchair: all('wheelchair'),
        priority: all('priority'),
        audio: all('audio'),
        visual: all('visual'),
        stepFree: all('stepFree') || all('wheelchair'),
        // "partial" = at least one leg has it (shown as amber)
        partial: {
          audio: legs.some(l => l.features.audio),
          visual: legs.some(l => l.features.visual),
          wheelchair: legs.some(l => l.features.wheelchair)
        }
      },
      departsIn: nextDeparture(routeById(legs[0].routeId))
    };
  }

  /* Minutes until the next departure, derived from the clock + frequency. */
  function nextDeparture(route) {
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    const offset = route.id.length % route.freq; // stagger routes a little
    return (route.freq - ((mins + offset) % route.freq)) % route.freq || route.freq;
  }

  /* Does this journey match the user's preferred mode? */
  function matchesMode(j, mode) {
    if (!mode || mode === 'all') return true;
    if (mode === 'accessible') return j.accessible;
    return j.legs.every(l => l.mode === mode);
  }

  function find(from, to, mode) {
    const journeys = [];

    // 1) Direct journeys
    ROUTES.forEach(r => {
      const leg = makeLeg(r, from, to);
      if (leg) journeys.push(buildJourney([leg]));
    });

    // 2) Journeys with 1–2 transfers (depth-first search over routes).
    //    Keep only the fastest version of each route sequence.
    const bestBySequence = {};
    function explore(at, legs, usedRoutes, visited) {
      if (legs.length >= MAX_LEGS) return;
      ROUTES.forEach(r => {
        if (usedRoutes.includes(r.id) || !r.stops.includes(at)) return;
        if (legs.length === 0 && r.stops.includes(to)) return; // already a direct route
        if (r.stops.includes(to)) {
          const last = makeLeg(r, at, to);
          if (last && legs.length) {
            const j = buildJourney(legs.concat(last));
            const key = j.legs.map(l => l.routeId).join('>');
            if (!bestBySequence[key] || j.duration < bestBySequence[key].duration) bestBySequence[key] = j;
          }
          return;
        }
        // ride r to a stop where we can change onto another route
        r.stops.forEach(t => {
          if (t === at || visited.includes(t)) return;
          const changeable = ROUTES.some(o => o.id !== r.id && !usedRoutes.includes(o.id) && o.stops.includes(t));
          if (!changeable) return;
          explore(t, legs.concat(makeLeg(r, at, t)), usedRoutes.concat(r.id), visited.concat(t));
        });
      });
    }
    explore(from, [], [], [from]);
    const transferOptions = Object.values(bestBySequence)
      .sort((a, b) => a.transfers - b.transfers || a.duration - b.duration);
    // only offer 2-transfer trips when nothing simpler exists
    const minT = transferOptions.length ? transferOptions[0].transfers : 0;
    const keep = journeys.length ? transferOptions.filter(j => j.transfers === 1) : transferOptions.filter(j => j.transfers === minT);
    journeys.push(...keep.sort((a, b) => a.duration - b.duration).slice(0, 4));

    const filtered = journeys.filter(j => matchesMode(j, mode));
    return {
      journeys: filtered.length ? filtered : journeys,
      usedFallback: filtered.length === 0 && journeys.length > 0
    };
  }

  /* Sort / filter for each tab. */
  function forTab(journeys, tab) {
    const list = journeys.slice();
    if (tab === 'fewest') return list.sort((a, b) => a.transfers - b.transfers || a.duration - b.duration);
    if (tab === 'accessible') return list.filter(j => j.accessible).sort((a, b) => a.duration - b.duration);
    return list.sort((a, b) => a.duration - b.duration);
  }

  /* Pick the journey to tag "Recommended" for this user. */
  function recommend(journeys, settings) {
    if (!journeys.length) return null;
    const pool = settings.preferAccessible ? journeys.filter(j => j.accessible) : journeys;
    const list = (pool.length ? pool : journeys).slice().sort((a, b) => {
      // small bonus for audio announcements if voice guidance is on
      const bonus = j => (settings.voice && j.features.audio ? -4 : 0) + j.transfers * 3;
      return (a.duration + bonus(a)) - (b.duration + bonus(b));
    });
    return list[0].id;
  }

  return { find, forTab, recommend, routeById, makeLeg, buildJourney };
})();
