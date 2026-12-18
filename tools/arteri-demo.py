"""Generate an explicitly fictional GTFS for Arteri's welcome/demo network."""
import csv, io, zipfile
from pathlib import Path

stops = {
 'WEST':(-19,1,'Westgate'), 'MARKET':(-15,1,'Market Square'), 'CIVIC':(-10,1,'Civic Centre'),
 'MUSEUM':(-5,1,'Museum'), 'CENTRAL':(0,1,'Central Exchange'), 'UNION':(6,1,'Union Square'),
 'EAST':(12,1,'East Junction'), 'HILL':(17,1,'East Hills'), 'OAK':(21,1,'Oak Park'),
 'NORTH':(0,-13,'North Terminal'), 'LAKE':(0,-8,'Lake Avenue'), 'SCIENCE':(0,-4,'Science Park'),
 'GARDEN':(0,6,'Botanic Gardens'), 'SOUTH':(0,11,'Southgate'), 'DOCKS':(0,16,'The Docks'),
 'RIDGE':(11,-10,'Ridge Park'), 'CAMPUS':(7,-6,'University'), 'POOL':(3,-2,'Aquatic Centre'),
 'OLD':(-4,5,'Old Town'), 'CANAL':(-8,9,'Canal Walk'), 'QUAY':(-12,13,'West Quay'),
 'FOREST':(-19,-8,'Pine Forest'), 'THEATRE':(-15,-4,'Theatre District'),
 'LIBRARY':(11,6,'Public Library'), 'RIVER':(16,11,'Riverside'),
 'MILL':(21,16,'Mill Street'), 'BRIDGE':(-10,8,'Canal Bridge'), 'COURT':(-10,-4,'Studio Court'),
 'PARK':(-10,-9,'Merdeka Park'), 'BAY':(9,16,'South Bay'), 'MARINA':(15,16,'Marina'),
}
routes = [
 ('1','Westgate – Oak Park','C44734',['WEST','MARKET','CIVIC','MUSEUM','CENTRAL','UNION','EAST','HILL','OAK']),
 ('2','North Terminal – The Docks','2679B4',['NORTH','LAKE','SCIENCE','CENTRAL','GARDEN','SOUTH','DOCKS']),
 ('3','Ridge Park – West Quay','168268',['RIDGE','CAMPUS','POOL','CENTRAL','OLD','CANAL','QUAY']),
 ('4','Pine Forest – Mill Street','865BB2',['FOREST','THEATRE','MARKET','CIVIC','MUSEUM','CENTRAL','UNION','LIBRARY','RIVER','MILL']),
 ('5','Merdeka Park – Marina','B37819',['PARK','COURT','CIVIC','BRIDGE','CANAL','QUAY','DOCKS','BAY','MARINA','MILL']),
 ('6','Pine Forest – Oak Park Express','8A3FA0',['FOREST','OAK']),
 ('7','Westgate – Mill Street Express','8A3FA0',['WEST','MILL']),
]
express={
 '6':['FOREST','THEATRE','MARKET','CIVIC','MUSEUM','CENTRAL','UNION','EAST','HILL','OAK'],
 '7':['WEST','MARKET','CIVIC','MUSEUM','CENTRAL','UNION','EAST','LIBRARY','RIVER','MILL'],
}
tables={
 'agency':[['agency_id','agency_name','agency_url','agency_timezone'],['demo','Sagara Transit','https://example.org','Asia/Jakarta']],
 'stops':[['stop_id','stop_name','stop_lat','stop_lon']],
 'routes':[['route_id','agency_id','route_short_name','route_long_name','route_type','route_color','route_desc']],
 'trips':[['route_id','service_id','trip_id','trip_headsign','shape_id','direction_id']],
 'stop_times':[['trip_id','arrival_time','departure_time','stop_id','stop_sequence']],
 'shapes':[['shape_id','shape_pt_lat','shape_pt_lon','shape_pt_sequence']],
 'calendar':[['service_id','monday','tuesday','wednesday','thursday','friday','saturday','sunday','start_date','end_date'],['demo',1,1,1,1,1,1,1,20260101,20301231]],
}
def ll(x,y): return (round(-6.30-y*.00145,7),round(106.65+x*.00145,7))
for id,(x,y,name) in stops.items(): tables['stops'].append([id,name,*ll(x,y)])
for rid,name,color,seq in routes:
    tables['routes'].append([rid,'demo',rid,name,3,color,'Express bus' if rid in express else 'Local bus'])
    for direction in [0,1]:
        way=seq if direction==0 else list(reversed(seq)); tid=f'{rid}-{direction}'
        tables['trips'].append([rid,'demo',tid,stops[way[-1]][2],tid,direction])
        for i,id in enumerate(way):
            time=f'08:{i*4:02}:00';tables['stop_times'].append([tid,time,time,id,i+1])
        street=express.get(rid,seq)
        if direction: street=list(reversed(street))
        shape=0
        for i,id in enumerate(street):
            x,y,_=stops[id];tables['shapes'].append([tid,*ll(x,y),shape]);shape+=1
            if i+1<len(street):
                nx,ny,_=stops[street[i+1]]
                tables['shapes'].append([tid,*ll((x+nx)/2+.12,(y+ny)/2-.10),shape]);shape+=1
p=Path(__file__).resolve().parents[1]/'src'/'assets'/'demo.zip'
with zipfile.ZipFile(p,'w',zipfile.ZIP_DEFLATED) as z:
    for name,rows in tables.items():
        buf=io.StringIO();csv.writer(buf,lineterminator='\n').writerows(rows)
        z.writestr(name+'.txt',buf.getvalue())
