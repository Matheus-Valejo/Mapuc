"""Refresh the small OSM walking graph; python3 scripts/update-walking-network.py [osm.xml]."""
import sys, json, urllib.request, xml.etree.ElementTree as ET
from pathlib import Path
from datetime import datetime, timezone

BOUNDS = [-43.235798, -22.982222, -43.231003, -22.9773]
URL = 'https://api.openstreetmap.org/api/0.6/map?bbox=' + ','.join(map(str, BOUNDS))
xml = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urllib.request.urlopen(URL, timeout=45).read()
root = ET.fromstring(xml)
def tags(element): return {t.get('k'): t.get('v') for t in element.findall('tag')}
def allowed(t):
    return t.get('foot', t.get('access', 'yes')) not in ('no', 'private', 'use_sidepath') and not t.get('access:conditional') and not t.get('foot:conditional')
nodes = {n.get('id'): n for n in root.findall('node')}
points, edges, indices = [], [], {}
def index(ref):
    if ref not in indices:
        indices[ref] = len(points)
        points.append([float(nodes[ref].get('lon')), float(nodes[ref].get('lat'))])
    return indices[ref]
def usable(ref):
    n = nodes[ref]; lon, lat = float(n.get('lon')), float(n.get('lat')); t = tags(n)
    return BOUNDS[0] <= lon <= BOUNDS[2] and BOUNDS[1] <= lat <= BOUNDS[3] and allowed(t) and t.get('barrier') not in ('wall','fence','retaining_wall')
for way in root.findall('way'):
    t = tags(way)
    if t.get('highway') not in ('footway','pedestrian','path','steps','service','living_street','residential','unclassified','tertiary','cycleway'): continue
    if not allowed(t) or t.get('area') == 'yes' or t.get('indoor') == 'yes': continue
    if t.get('highway') == 'cycleway' and t.get('foot') not in ('yes','designated','permissive'): continue
    # Directed footpaths require a directed routing graph; omit instead of routing backwards.
    if t.get('oneway:foot') in ('yes','-1'): continue
    refs = [n.get('ref') for n in way.findall('nd')]
    for a,b in zip(refs,refs[1:]):
        if a != b and usable(a) and usable(b):
            edges.append(dict(a=index(a), b=index(b), **({'stairs':True} if t['highway']=='steps' else {})))
result = {'source': URL, 'license':'ODbL-1.0', 'attribution':'© OpenStreetMap contributors', 'retrievedAt': datetime.now(timezone.utc).isoformat(), 'bounds':BOUNDS, 'nodes':points, 'edges':edges}
output = Path(__file__).resolve().parents[1] / 'src/routing/network.json'
output.write_text(json.dumps(result, ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{len(points)} nodes, {len(edges)} edges: {output}')
