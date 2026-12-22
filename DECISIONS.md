# Decisions for the schematic evaluation

Historical rationale for the experimental desktop renderer; current geographic alignment is a separate display pipeline described in [ARCHITECTURE](ARCHITECTURE.md) and [METHODOLOGY](METHODOLOGY.md).

## Formulate room before geometry

Classic Arteri matches shared infrastructure and solves many boarding and shape irregularities. Its recurring layout issue is structural. It fits a fixed grid and draws centerlines before it makes lane and station demands explicit. Many late fixes have to fit within that geometry. Dense approaches and apparently simple joins compete for the same space. No historical note established why that architecture was originally chosen.

The experimental compiler reuses the shape and boarding foundation. It builds a separate continuous cartographic graph, sizes its lanes and reserves clearance during the placement pass. This keeps the change recoverable and lets us compare the same source feed and interface.

## Computational references

The active Trainsworld worker at [b7dece2](https://github.com/circularsquare/trainsworld/tree/b7dece2ced8445f759d34037a077463f9ec13606/trainworld/app/src/diagram) builds a multilevel rubber sheet, projects graph nodes onto it, runs subsequent directional, routing, separation and ordering stages, and builds ribbons and names. Its sheet and its LSQR graph solve are separate numerical systems. The carry optionally uses WASM to transform context. Bus-only regions can take a full layout. Near rail, buses may use a lighter overlay. Its bus graph uses representative hop geometry by endpoint pair. That abstraction alone would lose distinctions between bus paths with the same stops on different roads.

Arteri's implementation is independent. It uses bounded graph relaxation and its existing shape-qualified graph. No Trainsworld source or assets were incorporated. Arteri retains GPL-3.0 and Trainsworld retains its own AGPL-3.0 terms.

## LOOM alternative

The Freiburg port remains executable and separate from the passenger compiler. `gtfs2graph` reads expanded GTFS into a line graph, `topo` conflates shared geometry, `loom` orders strands, `octi` searches schematic routes, and `transitmap` emits SVG. The browser port uses heuristics without the upstream ILP solvers. The wrapper contains its source archive, patch, build instructions and GPL notice. All five bundled WASM stages ran in the sample fixture. Its output does not by itself prove equivalent boarding, stop access, direction or hit-tested selection. It remains a useful comparator.

The shipped experiment adds no external provider, authentication, server or map data dependency. Public source feeds used in benchmarks are downloaded at test time.
