# Arteri source map

| Area | Main files |
| --- | --- |
| GTFS intake, offline processing of an opened feed | `dist/feed.mjs`, `dist/compile-worker.mjs` |
| Shape evidence, passenger graph and trips | `dist/atlas.mjs`, `dist/passenger-graph.mjs`, `dist/passenger-topology.mjs`, `dist/trip-guides.mjs`, `dist/pattern-paths.mjs` |
| Classic schematic | `dist/grid-layout.mjs`, `dist/access-layout.mjs`, `dist/boarding-spines.mjs`, `dist/junction-geometry.mjs` |
| Alternative geometry and ordering | `dist/bundle-layout.mjs` |
| Lane sharing, ink and symbols | `dist/service-lanes.mjs`, `dist/corridor-slots.mjs`, `dist/lane-ink.mjs`, `dist/stop-presentation.mjs`, `dist/diagram.mjs` |
| Maps and view synchronization | `dist/arteri.mjs`, `dist/geographic.mjs`, `dist/viewport.mjs` |
| Layers and fieldwork | `dist/field-data.mjs`, `dist/field.mjs`, `dist/ride-geometry.mjs` |
| Standalone LOOM port | `dist/loom/`, `tests/engine.cjs` |
| Evaluation | `tests/bundle-layout.mjs`, `tests/browser-schematic.cjs`, `tools/benchmark-schematic.mjs`, `tools/render-comparison.cjs` |
