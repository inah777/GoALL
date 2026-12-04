/* ==========================================================
   data.js – SAMPLE transport data for the GoALL demo.
   Not real timetables. Replace with Firestore collections
   (stops / routes / alerts) once Firebase is connected.
   ========================================================== */

/* Stops: x/y are positions on the 360x430 SVG map (not GPS). */
const STOPS = {
  'grand-baie':    { name: 'Grand Baie',    x: 175, y: 42 },
  'pamplemousses': { name: 'Pamplemousses', x: 140, y: 72 },
  'port-louis':    { name: 'Port Louis',    x: 92,  y: 102 },
  'beau-bassin':   { name: 'Beau Bassin',   x: 108, y: 148 },
  'rose-hill':     { name: 'Rose Hill',     x: 132, y: 178 },
  'ebene':         { name: 'Ebène',         x: 168, y: 192 },
  'quatre-bornes': { name: 'Quatre Bornes', x: 118, y: 222 },
  'vacoas':        { name: 'Vacoas',        x: 120, y: 262 },
  'phoenix':       { name: 'Phoenix',       x: 158, y: 252 },
  'curepipe':      { name: 'Curepipe',      x: 166, y: 298 },
  'rose-belle':    { name: 'Rose Belle',    x: 226, y: 340 },
  'mahebourg':     { name: 'Mahébourg',     x: 280, y: 372 },
  'flacq':         { name: 'Flacq',         x: 292, y: 172 }
};

/*
  Routes are bi-directional lists of stop ids.
  features: wheelchair = ramp / low floor / level boarding
            priority   = priority seating
            audio      = on-board audio stop announcements
            visual     = on-board visual / large display
  freq = minutes between departures
*/
const ROUTES = [
  {
    id: 'metro-m1', mode: 'metro', label: 'Metro M1', color: '#7c3aed',
    stops: ['port-louis', 'beau-bassin', 'rose-hill', 'quatre-bornes', 'vacoas', 'phoenix', 'curepipe'],
    minPerStop: 4.5, fare: 35, freq: 8,
    features: { wheelchair: true, priority: true, audio: true, visual: true, stepFree: true }
  },
  {
    id: 'bus-120', mode: 'bus', label: 'Bus 120', color: '#2563eb',
    stops: ['curepipe', 'phoenix', 'vacoas', 'quatre-bornes', 'rose-hill', 'beau-bassin', 'port-louis'],
    minPerStop: 6, fare: 28, freq: 15,
    features: { wheelchair: true, priority: true, audio: false, visual: true }
  },
  {
    id: 'acc-a2', mode: 'bus', label: 'Accessible Bus A2', color: '#0d9488', accessibleService: true,
    stops: ['curepipe', 'phoenix', 'ebene', 'rose-hill', 'port-louis'],
    minPerStop: 10, fare: 28, freq: 20,
    features: { wheelchair: true, priority: true, audio: true, visual: true, stepFree: true }
  },
  {
    id: 'bus-22', mode: 'bus', label: 'Bus 22', color: '#ea580c',
    stops: ['port-louis', 'pamplemousses', 'grand-baie'],
    minPerStop: 14, fare: 38, freq: 15,
    features: { wheelchair: false, priority: true, audio: false, visual: false }
  },
  {
    id: 'bus-9', mode: 'bus', label: 'Bus 9', color: '#db2777',
    stops: ['curepipe', 'rose-belle', 'mahebourg'],
    minPerStop: 12, fare: 32, freq: 20,
    features: { wheelchair: true, priority: true, audio: true, visual: false }
  },
  {
    id: 'bus-74', mode: 'bus', label: 'Bus 74', color: '#65a30d',
    stops: ['rose-hill', 'ebene', 'flacq'],
    minPerStop: 15, fare: 40, freq: 30,
    features: { wheelchair: false, priority: true, audio: false, visual: false }
  },
  {
    id: 'van-v5', mode: 'van', label: 'Accessible Van V5', color: '#9333ea', accessibleService: true,
    stops: ['vacoas', 'quatre-bornes', 'ebene', 'port-louis'],
    minPerStop: 8, fare: 45, freq: 25,
    features: { wheelchair: true, priority: true, audio: true, visual: false, lift: true }
  }
];

/* Service alerts (sample). routes[] links an alert to affected routes. */
const SERVICE_ALERTS = [
  {
    id: 'a1', level: 'warning', title: 'Roadworks near Rose Hill',
    body: 'Bus 120 and Accessible Bus A2 are diverted via Ebène. Expect about 5 extra minutes.',
    routes: ['bus-120', 'acc-a2'], time: 'Today, 07:30'
  },
  {
    id: 'a2', level: 'info', title: 'Lift maintenance at Quatre Bornes station',
    body: 'Use the ramp at the south entrance. Staff assistance is available on the platform.',
    routes: ['metro-m1'], time: 'Today, 06:00', accessibility: true
  },
  {
    id: 'a3', level: 'ok', title: 'Extra accessible vans this weekend',
    body: 'Van V5 runs every 15 minutes on Saturday and Sunday.',
    routes: ['van-v5'], time: 'Yesterday'
  }
];

const MODE_META = {
  metro:      { icon: 'i-metro', name: 'Metro' },
  bus:        { icon: 'i-bus',   name: 'Bus' },
  van:        { icon: 'i-van',   name: 'Van' },
  accessible: { icon: 'i-wheel', name: 'Accessible' },
  all:        { icon: 'i-grid',  name: 'All modes' }
};

const NEEDS_META = {
  mobility:  { icon: 'i-wheel', name: 'Mobility / Physical' },
  visual:    { icon: 'i-eye',   name: 'Visual impairment' },
  hearing:   { icon: 'i-ear',   name: 'Hearing impairment' },
  cognitive: { icon: 'i-brain', name: 'Cognitive / Learning' },
  other:     { icon: 'i-dots',  name: 'Other' }
};
