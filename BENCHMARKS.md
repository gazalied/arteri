# Pre-Beta 1 candidate benchmarks

The release is held at the visual acceptance gate. The active [GitHub Pages build](https://gazalied.github.io/arteri/) is Alpha 0.0.16. The reference worktree was pinned to [a2d7ace](https://github.com/gazalied/arteri/tree/a2d7ace199236a650c478bba7563eff122942270). It supplied both the deployed Classic default and the Alpha Bundle v2 comparison. [Earlier Alpha benchmark](legacy/ALPHA-BENCHMARKS.md)

## Runs and evidence

| Dataset | Routes | Boarding IDs | Ordered patterns | ZIP SHA-256 |
| --- | ---: | ---: | ---: | --- |
| [TransJakarta, 21 November archive](https://mobilitydatabase.org/feeds/gtfs/mdb-1909) | 241 | 7,875 | 691 | `6f0c4f9161f3e930efe72d0cefc205dcbcb5fd74d9b8f013a3343d23131fc297` |
| [Greater Portland Transit District, 25 November archive](https://mobilitydatabase.org/feeds/gtfs/mdb-2642) | 15 | 718 | 105 | `2718d4ac361f1bd6dda60ee484eb959848e9f5f535ebba65df72632988238f3b` |

Both studies use the entire same input route set across renderers. Locality SVGs use a 1,200 × 840 viewport and a fixed geographic anchor and scale. The central point is translated using offsets at the nearest boarding nodes. The fitted full-network comparison images use Compact. Measurements use Detailed. The drawn geometries can reach differently into the same viewport.

The **parallel overlap proxy** sums approximate overlap of pairs of road legs on distinct corridors with parallel tangents and insufficient spacing for their strokes. It excludes attached legs and the junction connectors. It can count one portion more than once and cannot detect all visually confusing intersections. **Bends** counts centerline turns where the sine magnitude exceeds 0.19. The **junction interleaving count** measures alternating pattern-backed port chords, a mathematical proxy for turn-order conflict. The candidate's run-order optimization reduced it from 9,360 to 6,479 across TransJakarta.

| View and actual renders | Bends, Classic → Candidate | Parallel overlap proxy in px, Classic → Alpha Bundle v2 → Candidate |
| --- | ---: | ---: |
| [CSW–ASEAN–Blok M](benchmarks/pre-beta-1/transjakarta-csw-asean-blok-m-comparison.jpg) | 67 → 33 | 2,907 → 1,894 → 2,144 |
| [Simpang Kuningan–Mampang](benchmarks/pre-beta-1/transjakarta-simpang-kuningan-mampang-comparison.jpg) | 18 → 3 | 1,308 → 639 → 148 |
| [Bundaran HI–Tosari](benchmarks/pre-beta-1/transjakarta-bundaran-hi-tosari-comparison.jpg) | 18 → 19 | 0 → 160 → 25 |
| [Sudirman–Thamrin–Monas](benchmarks/pre-beta-1/transjakarta-sudirman-thamrin-monas-comparison.jpg) | 132 → 63 | 1,940 → 373 → 664 |
| [Menteng–Gondangdia](benchmarks/pre-beta-1/transjakarta-menteng-gondangdia-comparison.jpg) | 47 → 18 | 400 → 35 → 255 |
| [Senen](benchmarks/pre-beta-1/transjakarta-senen-comparison.jpg) | 82 → 18 | 2,323 → 274 → 419 |
| [Casablanca–Karet](benchmarks/pre-beta-1/transjakarta-casablanca-karet-comparison.jpg) | 38 → 19 | 98 → 110 → 17 |
| [Bundaran Senayan schematic](benchmarks/pre-beta-1/transjakarta-bundaran-senayan-comparison.jpg) | 1 → 0 | 0 → 0 → 247 |
| [Pengendapan Moch. Kahfi II](benchmarks/pre-beta-1/transjakarta-pengendapan-kahfi-ii-comparison.jpg) | 7 → 3 | 0 → 240 → 180 |
| [Full TransJakarta](benchmarks/pre-beta-1/transjakarta-full-network-comparison.jpg) | 2,933 → 1,488 | 26 → 20 → 34 |
| [Central Portland](benchmarks/pre-beta-1/portland-portland-central-comparison.jpg) | 101 → 37 | 167 → 0 → 0 |
| [Full Portland](benchmarks/pre-beta-1/portland-full-network-comparison.jpg) | 319 → 136 | 0 → 0 → 0 |

## Review

Kuningan's north–south approach has more room and Casablanca has more consistent parallel spacing. CSW has stronger individual service strokes and room around the terminal, but conflicting paths through the north approach are still difficult to follow. Tosari's central trunk is more direct in Classic. Some of the geometrically cleaner Alpha Bundle v2 localities remain cleaner than the candidate. Both metropolitan views retain every route, and the full candidate overview still has a dense inner area. Portland shows the improvements generalize to an independent dataset.

The [geographic Senayan comparison](benchmarks/pre-beta-1/bundaran-senayan-geographic.jpg) used a 1,440 × 900 interactive viewport at zoom 17.5. The numbered stops `B00221P`, `B00222P`, and `B06928P` stay outside the station. Parent `H00023P` has four distinct boarding points and platform codes `G00693` through `G00696`. Their coordinate extent is approximately 20.2 × 15.6 metres. It is an estimate from mapped points. The outline is transparent and the four boarding points remain selectable. Street basemap tiles were unavailable during these captures. The original transit geometry and the station are rendered by MapLibre.

## Semantics and performance

All three layouts retained the stated route, stop and pattern counts for both feeds. The checker followed directed arcs and confirmed every mapped boarding visit in order. It found zero foreign arcs, discontinuous patterns, missing boarding nodes, or missing routes. Source coordinates and stop names are retained. The test suite also checks distinguishable opposite boarding, incomplete shapes, duplicate points, separate route crossings, lanes with gaps in boarding eligibility, route visibility, station hierarchy and transfer preservation.

| Dataset | Import | Classic compile | Alpha Bundle v2 compile | Candidate compile | Candidate scene JSON |
| --- | ---: | ---: | ---: | ---: | ---: |
| TransJakarta | 0.79 s | 9.81 s | 4.22 s | 4.98 s | 7.51 MB |
| Portland | 0.61 s | 2.49 s | 0.59 s | 0.85 s | 0.63 MB |

Single observed run, Node 24.24.0 in a Linux workspace. TransJakarta candidate stages were 1.09 s for corridor matching, 1.58 s for the passenger graph, 0.93 s for pattern graph, 0.52 s for the layout solve, and 0.86 s for ordering and serialization-ready scene data. Peak Node RSS reached 842 MiB during the combined comparison. The per-view rendering timings include scene metrics and SVG generation. [TransJakarta raw results](benchmarks/pre-beta-1/transjakarta-metrics.json) · [Portland raw results](benchmarks/pre-beta-1/portland-metrics.json)

Chromium checked the staged application under `/arteri/` with the 241-route feed and the demo. It exercised station and route search, Geographic/Schematic synchronization, Compact/Detailed, project export and reopen, legacy project recompilation, SVG download, and the Ride, Camera and Record panels. At 390 × 844, it exercised touch selection, pinch and a duplicate-ID import. Physical GPS and device camera operation were outside the emulation check. [Desktop app](benchmarks/pre-beta-1/desktop-overview.jpg) · [Touch view](benchmarks/pre-beta-1/mobile-schematic.jpg) · [Schematic station selection](benchmarks/pre-beta-1/senayan-schematic.jpg)

## Reproduce

```sh
git worktree add --detach ../arteri-alpha a2d7ace199236a650c478bba7563eff122942270
ARTERI_BASELINE=../arteri-alpha node --expose-gc tools/benchmark-schematic.mjs /path/to/transjakarta.zip review transjakarta
ARTERI_BASELINE=../arteri-alpha node --expose-gc tools/benchmark-schematic.mjs /path/to/portland.zip review portland
node tools/build.mjs
```

The repository benchmark workflow downloads the snapshots, exercises the tests, renders the comparisons, and runs the browser checks.

## Acceptance gates

| Gate | Evidence and result |
| --- | --- |
| A. Source and semantic integrity | Passed for the two benchmark feeds and targeted fixtures. |
| B. Station geometry | Passed for source-supported station and platform cases, including Bundaran Senayan. Physical footprints remain unavailable. |
| C. Cartographic engine | Open. Directional branches at Kuningan are clearer, and CSW remains crowded in Detailed. |
| D. Multiscale and visual quality | Open. Overview, scale change and locality rendering work. Dense locality readability needs improvement. |
| E. Architecture | Candidate provides one in-app engine, one style contract and distinct editable and generated paths. The historical implementation is available in Git and development tools. |
| F. Regression and usability | Automated and emulated-browser checks passed. Physical camera and GPS operation and an available street basemap were unverified. |
| G. Production release | Held. GitHub Pages still serves Alpha 0.0.16. |

## Targeted Engineering Assignment II

The next development pass records the fixed-port connector experiment, final-ink measurements, CSW route-tracing tasks and geographic/schematic station checks. [Read the targeted benchmark report](benchmarks/targeted-ii/README.md).

## Targeted Engineering III

[Fixed-order final-envelope experiment, provenance audit and release decision](benchmarks/targeted-iii/README.md).
