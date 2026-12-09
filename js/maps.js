/* ==========================================================
   maps.js – one map component used on every screen
   • Online + Leaflet loaded → real OpenStreetMap tiles
   • Offline → "Island Night" SVG map (island outline, network,
     stops, markers) drawn from coordinates, no tiles needed
   API:
     const m = MapView.create(el, { interactive: true })
     m.draw(layers, fitPoints)       // lines & stops (static)
     m.marker(id, point, kind, html) // vehicles, me, from/to (moves)
     m.clearMarkers()
   layers: {type:'line', pts:[{lat,lng}], color, dash, width}
           {type:'stop', p:{lat,lng}, label, color, big}
   ========================================================== */

const MapView = (function () {
  // Rough coastline of Mauritius (lat, lng) – enough for a schematic map
  const ISLAND = [[-19.98, 57.58], [-20.01, 57.66], [-20.08, 57.73], [-20.17, 57.79], [-20.27, 57.81], [-20.36, 57.78],
    [-20.44, 57.73], [-20.49, 57.66], [-20.52, 57.56], [-20.52, 57.47], [-20.48, 57.38], [-20.46, 57.31], [-20.40, 57.34],
    [-20.33, 57.36], [-20.26, 57.37], [-20.20, 57.42], [-20.16, 57.48], [-20.10, 57.52], [-20.04, 57.55]].map(([lat, lng]) => ({ lat, lng }));

  const ICON = { vehicle: 'i-bus', metro: 'i-metro', walk: 'i-walk', me: 'i-user', from: 'i-pin', to: 'i-pin', stop: 'i-pin' };
  const online = () => !!window.L && navigator.onLine;
  const markerHtml = (kind, iconId) => `<div class="mk mk-${kind}"><svg><use href="#${iconId || ICON[kind] || 'i-pin'}"/></svg></div>`;

  // Native SVG marker (offline map): coloured disc or pin with a white icon
  const FILL = { vehicle: '#1E3A8A', live: '#15803D', stale: '#92400E', walk: '#334155', me: '#2563EB', from: '#1E3A8A', to: '#B91C1C', stop: '#1E3A8A' };
  function svgMarker(kind, iconId) {
    const fill = FILL[kind] || '#1E3A8A';
    const icon = `<svg x="-9" y="-9" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><use href="#${iconId || ICON[kind] || 'i-pin'}"/></svg>`;
    if (kind === 'from' || kind === 'to') {
      return `<g transform="translate(0 -16)"><path d="M0 16 C-4 10 -13 4 -13 -3 A13 13 0 1 1 13 -3 C13 4 4 10 0 16Z" fill="${fill}" stroke="#fff" stroke-width="2.5"/><circle cy="-3" r="4.5" fill="#fff"/></g>`;
    }
    return `<circle r="20" fill="${fill}" opacity=".18" class="mk-pulse"/><circle r="15" fill="${fill}" stroke="#FACC15" stroke-width="3"/>${icon}`;
  }

  class View {
    constructor(el, opts) {
      this.el = el;
      this.o = Object.assign({ interactive: true, network: true, label: 'Map' }, opts || {});
      this.markers = {};
      this.layers = [];
      this.fitPts = [];
      el.classList.add('mapview');
      el.setAttribute('role', 'img');
      el.setAttribute('aria-label', this.o.label);
      this.lastSize = '';
      // A map built while hidden has size 0 – redraw as soon as it becomes visible / changes size
      if ('ResizeObserver' in window) {
        new ResizeObserver(() => {
          const size = el.clientWidth + 'x' + el.clientHeight;
          if (!el.clientWidth || !el.clientHeight || size === this.lastSize) return;
          this.lastSize = size;
          this.refresh();
        }).observe(el);
      }
      this._addLocateButton();
    }

    draw(layers, fitPts) {
      this.layers = layers || [];
      this.fitPts = (fitPts && fitPts.length ? fitPts : ISLAND).filter(Boolean);
      this.mode = online() ? 'leaflet' : 'svg';
      if (this.mode === 'leaflet') this._leafletDraw(); else this._svgDraw();
      Object.entries(this.markers).forEach(([id, m]) => this.marker(id, m.p, m.kind, m.icon, true));
    }

    /* Re-fit after the container becomes visible or resizes */
    refresh() {
      if (!this.mode) return;
      if (this.mode === 'leaflet' && this.map) { this.map.invalidateSize(); this._fit(); }
      else if (this.mode === 'svg') { this._svgDraw(); Object.entries(this.markers).forEach(([id, m]) => this.marker(id, m.p, m.kind, m.icon, true)); }
    }

    _fit() {
      if (!this.map || !this.el.clientWidth) return;
      if (this.fitPts.length === 1) this.map.setView([this.fitPts[0].lat, this.fitPts[0].lng], 16);
      else this.map.fitBounds(L.latLngBounds(this.fitPts.map(p => [p.lat, p.lng])), { padding: [28, 28], maxZoom: 16 });
    }

    /* "Show my location" – live GPS dot (+ accuracy circle online) */
    _addLocateButton() {
      if (!navigator.geolocation) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'map-locate';
      b.setAttribute('aria-pressed', 'false');
      b.setAttribute('aria-label', typeof t === 'function' ? t('showMyLocation') : 'Show my location');
      b.innerHTML = '<svg><use href="#i-gps"/></svg>';
      b.addEventListener('click', () => this.locating ? this.stopLocate() : this.startLocate());
      this.el.appendChild(b);
      this.locBtn = b;
    }

    startLocate() {
      this.locating = true;
      this.locBtn.setAttribute('aria-pressed', 'true');
      this.locBtn.classList.add('on');
      let first = true;
      this.watch = navigator.geolocation.watchPosition(pos => {
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
        this.marker('me', p, 'me', 'i-user');
        if (this.mode === 'leaflet' && this.map) {
          if (!this.accCircle) this.accCircle = L.circle([p.lat, p.lng], { radius: p.accuracy, color: '#2563EB', weight: 1, fillOpacity: .12 }).addTo(this.mgroup);
          else { this.accCircle.setLatLng([p.lat, p.lng]); this.accCircle.setRadius(p.accuracy); }
          if (first) this.map.setView([p.lat, p.lng], Math.max(this.map.getZoom(), 16));
        } else if (first) {
          // offline map: include me in the view
          this.fitPts = this.fitPts.concat([p]); this._svgDraw();
          Object.entries(this.markers).forEach(([id, m]) => this.marker(id, m.p, m.kind, m.icon, true));
        }
        first = false;
        window.dispatchEvent(new CustomEvent('goall:mypos', { detail: p }));
      }, () => {
        this.stopLocate();
        window.dispatchEvent(new CustomEvent('goall:mypos-error'));
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      clearTimeout(this.locTimer);
      this.locTimer = setTimeout(() => this.stopLocate(), 15 * 60000); // save battery
    }

    stopLocate() {
      if (this.watch != null) navigator.geolocation.clearWatch(this.watch);
      this.watch = null; this.locating = false;
      if (this.locBtn) { this.locBtn.setAttribute('aria-pressed', 'false'); this.locBtn.classList.remove('on'); }
      if (this.accCircle) { this.accCircle.remove(); this.accCircle = null; }
    }

    /* ---------- Leaflet (online) ---------- */
    _leafletDraw() {
      if (this.svg) { this.svg.remove(); this.svg = null; }
      if (!this.map) {
        this.host = document.createElement('div');
        this.host.className = 'leaflet-host';
        this.el.appendChild(this.host);
        this.map = L.map(this.host, {
          zoomControl: this.o.interactive, dragging: this.o.interactive, scrollWheelZoom: false,
          doubleClickZoom: this.o.interactive, touchZoom: this.o.interactive, keyboard: false, attributionControl: true
        });
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(this.map);
        this.group = L.layerGroup().addTo(this.map);
        this.mgroup = L.layerGroup().addTo(this.map);
      }
      this.group.clearLayers();
      if (this.o.network) Object.values(Network.routes).forEach(r => {
        L.polyline(r.stops.map(id => [Network.stops[id].lat, Network.stops[id].lng]), { color: '#1E3A8A', weight: 2, opacity: .25 }).addTo(this.group);
      });
      this.layers.forEach(l => {
        if (l.type === 'line') {
          L.polyline(l.pts.map(p => [p.lat, p.lng]), { color: '#fff', weight: (l.width || 5) + 4, opacity: .9 }).addTo(this.group);
          L.polyline(l.pts.map(p => [p.lat, p.lng]), { color: l.color || '#1E3A8A', weight: l.width || 5, dashArray: l.dash ? '6 8' : null }).addTo(this.group);
        } else if (l.type === 'stop') {
          const c = L.circleMarker([l.p.lat, l.p.lng], { radius: l.big ? 7 : 5, color: l.color || '#1E3A8A', fillColor: '#fff', fillOpacity: 1, weight: 3 }).addTo(this.group);
          if (l.label) c.bindTooltip(l.label, { permanent: !!l.big, direction: 'right', className: 'map-tip' });
        }
      });
      const fit = () => { if (!this.map) return; this.map.invalidateSize(); this._fit(); };
      fit(); setTimeout(fit, 80); setTimeout(fit, 400);
    }

    /* ---------- SVG (offline) ---------- */
    _svgDraw() {
      if (this.host) { this.map.remove(); this.host.remove(); this.map = null; this.host = null; }
      const W = Math.max(200, this.el.clientWidth || 360), H = Math.max(120, this.el.clientHeight || 220);
      let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
      this.fitPts.forEach(p => { minLat = Math.min(minLat, p.lat); maxLat = Math.max(maxLat, p.lat); minLng = Math.min(minLng, p.lng); maxLng = Math.max(maxLng, p.lng); });
      const k = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
      const spanX = Math.max(0.01, (maxLng - minLng) * k), spanY = Math.max(0.01, maxLat - minLat);
      const pad = 28;
      const s = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
      const cx = (minLng + maxLng) / 2, cy = (minLat + maxLat) / 2;
      const P = p => [W / 2 + (p.lng - cx) * k * s, H / 2 - (p.lat - cy) * s];
      this.P = P;
      const pts = arr => arr.map(p => P(p).map(n => n.toFixed(1)).join(',')).join(' ');
      let out = `<rect width="${W}" height="${H}" class="sea"/>`;
      out += `<polygon points="${pts(ISLAND)}" class="land"/>`;
      if (this.o.network) Object.values(Network.routes).forEach(r => { out += `<polyline points="${pts(r.stops.map(id => Network.stops[id]))}" class="net"/>`; });
      const labels = [];
      this.layers.forEach(l => {
        if (l.type === 'line') {
          out += `<polyline points="${pts(l.pts)}" class="casing" stroke-width="${(l.width || 5) + 4}"/>`;
          out += `<polyline points="${pts(l.pts)}" fill="none" stroke="${l.color || '#FACC15'}" stroke-width="${l.width || 5}" stroke-linecap="round" stroke-linejoin="round" ${l.dash ? 'stroke-dasharray="6 8"' : ''}/>`;
        } else if (l.type === 'stop') {
          const [x, y] = P(l.p);
          out += `<circle cx="${x}" cy="${y}" r="${l.big ? 6.5 : 4.5}" fill="#fff" stroke="${l.color || '#FACC15'}" stroke-width="3"/>`;
          if (l.label && (l.big || l.showLabel)) labels.push(`<text class="map-label" x="${x > W - 110 ? x - 9 : x + 9}" y="${y + 4}" text-anchor="${x > W - 110 ? 'end' : 'start'}">${String(l.label).replace(/[<&]/g, '')}</text>`);
        }
      });
      out += labels.join('') + '<g class="markers"></g>';
      if (!this.svg) {
        this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.svg.setAttribute('class', 'night-map');
        this.svg.setAttribute('aria-hidden', 'true');
        this.el.appendChild(this.svg);
      }
      this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      this.svg.innerHTML = out;
    }

    /* Moving / special markers */
    marker(id, p, kind, iconId, redraw) {
      if (!p) { this.removeMarker(id); return; }
      const m = this.markers[id] || {};
      const changedKind = m.kind !== kind || m.icon !== iconId;
      Object.assign(m, { p, kind, icon: iconId });
      this.markers[id] = m;
      if (this.mode === 'leaflet' && this.map) {
        const icon = L.divIcon({ html: markerHtml(kind, iconId), className: '', iconSize: [34, 34], iconAnchor: [17, kind === 'from' || kind === 'to' ? 32 : 17] });
        if (!m.lm || redraw) { if (m.lm) m.lm.remove(); m.lm = L.marker([p.lat, p.lng], { icon, keyboard: false }).addTo(this.mgroup); }
        else { m.lm.setLatLng([p.lat, p.lng]); if (changedKind) m.lm.setIcon(icon); }
      } else if (this.svg && this.P) {
        const g = this.svg.querySelector('.markers');
        let node = g.querySelector(`[data-m="${id}"]`);
        if (!node || changedKind || redraw) {
          if (node) node.remove();
          node = document.createElementNS('http://www.w3.org/2000/svg', 'g');
          node.setAttribute('data-m', id);
          node.innerHTML = svgMarker(kind, iconId);
          g.appendChild(node);
        }
        const [x, y] = this.P(p);
        node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
      }
    }

    removeMarker(id) {
      const m = this.markers[id];
      if (!m) return;
      if (m.lm) m.lm.remove();
      if (this.svg) { const n = this.svg.querySelector(`[data-m="${id}"]`); if (n) n.remove(); }
      delete this.markers[id];
    }

    clearMarkers() { Object.keys(this.markers).forEach(id => this.removeMarker(id)); }
  }

  /* Helpers to build layers from GoALL data */
  function journeyLayers(j, originPoint) {
    const layers = [];
    j.legs.forEach(l => {
      if (l.type === 'walk') {
        const a = l.from === '__origin' ? (l.fromPoint || originPoint) : Network.stops[l.from];
        if (a) layers.push({ type: 'line', pts: [a, Network.stops[l.to]], color: '#64748B', dash: true, width: 4 });
      } else {
        layers.push({ type: 'line', pts: l.stops.map(id => Network.stops[id]), color: l.color });
        l.stops.forEach((id, i) => layers.push({ type: 'stop', p: Network.stops[id], label: Network.stopName(id), color: l.color, big: i === 0 || i === l.stops.length - 1 }));
      }
    });
    return layers;
  }
  function journeyPoints(j, originPoint) {
    const pts = [];
    j.legs.forEach(l => {
      if (l.type === 'walk') pts.push(l.from === '__origin' ? (l.fromPoint || originPoint) : Network.stops[l.from], Network.stops[l.to]);
      else l.stops.forEach(id => pts.push(Network.stops[id]));
    });
    return pts.filter(Boolean);
  }

  return { create: (el, opts) => new View(el, opts), journeyLayers, journeyPoints, ISLAND };
})();
