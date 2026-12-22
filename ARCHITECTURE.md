# Arteri architecture

The source transit model is shared by geography, schematic and fieldwork. Neither geographic view nor fieldwork reads geographic positions from schematic ribbons. On phones a separate display-only geographic matching worker can refine source shapes without editing the model.

```mermaid
flowchart LR
  A["Local GTFS ZIP"] --> B["Source model and ordered calls"]
  B --> C["Geographic map"]
  B --> G["Phone-only alignment jobs"]
  H["Local or bundled OSM topology"] --> G
  G --> I["Background matcher and local cache"]
  I --> C
  B --> D["Shape matching and passenger graph"]
  D --> E["Schematic layout and ink"]
  E --> F["Canvas and SVG"]
```

`feed.mjs` normalizes routes, stops, shape geometry, parent relationships, trip patterns, directions and access flags. GTFS transfers remain source relationships. `field-data.mjs` qualifies IDs by layer when combining datasets. Saved fieldwork, layers and captures remain device-local. The model covers map and fieldwork needs. It currently omits a complete schedule, calendar and realtime model.

`atlas.mjs` matches measured traces and retains estimated links separately. `passenger-graph.mjs` locates boarding points and preserves passenger paths. `pattern-paths.mjs` projects ordered calls onto directed walks through shared roads. Shape evidence matters when the same stops are joined by distinct paths.

The classic schematic uses its corridor fitting and grid. The alternate branch builds a cartographic graph before grid fitting. Runs split at boarding anchors, membership changes and junctions. Consecutive geographic vertices with no structural purpose can be simplified along a run. Lanes are classified before geometry is solved. `bundle-layout.mjs` sizes and places the runs, then uses evidence from complete directed paths to order shared ribbons across branches. Separate platform IDs and original coordinates stay intact, including when two schematic ports have to move apart.

`compile-worker.mjs` handles work off the UI thread, with cancellation checks during matching and the layout passes. A failed experimental layout falls back to the classic compiler. The user sees a fallback status. Desktop geography retains the source shapes and the viewer reads source stop IDs for camera synchronization. Canvas and SVG use the same ink scene and hit-tested line geometry. Local layer persistence saves source models. URL selection of the alternate compiler does not change the layer schema.

## Mobile geographic alignment

`osm-alignment-worker.mjs` receives immutable geometry and ordered-call jobs from `auto-alignment.mjs`; it independently obtains a region pack using `osm-graph.mjs` or reads a device-local regional extract in `osm-pbf.mjs`. `transit-mode.mjs` maps defined GTFS route types to road or rail profiles. The shared matcher (`osm-match.mjs`, also used by the offline CLI) proposes connected shape-index patches. Results undergo per-window and complete-sequence checks, and unresolved parts are not modified.

`road-alignment.mjs` validates reviewed patches using source coordinate fingerprints and combines them with compatible automatic patches. `geographic.mjs` applies the display result progressively to the MapLibre source. Feed models, Ride tracking, GPS recording, desktop source geometry, schematic generation and exports never read this matched display geometry. The worker caches result identities and graph assets on the device; the original data remains available.

`mobile-prebeta.css`, `mobile-sheet.mjs` and `mobile-network.mjs` handle phone-only controls, panel gestures and the route/stop presentation. The initial inline viewport check selects the phone shell before module evaluation. The map-type dialog calls the same shared mode-switching and camera-transfer logic; mobile compiles the GTFS schematic only on demand using the existing worker. Desktop Alpha components are retained. See [CODEMAP](CODEMAP.md) for file navigation.
