# ARTERI Pre-Beta 1 · Targeted Engineering III

15 December 2026 · Experiment rejected for release

The fixed-order treatment reduced the CSW fixed-cohort count from **1,612 to 1,600** (0.74%). The all-routes Detailed map still counted **2,358** intersections. Eleven fewer pre-connector crossings were offset by eleven additional connector crossings. The west approach and terminal remain hard to trace. The treatment runs in the development benchmark only. Draft PR #3 contains the reproducible experiment and its source audit. Production Pages was verified at Alpha 0.0.16. [Draft PR #3](https://github.com/gazalied/arteri/pull/3)

[CSW control and treatment](csw-control-and-treatment.jpg) · [Portland control and treatment](portland-control-and-treatment.jpg) · [Five route traces](csw-five-traces.jpg) · [Raw CSW cases](csw-cases.json) · [L13E source trace](l13e-provenance.json)

## Findings at the five junctions

Segment indices start at zero. Directed pattern arcs are signed and start at one. All pixel values use the 1,200 × 840 Detailed CSW camera `(x 5581.963205749719, y 3214.5204385755087, k 53.333333333333336)`. The source shape samples use the same projection and camera before deformation.

| Case | Earliest observed layer and evidence | Result |
| --- | --- | --- |
| A · ASEAN north | 8E segment 69 (17 → 15) and 13B segment 42 (47132 → 12) have no intersection on their matched cartographic centerlines before or after deformation. Their ribbons intersect at 8.7°. 8E’s slot is −12 at 9.5 px pitch. Its nominal −114 px turn offset compresses to −25.05 px around a 35.78 px radius. Its start lead adds 50.29 px. Raw GTFS shapes also cross in the wider vicinity, which prevents a claim about physical crossing necessity from these samples. | The sampled ribbon intersection remains. |
| B · CSW 2 west | L13E and 8D share the straight segment 2294 (7307 → 25154). The nominal signed offsets are −23.75 and −33.25 px. At 15% of the oriented centerline the sampled offsets are −18.26 and −11.95 px, then −23.75 and −33.25 px at 50%, then −27.71 and −22.32 px at 85%. The order changes twice. The port offsets and boarding tapers cause both swaps before connector generation. The straight occupied width is roughly 94 px versus a 117.5 px projected preliminary reserve, so straight-bank width alone cannot explain this case. | Both the 25.4° and 32.5° inversions remain. End-port compatibility is the next layer to test with the compiled lane order fixed. |
| C · Pasar Santa east | At node 49571, the 1P movement 44 → 45 crosses the 4K ribbon on segment 45 at 14.6°. The source-backed movement exists. The two centerlines touch at their shared node before and after deformation, and the 14.6° event first appears in the connector-to-ribbon test. 1P’s departure on segment 44 occupies slot −7 with a 51.87 px lead. 4K starts at slot −2 with a 13.92 px lead. | The event remains. Necessity under a different internal port allocation is unresolved. |
| D · Western terminal | S21 6087 → 6081 and JAK.102 4388 → 6081 meet at 24783. The incoming centerlines connect to the same destination arm and there is a 39.7° crossing between the two drawn connectors. Destination slots are −1 and 0. This is the movement used by JAK.102-L02, distinct from the route-tracing task JAK.102-R04. The shared arm alone gives insufficient evidence to declare the crossing necessary. | The event remains. |
| E · Blok M bays | 1E segment 4371 (43174 → 25138) intersects P11 segment 52 (49598 → 28255) at 76.6° in final offset ink. The two pre-deformation centerlines already intersect near the north approach at 22.7°. The deformed centerlines have two intersections, including the 76.6° approach next to the bays. The added local crossing is visible before connectors. | The event remains. B06578P at Jalur 3, B06579P at Jalur 4 and the G00727–G00731 Jalur 2 identities remain separate. |

**JAK.102-R04, arc 6950.** Zero-based segment 6949 has a six-lane preliminary reserve equivalent to **75.90 px** at the audit scale, while its signed occupied straight interval is **−89.50 to +70.50 px**, about **160.00 px** including per-line widths and casing. The lane uses slot −9, or −85.5 px. Its start is displaced by about 88 px, including 20.89 px of lead. The actual turn radius is 62.05 px and its offset compresses to −43.43 px. Its end lead is 27.35 px. The ink uses the shared-radius turn here. The logged points exclude a join fallback on this bend. This case demonstrates a real allocation discrepancy. Case B demonstrates a separate port-order problem even where the straight reserve exceeds the straight ink width.

**Crossing classification.** West CSW has two verified visual order inversions on the same corridor. That establishes a renderer defect. Geographic intersections and necessary fixed-order movements remain separate hypotheses where source geometry or operational constraints are ambiguous. The audit classifies intersections by stage and angle, and assigns zero verified necessary crossings across the full crop pending stronger operational evidence. Treat the remaining crop counts as unclassified for avoidability. The treatment fixes neither of the two verified inversions.

## L13E source reconciliation

