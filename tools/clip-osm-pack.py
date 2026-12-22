#!/usr/bin/env python3
"""Optional public-data pack reduction: retain OSM edges near supplied private
GTFS shapes and all passenger tracks. Result contains only OSM data.
Use for an initial compact transit coverage pack, not as a full regional road graph.
Requires numpy/scipy. No source GTFS is written to output.
"""
import argparse,base64,collections,csv,gzip,io,json,math,pathlib,zipfile
import numpy as np
from scipy.spatial import cKDTree
p=argparse.ArgumentParser(description=__doc__);p.add_argument('pack');p.add_argument('feed');p.add_argument('output');p.add_argument('--radius',type=float,default=100);a=p.parse_args()
z=zipfile.ZipFile(a.feed);rows=collections.defaultdict(list)
for r in csv.DictReader(io.TextIOWrapper(z.open('shapes.txt'),encoding='utf-8-sig')):
 rows[r['shape_id']].append((int(r['shape_pt_sequence']),float(r['shape_pt_lon']),float(r['shape_pt_lat'])))
scale=np.array([110600,111320]);points=[]
for v in rows.values():
 x=np.array([(q[1],q[2]) for q in sorted(v)])*scale
 if len(x)<2:continue
 for A,B in zip(x[:-1],x[1:]):
  dist=np.linalg.norm(B-A)
  if dist>5000:continue
  points.extend(np.linspace(A,B,max(2,math.ceil(dist/20)+1)))
tree=cKDTree(np.array(points));src=pathlib.Path(a.pack);out=pathlib.Path(a.output);out.mkdir(parents=True,exist_ok=True)
manifest=json.loads((src/'manifest.json').read_text());files=[];total=0
for f in manifest['tiles']:
 data=json.loads(gzip.decompress(base64.b64decode((src/f).read_text())))
 edges=np.array(data['edges'],dtype=np.int64)
 A=edges[:,3:5]/1e7*scale;B=edges[:,5:7]/1e7*scale
 # Conservative edge selection: a long edge gets an expanded midpoint bound.
 d,_=tree.query((A+B)/2);length=np.linalg.norm(B-A,axis=1)
 keep=d<=a.radius+length/2+10
 rail={i for i,t in enumerate(data['tags']) if t.get('railway')}
 if rail:keep|=np.isin(edges[:,7],list(rail))
 edges=edges[keep]
 if len(edges)==0:continue
 tags=[];remap={}
 for i in np.unique(edges[:,7]):remap[int(i)]=len(tags);tags.append(data['tags'][int(i)])
 packed=edges.tolist()
 for e in packed:e[-1]=remap[e[-1]]
 content=json.dumps({'tags':tags,'edges':packed},separators=(',',':')).encode()
 (out/f).write_text(base64.b64encode(gzip.compress(content,compresslevel=8,mtime=0)).decode())
 files.append(f);total+=len(edges)
manifest.update(tiles=files,coverage=f'OSM roads near transit corridors (buffer {a.radius:g}m) plus rail network; not a complete regional road extract.',version=manifest['version']+'-transit-corridors-v1')
(out/'manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
print(len(files),total,sum(f.stat().st_size for f in out.glob('*.txt'))/1024/1024)
