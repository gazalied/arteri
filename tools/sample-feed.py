"""Build an explicitly synthetic, portable GTFS fixture; no external city data."""
import csv, io, zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
tables = {
    'agency': [['agency_id','agency_name','agency_url','agency_timezone'], ['sample','Sample Transit','https://example.org','Asia/Jakarta']],
    'routes': [['route_id','agency_id','route_short_name','route_long_name','route_type','route_color','route_text_color'], ['A','sample','A','North — South','3','087E82','FFFFFF'], ['B','sample','B','West — East','3','CA7542','FFFFFF'], ['C','sample','C','Riverside loop','3','487AB0','FFFFFF']],
    'stops': [['stop_id','stop_name','stop_lat','stop_lon'], ['N','North Station','-6.15','106.80'], ['J','Junction','-6.17','106.80'], ['C','Central','-6.19','106.80'], ['S','South Station','-6.21','106.80'], ['W','West Station','-6.17','106.78'], ['E','East Station','-6.19','106.82'], ['R','Riverside','-6.205','106.825']],
    'trips': [['route_id','service_id','trip_id','direction_id','shape_id']],
    'stop_times': [['trip_id','arrival_time','departure_time','stop_id','stop_sequence']],
    'shapes': [['shape_id','shape_pt_lat','shape_pt_lon','shape_pt_sequence']],
    'calendar': [['service_id','monday','tuesday','wednesday','thursday','friday','saturday','sunday','start_date','end_date'], ['daily',1,1,1,1,1,1,1,'20260101','20301231']],
}
coords = {r[0]:r[2:4] for r in tables['stops'][1:]}
for route, sequence in [('A',['N','J','C','S']), ('B',['W','J','C','E']), ('C',['C','E','R','S','C'])]:
    for direction in (0,1):
        sid = route + str(direction)
        seq = sequence if direction == 0 else sequence[::-1]
        tables['trips'].append([route,'daily',sid,direction,sid])
        for i, stop in enumerate(seq):
            time=f'08:{i*5:02}:00'
            tables['stop_times'].append([sid,time,time,stop,i+1])
            tables['shapes'].append([sid,*coords[stop],i+1])
dest = root/'legacy'/'loom'/'sample-gtfs.zip'
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED) as archive:
    for table, rows in tables.items():
        f=io.StringIO(); csv.writer(f,lineterminator='\n').writerows(rows)
        archive.writestr(table+'.txt',f.getvalue())
print(dest)
