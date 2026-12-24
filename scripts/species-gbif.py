#!/usr/bin/env python3
"""Writes species-gbif.json: for each guide page name its GBIF numbers (the name itself and its accepted name).
Run after species-lookup.json changes. Reads the public GBIF name list only. Stops if two pages would share a number."""
import json, os, time, urllib.parse, urllib.request
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')

def get(url):
    for wait in (3, 10, None):
        try:
            return json.load(urllib.request.urlopen(url, timeout=40))
        except OSError:
            if wait is None:
                raise
            time.sleep(wait)

pages = json.load(open(os.path.join(ROOT, 'species-lookup.json')))
out, owner = {}, {}
for name in sorted(pages):
    m = get('https://api.gbif.org/v1/species/match?kingdom=Fungi&strict=true&name=' + urllib.parse.quote(name))
    if m.get('matchType') != 'EXACT' or m.get('rank') != 'SPECIES':
        print('no exact species match, left out:', name)
        continue
    out[name] = sorted({k for k in (m.get('usageKey'), m.get('acceptedUsageKey')) if k})
    for k in out[name]:
        if owner.setdefault(k, name) != name:
            raise SystemExit(f'{k} belongs to two pages: {owner[k]} and {name}')
json.dump(out, open(os.path.join(ROOT, 'species-gbif.json'), 'w'), indent=0)
print(len(out), 'of', len(pages), 'pages')
