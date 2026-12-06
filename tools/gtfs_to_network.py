#!/usr/bin/env python3
"""
gtfs_to_network.py – convert a GTFS feed into GoALL's data/network.json

Usage:
    python3 tools/gtfs_to_network.py path/to/gtfs_folder_or_zip  data/network.json

Reads stops.txt, routes.txt, trips.txt, stop_times.txt (and agency.txt if present).
For each route it keeps the trip pattern with the most stops, and builds a
headway-based service (first/last departure + typical gap) from all trips.
Accessibility: uses wheelchair_boarding (stops) and wheelchair_accessible (trips)
when the feed provides them; otherwise leaves them as unknown (null).
Only the standard library is used.
"""
import csv, io, json, sys, zipfile, os
from collections import defaultdict, Counter
from statistics import median

def open_feed(path):
    if path.endswith('.zip'):
        z = zipfile.ZipFile(path)
        return lambda name: io.TextIOWrapper(z.open(name), encoding='utf-8-sig') if name in z.namelist() else None
    return lambda name: open(os.path.join(path, name), encoding='utf-8-sig') if os.path.exists(os.path.join(path, name)) else None

def mins(hms):
    h, m, s = (int(x) for x in hms.strip().split(':'))
    return h * 60 + m + s / 60

def hhmm(m):
    m = int(round(m)) % 1440
    return f"{m // 60:02d}:{m % 60:02d}"

def tri(v):
    return True if v == '1' else False if v == '2' else None

def main(src, out):
    f = open_feed(src)
    rows = lambda n: list(csv.DictReader(f(n))) if f(n) else []
    agencies = {a.get('agency_id', ''): a['agency_name'] for a in rows('agency.txt')}
    stops = {s['stop_id']: s for s in rows('stops.txt')}
    routes = {r['route_id']: r for r in rows('routes.txt')}
    trips = {t['trip_id']: t for t in rows('trips.txt')}
    times = defaultdict(list)
    for st in rows('stop_times.txt'):
        times[st['trip_id']].append(st)

    by_route = defaultdict(list)
    for tid, st in times.items():
        st.sort(key=lambda x: int(x['stop_sequence']))
        by_route[trips[tid]['route_id']].append((tid, st))

    out_routes, used = [], set()
    for rid, tlist in by_route.items():
        r = routes[rid]
        tid, pattern = max(tlist, key=lambda x: len(x[1]))
        seq = [s['stop_id'] for s in pattern]
        used.update(seq)
        # segment minutes from the pattern trip
        t = [mins(s['departure_time'] or s['arrival_time']) for s in pattern]
        total = max(1, t[-1] - t[0])
        # departures of trips running the same first stop
        deps = sorted(mins(st[0]['departure_time']) for _, st in tlist if st[0]['stop_id'] == seq[0])
        gaps = [b - a for a, b in zip(deps, deps[1:]) if b > a]
        dist_km = 0
        for a, b in zip(seq, seq[1:]):
            import math
            la1, lo1, la2, lo2 = map(math.radians, [float(stops[a]['stop_lat']), float(stops[a]['stop_lon']), float(stops[b]['stop_lat']), float(stops[b]['stop_lon'])])
            dist_km += 6371 * 2 * math.asin(math.sqrt(math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2))
        speed = max(8, min(60, dist_km * 1.3 / (total / 60)))
        rtype = r.get('route_type', '3')
        mode = 'metro' if rtype in ('0', '1', '2', '900') else 'bus'
        wheel = Counter(tri(trips[x].get('wheelchair_accessible', '')) for x, _ in tlist).most_common(1)[0][0]
        out_routes.append({
            'id': rid, 'mode': mode, 'operator': agencies.get(r.get('agency_id', ''), ''),
            'name': (r.get('route_short_name') and f"{'Metro' if mode == 'metro' else 'Bus'} {r['route_short_name']}") or r.get('route_long_name', rid),
            'shortName': r.get('route_short_name') or rid, 'longName': r.get('route_long_name', ''),
            'color': '#' + (r.get('route_color') or '2563eb'), 'stops': seq, 'speedKmh': round(speed, 1),
            'service': {'start': hhmm(deps[0]) if deps else '05:30', 'end': hhmm(deps[-1]) if deps else '19:30',
                        'base': round(median(gaps)) if gaps else 30, 'headways': [], 'assumed': False},
            'features': {'wheelchair': wheel, 'priority': None, 'audio': None, 'visual': None},
            'fare': {'type': 'metro' if mode == 'metro' else 'stage'}, 'verified': 'gtfs'
        })

    out_stops = []
    for sid in used:
        s = stops[sid]
        out_stops.append({'id': sid, 'name': s['stop_name'], 'lat': float(s['stop_lat']), 'lng': float(s['stop_lon']),
                          'type': 'bus', 'town': '', 'approx': False,
                          'a11y': {'stepFree': tri(s.get('wheelchair_boarding', '')), 'ramp': None, 'lift': None, 'shelter': None,
                                   'seating': None, 'tactile': None, 'lighting': None, 'audio': None},
                          'a11ySource': 'GTFS wheelchair_boarding' if s.get('wheelchair_boarding') else None, 'verifiedAt': None})
    metro_stops = {sid for r in out_routes if r['mode'] == 'metro' for sid in r['stops']}
    for s in out_stops:
        if s['id'] in metro_stops: s['type'] = 'metro'

    json.dump({'version': 'gtfs', 'notes': 'Converted from GTFS', 'stops': out_stops, 'routes': out_routes},
              open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(f"Wrote {out}: {len(out_stops)} stops, {len(out_routes)} routes")

if __name__ == '__main__':
    if len(sys.argv) != 3:
        print(__doc__); sys.exit(1)
    main(sys.argv[1], sys.argv[2])
