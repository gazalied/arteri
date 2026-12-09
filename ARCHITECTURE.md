# Arteri architecture

The geographic map and fieldwork tools consume the source transit model. Neither reads geographic positions from schematic ribbons.

```mermaid
flowchart LR
  A["Local GTFS ZIP"] --> B["Source model and ordered calls"]
  B --> C["Geographic map"]
  B --> D["Shape matching and passenger graph"]
  D --> E["Schematic layout and ink"]
  E --> F["Canvas and SVG"]
```

`feed.mjs` normalizes routes, stops, shape geometry, parent relationships, trip patterns, directions and access flags. GTFS transfers remain source relationships. `field-data.mjs` qualifies IDs by layer when combining datasets. Saved fieldwork, layers and captures remain device-local. The model covers map and fieldwork needs. It currently omits a complete schedule, calendar and realtime model.

`atlas.mjs` matches measured traces and retains estimated links separately. `passenger-graph.mjs` locates boarding points and preserves passenger paths. `pattern-paths.mjs` projects ordered calls onto directed walks through shared roads. Shape evidence matters when the same stops are joined by distinct paths.

The classic schematic uses its corridor fitting and grid. The alternate branch builds a cartographic graph before grid fitting. Runs split at boarding anchors, membership changes and junctions. Consecutive geographic vertices with no structural purpose can be simplified along a run. Lanes are classified before geometry is solved. `bundle-layout.mjs` sizes and places the runs, then uses evidence from complete directed paths to order shared ribbons across branches. Separate platform IDs and original coordinates stay intact, including when two schematic ports have to move apart.

`compile-worker.mjs` handles work off the UI thread, with cancellation checks during matching and the layout passes. A failed experimental layout falls back to the classic compiler. The user sees a fallback status. The existing viewer keeps the same geographic source and reads source stop IDs for camera synchronization. Canvas and SVG use the same ink scene and hit-tested line geometry. Local layer persistence saves source models. URL selection of the alternate compiler does not change the layer schema.
