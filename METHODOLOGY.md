# ARTERI — Methodology

## Source model

The primary transport source is an imported [GTFS Schedule](https://gtfs.org/documentation/schedule/reference/) ZIP. Route types, trips, ordered calls, shapes, stop IDs, parent stations and explicit transfers are separate records. A source shape is not itself proof of service at every nearby platform. Route patterns may have different stop sequences or shapes; their differences must remain visible and traceable.

The geographic layer is drawn from observed source shapes where available. Inferred straight connections derived from ordered stops are marked as estimates and are not eligible for automatic matching. Explicit station parents can group map markers, but individual boarding IDs remain the source of service membership. Mere proximity cannot establish a transfer or shared platform.

## Geographic map matching (phones)

The automatic matching system is a display-only transformation. It does not edit GTFS, change stop coordinates, introduce new trips, or replace the transport network with OSM routing.

1. Read `route_type` and determine a compatible road or rail profile. Unsupported modes and missing source shapes stay unchanged.
2. Select local OSM graph edges near the observed shape. OSM way/real node IDs preserve topology; geometrically crossing roads or tracks are not connected unless their source nodes connect.
3. Construct candidate projections along the shape and score correspondence in distance, heading and connected travel. Vehicle roads respect the supported direction/access tags; rail profiles use the appropriate mapped track types.
4. Recursively split difficult or lengthy shapes into bounded windows. Accept only supported connected paths with bounded offsets, plausible length and ordered boarding checks. Ambiguous or disconnected windows remain raw.
5. Assemble display patches in raw-index order, recheck complete ordered boarding sequences, and remove windows that worsen them. Previously reviewed patches retain precedence unless the independent automatic match covers and agrees with them.
6. Cache results by source shape, profile, boarding sequences, algorithm version and graph version. The original feed is retained for Ride, Record, exports, desktop geography and the schematic compiler.

The initial [regional pack](dist/osm-graph/jakarta/manifest.json) contains a 21 December 2026 Geofabrik Java OSM snapshot clipped to roads near transit corridors and rail. It provides explicit node topology rather than geometrically guessing from rendered basemap tiles. It does not cover every road. The app can also use an imported regional OSM PBF or JSON graph. [Graph packaging](dist/osm-graph/README.md) explains how to add regions.

This is conservative geometric matching, not a turn-by-turn router or proof of real scheduled vehicle movements. Turn restrictions and conditional rules are not comprehensively resolved. The basemap and graph may have different snapshots; original GTFS or OSM can contain errors. Accepted length is an algorithm-level statistic, not the percentage of independently verified infrastructure.

## Schematic cartography (desktop)

The schematic uses the GTFS-derived passenger and corridor graph, not the road/rail-aligned mobile display. Layout may displace, straighten and group paths while preserving route identity, topology, ordered boarding visits and actual transfer relationships. Classic and Bundle v2 are separate renderers using the same source feed; Bundle v2 is experimental.

Visual goals for the alternative include coherent corridor bundles, consistent spacing, legible branch separation and distinction between real stops and crossings. See [CARTOGRAPHY](CARTOGRAPHY.md), [DECISIONS](DECISIONS.md) and [BENCHMARKS](BENCHMARKS.md) for details and historical evidence. Readability is a separate quality requirement from semantic retention.

## Reproducibility and data rights

Keep the source GTFS ZIP and its hash, road-graph snapshot, versioned matching code and test conditions when evaluating results. The app keeps imported feed data device-local. OSM-derived graph tiles are attributable to OpenStreetMap contributors and available under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Do not infer distinct roads, transfers, physical access or route validity from matching alone. See [VALIDATION](VALIDATION.md) and [credits](https://gazalied.github.io/arteri/credits.html).
