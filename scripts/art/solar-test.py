"""Cross-check solar-test.mjs results against PyEphem 4.2. Prints JSON to stdout."""
import datetime as dt
import json
import math
import os
from pathlib import Path
import subprocess
import sys

import ephem


def js_records(tz):
    script = Path(__file__).with_suffix('.mjs')
    return json.loads(subprocess.check_output(
        ['node', str(script), '--json'], env={**os.environ, 'TZ': tz}
    ))


def delta_deg(a, b):
    return (a - b + 180) % 360 - 180


def check(record):
    observer = ephem.Observer()
    observer.lon = str(record['lon'])
    observer.lat = str(record['lat'])
    observer.elevation = 0
    # Compare geometric centres at -0.833 degrees. Disable further refraction.
    observer.pressure = 0
    observer.horizon = '-0.833'
    utc = dt.datetime.fromisoformat(record['date']) - dt.timedelta(hours=8)
    observer.date = utc
    sun = ephem.Sun()
    events = {
        'sunrise': observer.next_rising(sun, use_center=True),
        'noon': observer.next_transit(sun),
        'sunset': observer.next_setting(sun, use_center=True),
    }
    errors = record['errors'] = {}
    for key, reference in events.items():
        expected = (reference.datetime() - utc).total_seconds() / 60
        errors[key + '_minutes'] = abs(record['day'][key] - expected)
    for point in record['samples']:
        observer.date = utc + dt.timedelta(minutes=point['minute'])
        sun.compute(observer)
        az, alt = math.degrees(sun.az), math.degrees(sun.alt)
        point['reference'] = {'azimuth': az, 'altitude': alt}
        point['az_error'] = abs(delta_deg(point['azimuth'], az))
        point['alt_error'] = abs(alt - point['altitude'])
        if point['shadow']:
            shadow = point['shadow']
            bearing = math.degrees(math.atan2(shadow['east'], -shadow['south'])) % 360
            shadow['bearing'] = bearing
            shadow['error'] = abs(delta_deg(bearing, az + 180))
            assert abs(math.hypot(shadow['east'], shadow['south'])
                       - 1 / math.tan(math.radians(alt))) < 0.1
    for key in ['az', 'alt']:
        errors[key + '_degrees'] = max(p[key + '_error'] for p in record['samples'])
    errors['shadow_degrees'] = max(p['shadow']['error'] for p in record['samples'] if p['shadow'])


records = js_records('UTC')
assert records == js_records('Asia/Taipei') == js_records('America/Los_Angeles')
for record in records:
    check(record)
maxima = {key: max(r['errors'][key] for r in records) for key in records[0]['errors']}
print('PyEphem', ephem.__version__, maxima, file=sys.stderr)
print(json.dumps({'ephem': ephem.__version__, 'maxima': maxima, 'records': records},
                 ensure_ascii=False, indent=2))
assert all(value < (3 if key.endswith('minutes') else 1) for key, value in maxima.items())
