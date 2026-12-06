/* ==========================================================
   geo.js – small geometry helpers (no libraries)
   ========================================================== */
const Geo = {
  /* Great-circle distance in metres */
  dist(a, b) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  },

  /* Project point p onto segment a→b. Returns {t: 0..1, d: distance in m} */
  projectOnSegment(p, a, b) {
    const k = Math.cos(a.lat * Math.PI / 180);           // local flat-earth approximation
    const ax = a.lng * k, ay = a.lat, bx = b.lng * k, by = b.lat, px = p.lng * k, py = p.lat;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    let t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const q = { lat: ay + dy * t, lng: (ax + dx * t) / k };
    return { t, d: this.dist(p, q), point: q };
  },

  /* Position of p along a polyline of points → fractional index (e.g. 2.4 = 40% between point 2 and 3) */
  locateOnLine(p, pts) {
    let best = { idx: 0, d: Infinity };
    for (let i = 0; i < pts.length - 1; i++) {
      const r = this.projectOnSegment(p, pts[i], pts[i + 1]);
      if (r.d < best.d) best = { idx: i + r.t, d: r.d };
    }
    return best;
  },

  lerp(a, b, t) { return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }; },

  fmtDist(m) { return m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km'; }
};

/* Time helpers – minutes since midnight in Mauritius time */
const Clock = {
  demoOffsetMin: 0,
  nowMin() {
    const d = new Date(Date.now() + this.demoOffsetMin * 60000);
    // Mauritius is UTC+4 all year
    const utc = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    return (utc + 240) % 1440;
  },
  parse(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; },
  fmt(min) {
    const m = ((Math.round(min) % 1440) + 1440) % 1440;
    return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  }
};
