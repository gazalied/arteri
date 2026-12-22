# ARTERI — Validation and test evidence

## 22 December 2026 — Phone map type and startup

- Chromium 390 × 800 touch viewport, dark theme: delayed the main module deliberately, then checked that the phone search, Home and loading status were visible and the desktop toolbar and schematic canvas were not.
- Opened the map-type sheet, verified the active tile, switched geographic → schematic → geographic with the bundled demonstration feed, and dismissed the sheet with Escape.
- Imported the pinned 241-route TransJakarta feed (SHA-256 below), generated the schematic in the existing worker, opened the schematic detail sheet, toggled its grid and returned to geography. No uncaught page errors were observed. This confirms mode switching and import, not schematic cartographic accuracy.
- In a 1200 × 850 desktop viewport, verified the Alpha toolbar and default schematic remained visible and the mobile map-type button was hidden.
- Existing Node regression suites (GTFS, atlas, bundle, local style, viewport, field, auto alignment, mobile focus, OSM alignment) all passed. External street tiles were unavailable in the browser test environment; physical mobile startup/loading time has not been measured.

## 22 December 2026 — Mobile geographic alignment

Application commit: [f0cc16e](https://github.com/gazalied/arteri/commit/f0cc16e8f878dc99e0991a6aa191cc7722c86106). The [GitHub Pages workflow](https://github.com/gazalied/arteri/actions/runs/50987424591) completed successfully; selected live code modules, graph manifest and a graph tile were compared byte-for-byte with the release files.

### Inputs

| Source | Snapshot / provenance |
| --- | --- |
| TransJakarta GTFS | [MobilityData archive](https://mobilitydatabase.org/feeds/gtfs/mdb-1909), 21 November 2026; SHA-256 `6f0c4f9161f3e930efe72d0cefc205dcbcb5fd74d9b8f013a3343d23131fc297` |
| Regional OSM | [Geofabrik Java](https://download.geofabrik.de/asia/indonesia/java.html), 21 December 2026; [manifest](dist/osm-graph/jakarta/manifest.json), transit-corridor roads plus rail |
| Rail interoperability | [ModaHub by PetakPeta community MRT Jakarta GTFS](https://modahub.petakpeta.com/gtfs/mrt-jakarta.zip); route type 1, both directions of M1; railway geometry derived from OSM, not official operator GTFS |

### Audit results

| Measure | TransJakarta |
| --- | ---: |
| Routes in source | 241 |
| Served boarding IDs | 7,875 |
| Ordered trip patterns | 691 |
| Eligible source shape jobs attempted | 694 |
| Shapes with at least one accepted match | 654 |
| Fully matched shapes | 14 |
| Partially matched shapes | 640 |
| No accepted match | 40 |
| Approximate accepted share of aggregate shape length | 71% |

The length share is rounded, assembled from four route-group audit summaries. Counts describe algorithm output, not independently measured vehicle paths. Shape jobs are not trip patterns; multiple shapes can support the same pattern. A conservative rejection preserves raw geometry, so the audit does not mean every line is aligned. Reviewed local corrections can additionally protect known segments.

Both M1 shapes in the community MRT feed were accepted at full length. This checks interoperability, route-type classification and matching against rail topology; because its source track geometry is OSM-derived, it does **not** independently verify rail alignment accuracy.

A local browser test in a 390 × 750 emulated touch viewport imported the real TransJakarta feed, observed the automatic worker's patch output and MapLibre source update, opened the matching status in Settings, and measured the full-width sheet. This was a browser smoke test, not a full run on physical Android hardware. Local algorithm audits covered the complete source feed; physical-device speed and accuracy at every road segment remain unmeasured.

### Regression checks

The release suite includes GTFS parsing, exact stop and route focus, fallback, schematic topology, bundle placement, viewport, field-data and GPS-path tests. Matching fixtures cover bus versus rail, non-vehicle footways, direction/access, ambiguous parallel ways, disconnected crossings, dwell jitter, disjoint patches, stale shape fingerprints, source-model immutability, local PBF and tile decoding.

Reproduce using the original feeds, if authorized to access them, and the bundled regional graph:

```sh
node tests/arteri.mjs
node tests/atlas.mjs
node tests/bundle-layout.mjs
node tests/local-style.mjs
node tests/viewport.mjs
node tests/field.mjs
node tests/osm-alignment.mjs
node tests/auto-alignment.mjs
node tools/audit-auto-align.mjs /path/to/transjakarta.zip dist/osm-graph/jakarta
```

The audit CLI can accept a comma-separated route filter as the third parameter. Do not publish private input ZIPs or raw source-coordinate outputs without appropriate rights. For manually reviewed offline alignment, use:

```sh
node tools/align-gtfs.mjs feed.zip osm.json proposed.json --route CODE --shape SHAPE_ID --comparison compare.geojson
```

The comparison file contains original GTFS geometry. See [METHODOLOGY](METHODOLOGY.md) and [KNOWN ISSUES](KNOWN_ISSUES.md).

## Earlier desktop and schematic evidence

[Historical schematic benchmark](BENCHMARKS.md) retains input fingerprints, route counts, render comparisons, timings and known visual failures. It is a separate desktop evaluation and does not prove the phone geographic matching quality or a production-ready schematic.