The audit inspected five source shapes and all five associated trips. It recorded point-to-shape distance and progress at nine probes along the 126.09 m pre-deformation corridor, plus exact matched links and the subsequent graph rewrites. All five shapes run through the immediate corridor vicinity with a nearest distance of approximately 0–14 m at the probes. Three shapes match through node 7301, the L13E-R11 shape matches through node 7307, and the L13E-L08 shape has recorded links near both.

| Trip | Source shape ID | Uses ±2295 in the compiled directed walk |
| --- | --- | --- |
| L13E-L07 | `vnvx` | No |
| L13E-R11 | `twyi` | No |
| L13E-L09 | `xy8v` | No |
| L13E-R03 | `L13E-R03_shp` | No |
| L13E-L08 | `51fm` | No |

- The corridor is assembled from links **7307–7301** and **7301–25154**. Neither exact link is in the original L13E matched-edge set. The individual route uses its own passenger family. Both links already carry L13E after the passenger graph folds route boarding anchors.
- Carriageway unification additionally maps L13E edges **7306–7307** and **7306–25154** onto the two corridor links. Both are still present after topology simplification. This explains the drawable membership without requiring a final directed trip to certify that exact link.
- The final walks follow alternative local arcs including ±2293, ±2286, ±2287 and ±2316. They do not touch either endpoint of segment 2294 in this release. Corridor membership has geographic and passenger-graph support, with a documented gap in certification by the final directed pattern walks. That evidence is insufficient to remove the route or reinterpret passenger access. Membership stays fixed during the experiment.

The source trace stores all relevant directed evidence and both graph alternatives. A future patch can test whether the valid directed alternative should control port choice where geographic membership diverges. [Machine-readable provenance](l13e-provenance.json)

## Controlled treatment

The benchmark compiles once, using Targeted II’s normal candidate path. It samples Detailed ribbons with their actual lane pitch, stroke width, casing and port approaches. A grid of pre-connector intersections chooses at most seven local supports. It then tries deterministic centerline-control displacements along eight directions at 1.3 and 2.6 lane pitches. Boarding nodes are fixed. The guards reject moves that reverse or sharply kink an approach, materially bend a previously straight supported trunk, or move affected ink beyond the region’s halo. Exterior geometric and port coordinates remain fixed outside each guard. A proposal is rejected when it increases the affected cohort’s crossing or inversion count, or increases its shallow contacts by more than one. It is ranked by crossing, inversion and shallow-contact counts, with envelope contacts and overlap depth used for clearance ties.

The optimizer works off-frame. It regenerates candidate ribbons with the existing lane placement and compares them against neighbor ink in a padded viewport. The baseline check asserts the scoped regeneration matches each original ribbon and full-graph regeneration matches the trial’s final ribbons. The treatment preserves slots, route IDs, stop and boarding coordinates, pattern walks, style, station symbols and the connector algorithm. This pass changes internal lead geometry through the moved control points. No production layout imports the experimental solver.

At CSW, 64 proposals across seven regions yielded three accepted moves affecting four corridors. The largest control displacement was 24.7 px, approximately 0.463 schematic units. 22 internal rendered ports moved. The development pass took 0.49 s. Five regions had no eligible active control. Of 10,350 verified through-arc directions initially at 25° or less, two changed, both from 4.89° to 10.18°. The number above 20° stayed at 634. Outside the crop but inside the halo, offset crossings stayed **194 → 194**. The connector cohort retained all 319 identities at matched scale.

## Fixed cohorts and regression localities

A fixed ribbon pair is an exact segment and route-group identity appearing in a control offset crossing inside the CSW crop. Its treatment intersections are checked across the whole padded camera, including outside the crop. The 1,437 pairs produce 1,612 → 1,600 sampled crossings. The independently audited viewport produces 1,617 → 1,606 offset crossings. The padded scene deliberately includes a different set of cropped polyline samples, so the two totals have separate definitions. In the same viewport, shallow envelope pairs fell **854 → 847**, stroke-envelope pairs **4,058 → 4,052**, while the legacy parallel-overlap proxy rose **2,144 → 2,154 px** and centerline bends stayed **33**. Five named conflicts remain.

Full TransJakarta retained 241 routes, 7,875 boarding IDs and 691 ordered patterns. Portland retained 15 routes, 718 boarding IDs and 105 patterns. Both controls and treatments used identical canonical graph records. The compiler comparison against the exact incoming commit produced byte-identical serialized geometry and semantic records in the normal runtime on both feeds.

| Region · sampled final intersections | Classic | Bundle v2 | 7ace5a7 | Targeted II | Targeted III trial |
| --- | ---: | ---: | ---: | ---: | ---: |
| CSW–ASEAN–Blok M | 2243 | 1839 | 2391 | 2358 | 2358 |
| Simpang Kuningan–Mampang | 1436 | 741 | 725 | 725 | 725 |
| Bundaran HI–Tosari | 248 | 228 | 311 | 307 | 307 |
| Casablanca–Karet | 828 | 251 | 312 | 310 | 310 |
| Bundaran Senayan | 97 | 52 | 210 | 210 | 210 |
| Central Portland | 364 | 120 | 275 | 220 | 185 |
| Full Jakarta | 2726 | 3923 | 1662 | 1662 | 1662 |
| Full Portland | 23 | 16 | 23 | 23 | 23 |

