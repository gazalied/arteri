# Arteri source map

| Area | Main files |
| --- | --- |
| GTFS intake and workers | `dist/feed.mjs`, `dist/feed-reader-worker.mjs`, `dist/compile-worker.mjs` |
| Shape evidence, passenger graph and trips | `dist/atlas.mjs`, `dist/passenger-graph.mjs`, `dist/passenger-topology.mjs`, `dist/trip-guides.mjs`, `dist/pattern-paths.mjs` |
| Classic schematic | `dist/grid-layout.mjs`, `dist/access-layout.mjs`, `dist/boarding-spines.mjs`, `dist/junction-geometry.mjs` |
| Alternative geometry and ordering | `dist/bundle-layout.mjs` |
| Lane sharing, ink and symbols | `dist/service-lanes.mjs`, `dist/corridor-slots.mjs`, `dist/lane-ink.mjs`, `dist/stop-presentation.mjs`, `dist/diagram.mjs` |
| Maps and view synchronization | `dist/arteri.mjs`, `dist/geographic.mjs`, `dist/viewport.mjs` |
| Phone Pre-Beta UI and exact boarding/route focus | `dist/mobile-prebeta.css`, `dist/mobile-sheet.mjs`, `dist/mobile-network.mjs`, `dist/arteri.mjs` |
| Road/rail mode and automatic display matching | `dist/transit-mode.mjs`, `dist/auto-alignment.mjs`, `dist/osm-match.mjs`, `dist/osm-alignment-worker.mjs`, `dist/road-alignment.mjs` |
| Regional graph data and import | `dist/osm-graph.mjs`, `dist/osm-pbf.mjs`, `dist/osm-graph/`, `tools/build-osm-pack.py` |
| Geographic alignment audit | `tests/osm-alignment.mjs`, `tests/auto-alignment.mjs`, `tools/audit-auto-align.mjs`, `tools/align-gtfs.mjs` |
| Layers and fieldwork | `dist/field-data.mjs`, `dist/field.mjs`, `dist/ride-geometry.mjs` |
| Standalone LOOM port | `dist/loom/`, `tests/engine.cjs` |
| Evaluation | `tests/bundle-layout.mjs`, `tests/browser-schematic.cjs`, `tools/benchmark-schematic.mjs`, `tools/render-comparison.cjs` |
