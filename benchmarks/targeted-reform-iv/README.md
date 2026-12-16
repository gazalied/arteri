# ARTERI Pre-Beta 1 · Targeted Reform IV

16 December 2026 · Integrated candidate · Awaiting visual acceptance

This branch runs the movement-based renderer by default when a feed is opened. The TransJakarta render has continuous trunks, wider separation between adjacent approaches, and a distinct Blok M terminal approach. The north–west and east–south movements at CSW still cross each other inside the junction. Inspect the expanded Detailed export before deciding on promotion. The [production URL](https://gazalied.github.io/arteri/) returned **Alpha 0.0.16** during verification.

## Architecture

- Feed ingestion, geographic coordinates, the canonical stop and platform model, and the ordered passenger walks come from the existing compiler. The new path branches out before the previous schematic deformation, late lane-slot allocation, shared ports, and per-frame connector optimization.
- The worker projects each directed movement onto drawing channels spaced 210 projected metres apart before deformation. Pattern certification supplies the visible service membership and junction movements. This operation is schematic abstraction. A shared channel or a crossing gives no new boarding, transfer or physical alignment evidence. Entirely sub-cell trips retain a separate source-derived alignment.
- Adjacent links with compatible movements and identical lane membership become a run. An intermediate boarding event becomes a marker on the run. Each run has one lateral order. The ordering penalizes leaving a trunk across the continuing bank and improves the ordering at both ends by counting alternating ports around junction boundaries.
- Each arm has individual lane ports. The reserved bundle width includes the resolved lane positions, a 0.114-unit stroke, and 0.023-unit casing at a 0.153-unit pitch. Junction envelopes depend on this width and the incident arms. Explicit spacing on grid intervals spreads the densest sections before line generation. Shared-radius fillets preserve lane spacing on regular bends.
- The worker outputs path IDs, resolved polylines, source arc and pattern references, bounds and route-specific stop attachments. Canvas, SVG export and hit testing consume the same paths. A spatial index culls the viewport. At network scale, an inspectable grouped channel represents its member routes. In area Compact mode, the same aggregation limits density. Detailed locality renders individual services. Selection uses the compiled path positions.
- Project files written by the reform carry a versioned scene. Older project files recompile from their saved feed. The geographic rounded station symbols and exact **Pre Beta** display alias are retained.

The implementation is independent. [Freiburg LOOM pipeline and ordering reference](https://ad-publications.cs.uni-freiburg.de/smw-brosi.pdf) · [Trainsworld diagram documentation](https://github.com/circularsquare/trainsworld/blob/main/trainworld/docs/ui-diagram.md) · [FDTJ Kebayoran Baru locality map](https://transportforjakarta.or.id/wp-content/uploads/2026/06/Jakarta-Selatan-Kec-Kebayoran-Baru-Lokalitas-26-06-1.pdf)

## Visual review

The first real-feed prototype retained the detailed source fragments. Its fixtures looked orderly, but the full-feed CSW result produced overlapping banks and distorted approaches. Coarser movement channels reduced that fragmentation. Demand-based spacing on grid intervals removed the broad repeated curves created by moving nearby junction centers independently.

The expanded CSW view is **1,621 × 1,038** against the reviewed **1,200 × 840** view. Both use **53⅓ screen pixels per layout unit** and the full 241-route import. The expanded view includes the eight source landmarks used by the tracing tasks. The old crop samples 36 routes and the expanded reform crop samples 33. Routes 6T, 8N and JAK.93 lie outside the reform crop used here. The layout stretch and changed crop make the sampled crossing totals unsuitable for a percentage-improvement claim. The 629 sampled intersections in the expanded reform crop are all at junction connectors. The fixed-size reform crop clips part of CSW and overstates any visual gain.

| Case | Visually observed result |
| --- | --- |
| ASEAN north · 8E and 13B | The major approaches use consistently spaced ribbons. Intersecting movements remain around the CSW junction. |
| CSW 2 west · L13E and 8D | A run keeps a single lateral order. The old unsupported L13E segment identity drops out of the drawing contract, while L13E remains visible through certified movement channels. Crossing and weaving still occur where western arms join. |
| Pasar Santa · 1P and 4K | The trunk and eastern bend are easier to follow. The busiest divergence still needs visual acceptance. |
| Western terminal · S21 and JAK.102 | Each incoming arm has its own ports. The highlighted JAK.102 terminal access is continuous. The prior S21 and JAK.102-L02 conflict is a separate movement and its crossing necessity remains unresolved. |
| Blok M · 1E and P11 | Main approaches and the local circulation occupy distinct space. Several numbered bays still sit close together in the schematic despite retaining individual source IDs and service lists. |

The five selected SVGs verify identical geometry for highlighted and all-routes strokes and retain the source call sequence. JAK.102-R04 ends at B08540P with access code **10**, alighting only. This is automated path verification. Human traceability of all five journeys remains open.

The locality renders include Kuningan–Mampang, Bundaran HI–Tosari, Casablanca–Karet and Bundaran Senayan. Kuningan retains a visually busy east–west junction. The overview groups routes by shared drawing channels. Portland's downtown render preserves its local service paths, with some labels still densely packed.

## Verified

| Input | Routes | Boarding IDs | Ordered patterns | GTFS parse | Worker-side compilation in Node benchmark |
| --- | ---: | ---: | ---: | ---: | ---: |
| TransJakarta | 241 | 7,875 | 691 | 0.68 s | 5.85 s |
| Greater Portland | 15 | 718 | 105 | 0.62 s | 1.23 s |

Both feeds passed checks for missing routes, missing platform references, foreign arcs, discontinuous walks and unordered calls. The runs used Node 24.24.0 on Linux. TransJakarta resolved 7,092 channels into 2,377 runs. The packed layout was 16.0 MB. The benchmark process peaked at 710 MiB, including the input, compiler intermediates and audit. Fifty-five Jakarta runs still used the cubic fallback when the circular construction could not fit.

Desktop Chromium loaded the full feed, switched modes, selected routes and stations, exported an SVG with station metadata, saved and restored a compiled project, migrated an older project, and opened the fieldwork tools. On the staged app, the Worker took 4.51 s and the map was ready after 6.69 s. Twenty small pans in the 1,130 × 789 CSW Canvas took 5.2 ms median and 8 ms p95 for JavaScript and Canvas command issuance. Initial work at that camera took 13.1 ms. Those timings use the new CSW camera, exclude GPU compositing and describe one local run.

The 390 × 844 touch viewport exercised pinch zoom, route selection, duplicate-source import, and the real Bundaran Senayan station tap. Automated tests covered the eight geometry fixtures and a sub-cell shuttle. The geographic station still uses source parent H00023P and the four boarding IDs G00693–G00696. Its 20.19 × 15.64 m spread comes from the feed coordinates. The numbered street stops remain independent.

## Reproduce

- Build and serve the integrated candidate using `node tools/build.mjs` followed by `python3 -m http.server 8133 --directory dist`. Open `http://127.0.0.1:8133/`. The demo works immediately. Open a GTFS ZIP to inspect an imported network.
- Run `node tests/movement-layout.mjs review/fixtures` to generate the fixture SVGs.
- Run `ARTERI_REFORM=channels node --expose-gc tools/benchmark-schematic.mjs /path/to/transjakarta.zip review/output transjakarta` and repeat with the Portland ZIP and key `portland`. The [benchmark workflow](../../.github/workflows/schematic-benchmark.yml) checks feed hashes and archives real renders, fixture SVGs and browser evidence.
- Compare with the [reviewed report and render](../targeted-iii/README.md). The archived reviewed all-routes geometry runs the Targeted II default. The Targeted III displacement treatment was rejected.

## Release decision

Awaiting owner visual acceptance. The integrated candidate passes the recorded source and interaction tests. The unselected CSW junction still has crossing movements, compact schematic platform symbols need review, and physical phone performance is unmeasured. The channel abstraction can collapse short portions of otherwise valid movements, so geographic inspection remains the source for their physical alignment. No production deployment was triggered.