Historical reference columns are reused from the immutable Targeted II comparison and have its clipping and sampling caveats. The current D/E layout comparison uses identical cameras, styles and source cohorts. The newly defined fixed-pair and movement metrics apply to D/E only. The full additional locality suite is in the raw comparison JSON.

Portland’s independent locality run moved ten corridors and retained all 180 connector identities. Its fixed-cohort count fell 89 → 65, and padded outside offset crossings stayed 18. One through direction crossed the 20° reporting threshold. The Portland gain merits further evaluation on that network. It does not resolve the Jakarta acceptance failure. Kuningan, Tosari, Casablanca and Senayan crossing totals and the full-coverage checks are preserved under the Jakarta treatment. [TransJakarta comparison](transjakarta-comparison.json) · [Portland comparison](portland-comparison.json)

## Route tracing and visual review

I inspected the all-routes Detailed pair and the selected-pattern references. Both versions have the same compiled route walks. The west CSW weave, the north braid and the crossings around the terminal bays remain visually ambiguous. No owner or independent passenger completed the five tasks. The automated assertion checks eligible selected geometry and valid trips. Selection can still use independent connector handles when the scene has not cached that movement. The route paths and fixed compiled slots remain the same.

| Source trip | Reviewer task in the all-routes view |
| --- | --- |
| `1-R07` | Trace Blok M `P00017` → ASEAN `G00012` → north. |
| `6M-R07` | Follow the north approach through arcs 68 and 71 to Jalur 2 `G00728`. |
| `8D-R05` | Trace Jalur 3 `B06578P` to CSW 2 `G00087` through the west weave. |
| `P11-R09` | Trace Pasar Santa `G00584` to Jalur 4 `B06579P`. |
| `JAK.102-R04` | Trace the terminal access to Jalur 6 `B08540P` and check access code `10`, alighting only. |

The benchmark writes 1,200 × 840 unselected and highlighted SVGs for each control and treatment. The GitHub workflow archives them with the complete locality suite, staged geometry and conflict overlay. Start with the unselected map and record the point at which a service becomes ambiguous. Use the selected pattern to verify the expected path afterward.

## Tests and performance

- Existing Node suites, the targeted synthetic test, both real-feed semantics and the real Senayan fixture passed locally. Runtime checks compared byte-identical layouts against Targeted II for both pinned feeds. Desktop and touch-emulated Chromium passed the 241-route import, exact Pre Beta search alias, real station tap, access selection, dark and light station rendering, SVG station metadata, project round trip and fieldwork panel entry. Senayan’s 20.19 × 15.64 m extent remains a coordinate-derived estimate.
- Linux x86-64, Node 24.24.0 and Chromium 158.0.8127.0. The final benchmark measured TransJakarta GTFS read/parse at 0.59 s and compile at 5.63 s. The experiment added 0.49 s in the development benchmark. Portland read/parse was 0.36 s and compile 0.81 s. A separate exact control/runtime comparison measured 6.02/5.51 s for Jakarta and 0.70/0.61 s for Portland. These are single runs.
- On the staged desktop browser, the Worker reported 5.43 s and the import took 7.77 s until a map scene was ready. At the CSW camera on the 1,130 × 789 Canvas, first locality JS and Canvas command issuance took 256 ms. Twenty small pans measured **41.4 ms median / 67.4 ms p95**. The timer excludes GPU compositing. The corresponding 1,200 × 840 Node scene-only pan measured **27.6 / 45.7 ms** for the control and **26.6 / 40.3 ms** for the treatment. Both miss the proposed p95 scene budget. A physical phone frame-rate test remains pending.

## Decision and reproduction

Semantic checks passed. The upstream treatment failed the CSW materiality target and the all-route visual gate remains unsatisfied. Owner review is pending. The visual blocker is the pre-connector route geometry, especially incompatible internal shared ports at CSW 2 and large curve-offset transitions near ASEAN and terminal approaches. The evidence supports a next test of **pattern-backed internal port ordering**, holding the compiled lateral slots and external controls fixed. Keep that intervention separate from any narrower route-membership policy.

Production remains held. The committed candidate uses the reviewed Targeted II renderer and preserves the single default engine, station system and exact product name **ARTERI Pre-Beta 1**.

```sh
node tools/csw-provenance.mjs /path/to/transjakarta.zip review/l13e-provenance.json
node tests/envelope-refinement.mjs
ARTERI_ENVELOPES=1 node --expose-gc tools/benchmark-schematic.mjs /path/to/transjakarta.zip review transjakarta
ARTERI_ENVELOPES=1 node --expose-gc tools/benchmark-schematic.mjs /path/to/portland.zip review portland
node tools/render-comparison.cjs review
```

Use the pinned feed hashes in the [workflow](../../.github/workflows/schematic-benchmark.yml). The comparison script requires Playwright and Chromium. The previous snapshots and benchmark definitions are documented in [Targeted II](../targeted-ii/README.md).
