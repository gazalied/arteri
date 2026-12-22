# ARTERI — Product status

**As of 22 December 2026** · **Phone: Pre-Beta** · **Desktop: Alpha 0.0.16**

[Live app](https://gazalied.github.io/arteri/) · [Deployed application commit](https://github.com/gazalied/arteri/commit/f0cc16e8f878dc99e0991a6aa191cc7722c86106) · [Successful Pages workflow](https://github.com/gazalied/arteri/actions/runs/50987424591)

ARTERI's current priority is a usable, geographically faithful transit explorer. Documentation records deployed features separately from experiments.

## Working now

| Area | Status |
| --- | --- |
| GTFS import and route exploration | Local ZIP processing, multi-feed layers, routes, patterns, boarding locations and colours |
| Mobile experience | Map-first search, settings, full-width draggable sheets, route and stop focus |
| Geographic alignment | Automatic for eligible bus/rail source shapes when local or bundled OSM graph coverage exists; uncertain and unsupported sections remain raw |
| Fieldwork | Ride, Camera, Record and local exports retained |
| Desktop | Existing Alpha UI with geographic map and classic schematic |
| Schematic alternative | Available experimentally on desktop; not promoted to mobile or default |

## Evidence and remaining work

- All 694 eligible source shapes in the pinned TransJakarta feed were attempted; 654 received full or partial corrections (14 fully matched), about 71% of total length accepted. The 40 remaining shapes received no automatic correction. This is not an independent survey of actual vehicle paths.
- The built-in regional graph is not every street in Jabodetabek or a global OSM database; other regions require an appropriate graph import or an additional published region pack.
- The UI can briefly show the old Alpha shell before the phone interface initializes. This is an open startup-render issue, not a completed fix.
- The Bundle v2 schematic still needs consistent clearance and semantic/visual validation at busy junctions. Its historical comparison does not establish production readiness.
- Real-device performance, complete public navigation, GTFS Realtime and offline startup remain outside the present release.

## Next priorities (proposed, not released)

1. Render the mobile shell correctly on the first paint and verify cold-start behavior on a narrow viewport.
2. Improve conservative map matching, document uncorrected sections and expand representative road/rail validation without corrupting GTFS.
3. Improve GTFS quality handling, including station grouping and variants, using explicit evidence rather than arbitrary merging.
4. Continue schematic work independently of the mobile geographic experience.

See [KNOWN ISSUES](KNOWN_ISSUES.md), [METHODOLOGY](METHODOLOGY.md) and [VALIDATION](VALIDATION.md).
