#!/usr/bin/env python3
"""Convert an OSM PBF regional extract into static road/rail graph tiles.
Requires pyosmium (pip install osmium). Output is ODbL data, not GTFS.
Example: python tools/build-osm-pack.py region.osm.pbf dist/osm-graph/region --bbox 106.55,-6.65,107.20,-6.00 --source https://download.geofabrik.de/... --version 2026-12-21
"""
import argparse, base64, collections, gzip, json, math, pathlib
import osmium
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('pbf');p.add_argument('output');p.add_argument('--bbox',required=True);p.add_argument('--source',required=True);p.add_argument('--version',required=True)
a=p.parse_args();lo,bot,hi,top=map(float,a.bbox.split(','));out=pathlib.Path(a.output);out.mkdir(parents=True,exist_ok=True)
step=.05; west,south,east,north=math.floor(lo/step),math.floor(bot/step),math.floor(hi/step),math.floor(top/step)
roads=set('motorway trunk primary secondary tertiary unclassified residential living_street service motorway_link trunk_link primary_link secondary_link tertiary_link busway bus_guideway'.split())
rails=set('rail narrow_gauge subway light_rail tram monorail'.split())
keys='highway railway area foot bus psv motorcar motor_vehicle vehicle access service usage abandoned disused construction proposed oneway oneway:bus oneway:psv junction oneway:conditional access:conditional'.split()
tiles=collections.defaultdict(list)
# Keep OSM node ids, even when the road crosses another road geometrically.
class Handler(osmium.SimpleHandler):
    def way(self,w):
        t=w.tags
        if t.get('highway') not in roads and t.get('railway') not in rails:return
        tags={k:t[k] for k in keys if k in t}
        prev=None
        for n in w.nodes:
            if not n.location.valid():prev=None;continue
            v=(n.ref,n.lon,n.lat)
            if prev is not None:
                u=prev; x1,y1,x2,y2=u[1],u[2],v[1],v[2]
                l,r=math.floor(min(x1,x2)/step),math.floor(max(x1,x2)/step)
                b,t=math.floor(min(y1,y2)/step),math.floor(max(y1,y2)/step)
                if l<=east and r>=west and b<=north and t>=south and u[0]!=v[0] and (x1!=x2 or y1!=y2):
                    row=(w.id,u[0],v[0],round(x1*1e7),round(y1*1e7),round(x2*1e7),round(y2*1e7),tags)
                    for x in range(max(l,west),min(r,east)+1):
                        for y in range(max(b,south),min(t,north)+1):tiles[(x,y)].append(row)
            prev=v
Handler().apply_file(a.pbf,locations=True,idx='flex_mem')
files=[]
for (x,y),rows in sorted(tiles.items()):
    index={};tags=[];packed=[]
    for *row,tag in rows:
        k=json.dumps(tag,sort_keys=True,separators=(',',':'))
        if k not in index:index[k]=len(tags);tags.append(tag)
        packed.append([*row,index[k]])
    content=json.dumps({'tags':tags,'edges':packed},separators=(',',':')).encode()
    f=f'{x}_{y}.txt';(out/f).write_text(base64.b64encode(gzip.compress(content,compresslevel=6,mtime=0)).decode())
    files.append(f)
manifest={'format':'arteri-osm-tiles-v1','version':a.version,'step':step,'source':a.source,'license':'ODbL-1.0','bounds':[west*step,south*step,(east+1)*step,(north+1)*step],'tiles':files}
(out/'manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
print(f'{len(files)} tiles, {sum(len(v) for v in tiles.values()):,} segments, {sum(f.stat().st_size for f in out.glob("*.txt"))/1024/1024:.1f} MiB')
