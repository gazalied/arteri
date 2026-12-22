# ARTERI

**Transit map studio · Mobile Pre-Beta / Desktop Alpha 0.0.16**

ARTERI turns a local GTFS Schedule feed into an interactive public-transport map. Its aim is to make routes, stops, directions, and service variations understandable across different operators and cities, while preserving the source network.

[Open the app](https://gazalied.github.io/arteri/) · [Current status](STATUS.md) · [Version history](CHANGELOG.md) · [Validation](VALIDATION.md)

## Explore a network

| Phone (up to 720 CSS px) | Desktop |
| --- | --- |
| Map-first geographic view, map-type picker, search, draggable route and stop panels, Settings | Geographic and schematic views; Classic schematic is the default |
| Filter the map by a selected route, pattern or served stop | Classic and experimental Bundle v2 renderers, Compact/Detailed, SVG export |
| Automatic mode-aware OSM alignment where a graph is available | Original GTFS geographic geometry, without phone-only alignment |
| Home, Ride, Camera and Record | Existing Alpha controls and field tools |

- **Open a GTFS ZIP:** view operator route colours, ordered stops, directions and via patterns. Add more feeds with source-qualified IDs.
- **Explore places:** station grouping respects explicit GTFS parents; individual boarding locations and services remain available. Nearby places are not automatically transfers.
- **Ride and Camera:** GPS-based route/stop matching and approximate nearby-stop markers using compatible device sensors. These do not provide live operator vehicle data or sign recognition.
- **Record:** record a GPS trace or digitize a route manually, review stops and export a local layer or GTFS ZIP. Keep the app in the foreground during recording.

## Geographic alignment

On phones, ARTERI processes source shapes in a background worker. Buses use connected OSM vehicle roads; rail modes use compatible tracks. It attempts all eligible source shapes, keeps uncertain sections as supplied, and stores results on the device. Station coordinates, stop calls, route identity, source GTFS and exports are unchanged.

The included Jakarta-area OSM pack covers roads near transit corridors and passenger rail, not all regional streets. For another city or additional roads, use **Settings → Lainnya → Tambah jaringan OSM regional** and import a regional `.osm.pbf` (up to 128 MiB) or OSM JSON with way/node IDs and complete geometry (up to 64 MiB). Existing reviewed corrections remain available. No GTFS is sent to an external map-matching service.

The current TransJakarta audit attempted all 694 source shapes: 654 had accepted corrections, including 14 fully matched; about 71% of total shape length was matched. This measures algorithm acceptance, not ground-truth accuracy. See [validation](VALIDATION.md) and [methodology](METHODOLOGY.md).

## Geographic versus schematic

The schematic is a separate GTFS-derived cartographic representation. Classic remains the desktop default and Bundle v2 is experimental. It must preserve route identities, ordered boarding calls and transfer relationships while simplifying the drawing. Dense junctions still need work. On phones, tap the layers icon to switch between Geografis and Skematis; the schematic is generated on demand from the loaded GTFS, while geographic view remains the startup default.

[Historical desktop comparison](BENCHMARKS.md) (not a current mobile screenshot):

![Historical Classic and experimental Bundle v2 schematic comparison near Menteng–Gondangdia](benchmarks/transjakarta-menteng-gondangdia.jpg)

## Run locally

Serve the static app over HTTP (Python 3 and Node.js 22 for tests):

```sh
python -m http.server 8133 --directory dist
# then open http://localhost:8133/
node tests/arteri.mjs
node tests/atlas.mjs
node tests/bundle-layout.mjs
node tests/local-style.mjs
node tests/viewport.mjs
node tests/field.mjs
```

The mobile interface is served at the same URL, selected by viewport. The manifest permits standalone installation on supported browsers; offline startup is not supplied. Feed ZIPs are processed locally and are excluded from source control.

## Documentation

| Document | Purpose |
| --- | --- |
| [STATUS](STATUS.md) | Current product state, limitations and next priorities |
| [CHANGELOG](CHANGELOG.md) | Dated release history |
| [ARCHITECTURE](ARCHITECTURE.md) | Data model and processing/rendering design |
| [METHODOLOGY](METHODOLOGY.md) | Geographic matching, schematic semantics and data assumptions |
| [VALIDATION](VALIDATION.md) | Test evidence, results and reproducibility |
| [BENCHMARKS](BENCHMARKS.md) | Historical schematic benchmark and visual comparisons |
| [CARTOGRAPHY](CARTOGRAPHY.md) / [DECISIONS](DECISIONS.md) | Schematic design and rationale |
| [CODEMAP](CODEMAP.md) / [KNOWN ISSUES](KNOWN_ISSUES.md) | Source navigation and outstanding issues |

## Credits and license

ARTERI uses MapLibre GL JS, OpenFreeMap basemaps, OpenStreetMap, fflate, and PT Sans. The original Freiburg LOOM port remains separate as a comparator. Code is [GPL-3.0](LICENSE). Regional OSM graph data and reviewed OSM-derived corrections are © OpenStreetMap contributors under ODbL 1.0; see [credits](https://gazalied.github.io/arteri/credits.html) and the [graph manifest](dist/osm-graph/jakarta/manifest.json).
