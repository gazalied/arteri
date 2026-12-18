# ARTERI Pre-Beta 1 · Targeted Engineering Assignment II

15 December 2026 · Development candidate · Production release held

The targeted pass improved station presentation and supplied evidence for where CSW’s junction conflicts begin. The fixed-port connector adjustment removed 33 sampled connector crossings at CSW, but the all-routes map still makes several services hard to trace. The last public build checked at the canonical Pages URL was Alpha 0.0.16. Review this candidate in [draft PR #3](https://github.com/gazalied/arteri/pull/3).

Compare this result with the [first Urban Dev benchmark report](https://github.com/gazalied/arteri/blob/7ace5a72a8168ce55bc62a2c054ce5f01115f163/BENCHMARKS.md), the [first candidate evidence](https://github.com/gazalied/arteri/tree/7ace5a72a8168ce55bc62a2c054ce5f01115f163/benchmarks/pre-beta-1), the [original development result](https://chatgpt.com/c/6b16a89b-39b8-83ec-bda5-2c61744ba22c?messageId=bb5954d6-00d7-5b6c-83a7-3906c2a5d902) and the [Urban Lab handoff](https://chatgpt.com/library?file_id=libfile_3533e48da5588191949f1cf71a8871a8&account_id=personal).

## What changed

- The same schematic engine builds draw-ready paths for Canvas and SVG. The new local connector pass works with actual route-specific endpoints and approach tangents. It checks fixed corridor ink and nearby movements together, using the rendered stroke and casing widths. Its bounded candidate family changes only the two cubic handle lengths. It prefers the through path when both tangents already align with its chord. Changes require a lower local interference cost.
- The fixed-port control asserts the same visible corridor point arrays and the same movement endpoint and signed-arc records. The independent and coordinated cases use equivalent casing and routes. The production pass caches the selected handle factors per layout, mode and relative pitch band. Cached choices apply when a route is highlighted. Selection before a locality is visited can still use the independent shape for an uncomputed movement.
- A station service index derives direct membership from ordered GTFS calls. Pickup and drop-off flags distinguish routine, phone or driver coordination, and prohibited access. A route with neither passenger action contributes no station indicator. Same-colored routes remain separate identities. Route chips expose access restrictions and the inspector lists constituent boarding locations.
- MapLibre’s overlay replaces dashed station envelopes with a light rounded body, dark casing and service dots. The body is attached to the projected boarding-coordinate evidence. Its screen-space dimensions accommodate dots and exact overflow. The projector and hit test share the same geometry. Independent numbered Senayan stops retain their IDs. At dispersed stations and at detailed platform inspection, individual stop marks remain available. The source station model and its extent evidence remain in the feed-derived resolver.
- The schematic uses the same symbol, route membership and hit geometry. It puts the service-list body alongside an eligible group in available space and retains route-specific boarding marks in Detailed. The allocator skips a station body when there is insufficient clearance. SVG includes source station ID, visible-service IDs, platform IDs, dot route IDs and accessible text. Opening Settings now keeps the selection so exporting the current view preserves its station and service emphasis.
- The release name is ARTERI Pre-Beta 1 in the candidate. The display alias **Pre Beta** remains searchable under both names. Canonical names and GTFS identities remain unchanged.

## Comparisons and evidence

[CSW four-version comparison](csw-four-versions.jpg) · [Senayan in desktop and touch Chromium](senayan-browser.jpg) · [CSW graph and trip identities for the sampled conflicts](csw-identities.json)

The same TransJakarta and Greater Portland feeds were compiled four ways. Alpha Classic and Alpha Bundle v2 come from `a2d7ace199236a650c478bba7563eff122942270`. The exact incoming candidate is `7ace5a72a8168ce55bc62a2c054ce5f01115f163`. The last column is this branch. Local comparisons use a 1,200 × 840 viewport at the same effective scale and geographic anchor. The underlying route selection is the full feed, so displacement can change the visible crop between different layouts. The fixed-port experiment shares the exact corridor crop and pixels. Screenshots of fitted networks use Compact.

| Region | Alpha Classic | Alpha Bundle v2 | 7ace5a7 | Targeted II |
| --- | ---: | ---: | ---: | ---: |
| CSW–ASEAN–Blok M | 2,243 | 1,839 | 2,391 | 2,358 |
| Simpang Kuningan–Mampang | 1,436 | 741 | 725 | 725 |
| Bundaran HI–Tosari | 248 | 228 | 311 | 307 |
| Sudirman–Thamrin–Monas | 3,254 | 1,862 | 2,552 | 2,457 |
| Casablanca–Karet | 828 | 251 | 312 | 310 |
| Menteng–Gondangdia | 616 | 302 | 467 | 448 |
| Senen | 1,971 | 770 | 832 | 817 |
| Bundaran Senayan | 97 | 52 | 210 | 210 |
| Pengendapan Moch. Kahfi II | 2 | 5 | 2 | 0 |
| Full TransJakarta | 2,726 | 3,923 | 1,662 | 1,662 |
| Central Portland | 364 | 120 | 275 | 220 |
| Full Portland | 23 | 16 | 23 | 23 |

Values are sampled crossings between drawn services. The audit coalesces samples by ribbon pair and crossing position at 2 px resolution. Angles, shallow envelope contacts and connector participation are separate fields. Shared-service paths and exact common endpoints are excluded. Alpha path sampling precedes its paint-time rounding. The counts include legitimate crossings and must not be interpreted as a count of classification errors or avoidable crossings. The historical parallel overlap and bend proxies remain in the JSON. The station collision proxy uses screen-space bounding boxes.

At CSW the old 2,144 px parallel-overlap proxy and 1,617 pre-connector crossings persist. On the exact fixed-port comparison, connector crossings went from 774 to 741 and shallow-contact pairs from 872 to 854. Kuningan’s aggregate counts stayed 725, with shallow-contact pairs dropping from 216 to 205. Central Portland connectors went 186 to 131. The old Alpha Bundle v2 result remains lower on the raw total at CSW and several other localities. The updated layout preserves the full source route cohort.

### First observed conflict stages at CSW

The route codes in this feed match the route IDs in these examples. Zero-based corridor segments and signed one-based walk arcs refer to the pinned input and candidate. The audit records original positions, pattern keys and exact source trip IDs. A first visible conflict stage does not by itself establish whether the crossing is operationally necessary.

| Area | Observed evidence | Consequence |
| --- | --- | --- |
| North approach near ASEAN | 8E on segment 69 (nodes 17 and 15) meets 13B on 42 (47132 and 12) at 8.7°. The crossing already exists in offset ribbons. Actual examples include 8E-R01 and 13B-R02. | The connector change cannot remove it. Different modeled corridors need better envelope clearance and a source-level check of their relative approach. |
| West near CSW 2 | The drawn L13E and 8D offset ribbons cross on the same segment 2294 (7307 and 25154). The 8D walk uses that corridor. The audited L13E walk set does not certify this arc even though the corridor’s route membership draws it. | The earlier route-to-corridor mismatch needs reconciliation with source shapes and certified alternate walks. A connector change cannot validate it. |
| Divergence toward Pasar Santa | The turn for 1P from arcs 44 to 45 at node 49571 meets the 4K ribbon on segment 45 at 14.6°. 1P-R03 and 4K-R06 are source examples. | The connector bend is adjustable. The fixed-port result still contains this crossing and does not decide if a different assignment of ports could avoid it. |
| Western terminal approach | S21 uses 6087 → 6081 and JAK.102 uses 4388 → 6081 at node 24783. Their actual connectors still cross. The source task JAK.102-R04 ends at Jalur 6 with alighting-only access. | The same destination arm is a constraint on the merge. This audit does not establish whether a coordinated upstream lane reassignment can remove the remaining crossing. |
| Blok M Jalur 2, 3 and 4 | The 1E offset on segment 4371 (43174 and 25138) crosses the P11 offset on segment 52 (49598 and 28255) near the boarding marks. 1E serves B06578P and P11 serves B06579P. G00727–G00731 are distinct mapped Jalur 2 records. | The apparent intersection precedes connector insertion. A large group symbol would risk disguising separate platforms. The inspector and exact calls remain available while the local offsets need work. |

Two bounded upstream trials were evaluated. Disabling radius compression moved CSW from 2,358 to 2,374 crossings and from 2,144 to 2,374 px of historical parallel-overlap proxy. Recentering sparse lane banks moved CSW to 2,334 crossings and 1,994 px of that proxy, but made Menteng and Kuningan worse and increased offset-only crossings at CSW from 1,617 to 1,626. Neither trial is included in this candidate.

### Route tracing tasks

Both modes can be reproduced at the same CSW camera. Start with the all-services Detailed map and repeat using the source pattern highlight. The selected renders are generated from actual source trip IDs in the benchmark. The tasks are not an owner or rider usability study.

| Source trip | Task |
| --- | --- |
| 1-R07 | Follow route 1 from Blok M P00017 through ASEAN G00012 toward the north. |
| 6M-R07 | Follow the north approach through arcs 68 and 71 to Blok M Jalur 2 G00728. |
| 8D-R05 | Follow the departure from Blok M Jalur 3 B06578P through the western approach to CSW 2 G00087. |
| P11-R09 | Follow P11 from Pasar Santa G00584 to Blok M Jalur 4 B06579P. |
| JAK.102-R04 | Follow the terminal access to Blok M Jalur 6 B08540P and inspect its alighting-only call. |

All five yield valid highlighted geometry. Visual review of the unselected view still found ambiguity in the western crossing weave and the approach around the boarding bays. Treat route selection as a diagnostic aid during review.

### Senayan and validation

- GTFS parent `H00023P` contains `G00693` (A-B-C), `G00694` (D-E-F), `G00695` (G-H-J) and `G00696` (K-L-M). The source spread is 20.19 × 15.64 m in the resolver. This derived metric guides the alignment of the symbol. `B00221P`, `B00222P` and `B06928P` are independent numbered stops. Chromium check selected the parent and a constituent platform, switched maps, checked station and route IDs in SVG, and tapped the map symbol on a 390 × 844 touch viewport.
- The light and dark geographic views were exercised with the street basemap deliberately unavailable. MapLibre continued to render transit data. The desktop run checked import, search, model synchronization, mode changes, project save and restore, migration from an older project and fieldwork sheet entry. Touch emulation exercised a pinch, route selection, two-feed import using overlapping raw identifiers, and the real-feed station tap. GPS and camera hardware were outside the local verification.
- All seven existing Node regression scripts and the new connector and station fixtures passed locally. The real feed validator preserved 241 routes, 7,875 boarding IDs and 691 patterns in TransJakarta and 15 routes, 718 boarding IDs and 105 patterns in Portland. Missing routes and boarding nodes, foreign arcs, broken paths and unordered visits were all zero in both comparisons.
- Data sources are the Mobility Database archives for [TransJakarta mdb-1909](https://mobilitydatabase.org/feeds/gtfs/mdb-1909) and [Greater Portland mdb-2642](https://mobilitydatabase.org/feeds/gtfs/mdb-2642). Hashes and full metrics are in [TransJakarta results](transjakarta-comparison.json) and [Portland results](portland-comparison.json). The original data ZIPs remain outside the repository.
- The cartographic references were the [FDTJ Kebayoran Baru locality map](https://transportforjakarta.or.id/wp-content/uploads/2026/06/Jakarta-Selatan-Kec-Kebayoran-Baru-Lokalitas-26-06-1.pdf), the [Trainsworld diagram notes](https://github.com/circularsquare/trainsworld/blob/main/trainworld/docs/ui-diagram.md) and the [Freiburg LOOM paper](https://ad-publications.cs.uni-freiburg.de/smw-brosi.pdf). This pass uses independent code under the repository’s existing license.

### Performance and release gate

Under Node 24.24.0 on the same Linux executor, compiler elapsed times in comparison order were **8.71 / 3.66 / 4.64 / 4.95 s** for TransJakarta and **1.87 / 0.49 / 0.72 / 0.75 s** for Portland. The candidate compiler output stayed 7,505,822 bytes and 625,511 bytes, respectively, the same lengths as the incoming compiler. Maximum RSS for the complete comparison was 812 MiB for TransJakarta and 340 MiB for Portland. This includes the baseline and audit workload. Desktop Chromium compiled TransJakarta in about 5.20 s in the local browser test.

CSW took approximately 95 ms for a first non-instrumented scene build in the benchmark and 36 ms for the 14 × 7 px pan sample. The incoming scene build measured about 19 ms in the same comparison. Sudirman–Thamrin presented a higher local cost. These are scene-building measurements, omitting Canvas paint, and are insufficient to validate smooth physical Android interaction.

| Gate | Result |
| --- | --- |
| A · Semantic integrity | Passed for the recorded suites, model invariants and input feeds. West CSW has a separately documented ambiguity between corridor membership and directed movement evidence. |
| B · Station geometry and presentation | Senayan benchmark and the exercised clicks, overflow and theme cases passed. Dispersed platform treatments and unselected dense station placement still need broader visual review. |
| C · Cartographic geometry | Open. Actual connector conflicts decreased in some areas. Upstream overlaps and unresolved curves remain, and the all-services CSW target was not met. |
| D · Readability and SVG | SVG includes the same selected geometry and membership. The general visual gate remains open because of CSW. |
| E · Regression and performance | Regression suites passed locally. Frame cost and physical-device performance remain open. |
| F · Production and owner review | Held. An all-routes owner review has not passed and no release was published. |

### Reproduce

From the candidate root, use the two pinned ZIPs in a local review directory. Keep them private if their applicable terms require it.

```sh
git worktree add --detach ../arteri-alpha a2d7ace199236a650c478bba7563eff122942270
git worktree add --detach ../arteri-incoming 7ace5a72a8168ce55bc62a2c054ce5f01115f163
export ARTERI_BASELINE=../arteri-alpha ARTERI_PRE_TARGET=../arteri-incoming
node --expose-gc tools/benchmark-schematic.mjs review/transjakarta.zip review/output transjakarta
node --expose-gc tools/benchmark-schematic.mjs review/portland.zip review/output portland
npm install --no-save --no-package-lock playwright@1.56.1
npx playwright install chromium
node tools/render-comparison.cjs review/output
node tests/junction-stations.mjs
node tests/stations.mjs review/transjakarta.zip
node tools/build.mjs
```

The benchmark produces paired locality SVGs and the CSW stage JSON, conflict overlay, independent-connector control and five pattern-highlighted route maps. For the app check, serve the generated `dist` as `/arteri/` on localhost and run `node tests/browser-schematic.cjs review/output review/transjakarta.zip`. The [benchmark workflow](../../.github/workflows/schematic-benchmark.yml) archives the larger render set outside the public site.
