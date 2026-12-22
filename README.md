# Arteri · Mobile Pre-Beta / Desktop Alpha 0.0.16

A browser transit map studio. Open a GTFS Schedule ZIP to explore a geographic map in MapLibre or an interactive corridor diagram. GTFS processing takes place locally in a worker. No API key or GTFS upload endpoint is required.

[Open Arteri on GitHub Pages](https://gazalied.github.io/arteri/) or [try the experimental bundle layout](https://gazalied.github.io/arteri/?schematic=bundle-v2). In Schematic view, use the Renderer menu to switch between Classic and Bundle v2 with the same loaded network. Classic opens by default. To run locally, serve `dist/` over HTTP. See [benchmarks and renders](BENCHMARKS.md), [architecture](ARCHITECTURE.md), [source map](CODEMAP.md), [cartography](CARTOGRAPHY.md), [decisions](DECISIONS.md) and [limitations](KNOWN_ISSUES.md). The descriptions below refer to the classic renderer unless stated otherwise.

The compiler matches GTFS shapes and stop sequences to build a shared corridor graph. It combines supported traces of the same carriageway, removes unserved ends, and fits long through runs on a square grid. Small terminal circuits are reduced to a common stem when all the stops use the same way out, and redundant ramp arms are folded into one turn. Only connected streets share those adjustments, and their boarding coordinates limit how far the schematic can move. Geographic coordinates, service identities, stop order and transfer data stay in the source feed.

Compact and Detailed share the same corridor geometry. Compact draws one stroke for services of the same kind where they share a corridor, with separate strokes for BRT and regular buses. Detailed keeps a route in the same lane across a continuing corridor and separates distinct boarding patterns. Stop labels can wrap or use a short leader. A station bar groups corresponding boarding marks; opposite curb stops keep separate points and can share a caption. Click a code to select a trip pattern, or a shared stroke to list its routes. Selecting a stop highlights the full paths of patterns that serve it in either map. Other patterns stay in faint gray. Nearby stops use straight-line GTFS coordinates and appear separately from GTFS transfers. Route colors follow the feed.

Geographic view uses the original shapes and stop coordinates. Dashed sections are inferred from GTFS stop order. The current schematic can be exported as SVG with its lane mode and grid. Compiled maps saved by earlier versions can be reopened and recompiled; a GTFS ZIP remains the source for full schedule data.

Serve `dist/` over HTTP. Run `node tests/arteri.mjs [GTFS ZIP ...]` for the legacy stop-graph checks and `node tests/atlas.mjs [GTFS ZIP ...]` for shared corridor, stop and route integrity checks. Run `node tests/viewport.mjs` for camera synchronization. `python tools/arteri-demo.py` rebuilds the fictional demo.

`node tools/render-audit.mjs input.zip output-directory` creates a network overview and 25 overlapping regional SVGs in each schematic mode for visual regression review.

Ride matches device GPS fixes to GTFS shapes and ordered stops. Camera shows nearby stops by GPS and compass bearing on compatible phones; it does not recognize signs or use live operator data. Layers adds GTFS ZIPs to a single network, with separate IDs for each source. Record accepts GPS traces or a manually drawn route. Review suggested stops, edit the line, then save as a local layer, export an editable backup or export a GTFS ZIP. Keep Arteri in the foreground while recording. Browser storage is device-local.

## Source map

| Responsibility | Files |
| --- | --- |
| Page, controls and selection | `dist/index.html`, `dist/arteri.css`, `dist/arteri.mjs` |
| Read GTFS and run the current compiler off the UI thread | `dist/feed.mjs`, `dist/compile-worker.mjs`, `dist/atlas.mjs` |
| Build shared tracks and preserve actual calls | `dist/passenger-graph.mjs`, `dist/carriageways.mjs`, `dist/passenger-topology.mjs` |
| Simplify the drawing on the grid | `dist/boarding-spines.mjs`, `dist/recover-corridors.mjs`, `dist/grid-layout.mjs`, `dist/access-layout.mjs` |
| Follow trips and choose an emphasis | `dist/pattern-paths.mjs`, `dist/trip-guides.mjs` |
| Draw the raw geography or the diagram | `dist/geographic.mjs`, `dist/diagram.mjs`, `dist/service-lanes.mjs`, `dist/lane-ink.mjs`, `dist/viewport.mjs` |
| GPS, camera, layers and draft editing | `dist/field.mjs`, `dist/field-data.mjs`, `dist/ride-geometry.mjs`, `dist/field.css` |
| Verify outcomes | `tests/`, `tools/render-audit.mjs` |

The older stop-only compiler lives in `tests/reference/` for comparison. The deployed application uses the corridor compiler.

The original Freiburg LOOM browser wrapper remains at `dist/loom/index.html`; its license, engine source, patches and credits are included. Arteri's compiler is independent of those WebAssembly stages.

On phones (up to 720 CSS px), Pre-Beta opens on the geographic map with search and Settings at the top. Drag a route or stop card down to peek, or up to see more, without moving the map. All enabled routes are visible on Home. Route directions and via patterns are selected independently. Stations with an explicit GTFS parent have one map marker, but the individual stop IDs and calls remain available in the station card. The desktop UI and schematic tools are unchanged. Settings contains layers and exports where available. In Geographic, tap a transit stroke to see routes on that section; the compass resets map rotation. Camera groups close stops with the same name and shows approximate, selectable markers within 320 m. The manifest supports standalone installation on compatible browsers; offline startup is not provided.

The mobile geographic view can apply individually reviewed, display-only OSM alignments from `dist/road-alignments.json`. Each entry is bound to the complete source-shape coordinate fingerprint; changed or unrecognized shapes are shown as supplied. See `dist/credits.html` for the road ways and data license. GTFS stop coordinates, trip ordering, tracking and exports remain unchanged.

### Propose a road or rail alignment offline

`node tools/align-gtfs.mjs feed.zip osm.json proposed.json --route CODE --shape SHAPE_ID --comparison compare.geojson`

Use a local OpenStreetMap Overpass `out geom` JSON extract that covers the route. The matcher reads GTFS `route_type`: buses use connected vehicle roads with applicable direction/access tags; rail uses compatible railway tracks. It does not match ferries or unknown modes. Sparse, disconnected, ambiguous or poor matches are left untouched. It does not resolve all turn-restriction relations or conditional access, so review the proposed geometry before using it. For a small section, add `--slice START:END` using zero-based, end-exclusive shape indices. The optional comparison contains source GTFS coordinates, so keep it private unless you have rights to share it.

On a phone, **Pengaturan → Lainnya → Impor penyelarasan OSM** applies the reviewed file on that device. It affects the displayed line only and requires an exact source-shape fingerprint. ARTERI does not fetch OSM extracts or upload GTFS for this process. The built-in catalog covers only individually reviewed sections, not the whole network.


### Geographic map matching (mobile)
GTFS shapes are automatically compared against road or track topology from OSM in a background worker. The original GTFS, stops, directions, schedules, ride tracking, and schematic/desktop geometry are not changed. The included Jakarta-area graph contains roads near transit corridors and passenger rail from Geofabrik's 2026-12-21 Java snapshot, not all streets. For a different region or missing roads, open **Pengaturan → Lainnya → Tambah jaringan OSM regional** and choose a regional .osm.pbf (up to 128 MiB) or OSM JSON with way/node IDs and full geometry (up to 64 MiB). The graph persists locally and applies automatically to newly opened feeds, without sending feed data to a matching service. Missing shapes, unsupported modes, incomplete graph coverage or ambiguous paths retain raw GTFS geometry. The Settings status reports completed and partially matched shapes. See [OSM graph packaging](dist/osm-graph/README.md) to deploy additional automatic region packs. Matching is visual, not turn-by-turn routing, and does not guarantee every mapped segment is correct.
