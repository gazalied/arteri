# Targeted Reform V review

Reform V is integrated into the candidate. The acceptance question is whether a passenger can trace the map through real Jakarta junctions at ordinary viewing scales. See the [preview](https://gazalied.github.io/arteri-reform-v-preview/application/), [visual comparisons](https://gazalied.github.io/arteri-reform-v-preview/gallery/) and [Reform IV control](https://gazalied.github.io/arteri-reform-iv-preview/gallery/).

## Layout and rendering

The GTFS model and directed pattern arcs remain the passenger-information source. The worker builds the existing channel graph, contracts runs where the same series of services continues, resolves bundles and junction regions, then searches each run for a more direct schematic spine. The search uses a short directed acyclic graph over ordered samples. State retains the incoming bearing. The score combines bends, mean squared deviation divided by the corridor tolerance squared, length in layout units and a preferred-angle penalty. A monotone projection and a maximum source-deviation tube exclude shortcuts that traverse samples out of order. Direct proposals may use a flexible bearing when angular proposals produce a worse path. Long solitary runs have a larger bounded tube. Short and dense approaches retain a smaller tolerance.

Small lane banks are evaluated across both adjacent junctions. Direction-aware lane offsets and only pattern-certified joins form the resulting scene. Connected boarding dots require adjacent serving ribbons with a clear transverse span. Labels and route identifiers evaluate nearby ink and placed labels. These checks increase clearance at the cost of suppressing some labels in dense areas. Canvas and SVG use the same scene. Geographic mode uses the separate source-space composition pass. It accepts longitudinal sampling, aligned headings and sustained lateral agreement before applying tapered display offsets. Source stops remain in place. Sharp turns, including the green 6V turn near the Bundaran Senayan parent H00023P, can remain visible because they appear in the source shape. G00693–G00696 retain the supported station association. B00221P, B00222P and B06928P remain distinct.

The bundled JSON documents in `src/assets/styles/` are the editable style examples. `design-style.mjs` validates schema v1 and separates config fields used by compilation from paint changes. The engine retains the Reform IV channel substrate and bounded regional spacing. Dense clusters are still routed with local port and curve construction. Global lane ordering, global spacing guarantees, verified physical footprints and comparable all-region visual improvement remain unresolved. Owner visual acceptance is pending.

The first bundled desktop check exposed a long main-thread geographic composition step. A separate worker now computes offsets while the map opens using original shapes. If the worker fails, the original shapes stay visible. A late result from an obsolete feed or style cannot replace the current geometry.

## Reproduce

The control is Reform IV commit `02433fa7a992a20b6dd96390a70bae7cab43ed6c`. Use Node 22 or later. Inputs are the original pinned feed ZIPs. The repository and preview do not distribute these ZIPs.

| Snapshot | SHA-256 | Routes / boarding IDs / ordered patterns |
| --- | --- | --- |
| TransJakarta | `6f0c4f9161f3e930efe72d0cefc205dcbcb5fd74d9b8f013a3343d23131fc297` | 241 / 7,875 / 691 |
| Greater Portland Transit District | `2718d4ac361f1bd6dda60ee484eb959848e9f5f535ebba65df72632988238f3b` | 15 / 718 / 105 |

```sh
node tests/reform-v.mjs
ARTERI_REFORM_V=1 node tests/movement-layout.mjs /tmp/reform-v-fixtures
ARTERI_REFORM=reform-v ARTERI_REFORM_IV=/path/to/reform-iv node tools/benchmark-schematic.mjs transjakarta.zip /tmp/arteri-jakarta transjakarta
ARTERI_REFORM=reform-v ARTERI_REFORM_IV=/path/to/reform-iv node tools/benchmark-schematic.mjs portland.zip /tmp/arteri-portland portland
node tools/build.mjs
```

The benchmark renders 1,200 × 840 viewports plus the SVG title margin. Locality centers use the same geographic anchor and target span. The regional views include every displayed service; the D41, D11 and D31/D32 sheets filter to the stated routes after compiling the full feed. The overview fits each entire map. The expanded CSW image uses a wider extent than the paired CSW comparison. Crossing totals count visible line intersections and include legitimate crossings. Turn degrees sum sampled within-stroke changes in direction and exclude seams between strokes. JSON records both, plus route coverage, exact directed walk checks, label count, runtime and the five Blok M pattern traces.

## External execution

The comparison script runs the six existing WASM invocations directly: `gtfs2graph`, `topo`, `loom`, geographic `transitmap`, `octi`, and schematic `transitmap`. These are the archived unmodified engines with the license and source archive in `legacy/loom/`. The synthetic demo, Jakarta D41/D11/D31/D32 subset and Portland 1/2/3 subset produced both SVGs. The central Jakarta trial produced a geographic SVG before the timeout during octilinear layout. The full Jakarta trial completed graph extraction and reached the time limit during topology. The full Portland trial reached its time limit during graph extraction.

```sh
timeout 55s node tools/benchmark-loom.mjs src/assets/demo.zip /tmp/loom-synthetic
timeout 55s node tools/benchmark-loom.mjs transjakarta.zip /tmp/loom-sparse D41 D11 D31 D32
timeout 55s node tools/benchmark-loom.mjs portland.zip /tmp/loom-portland 1 2 3
timeout 55s node tools/benchmark-loom.mjs transjakarta.zip /tmp/loom-jakarta
timeout 55s node tools/benchmark-loom.mjs portland.zip /tmp/loom-portland-full
```

LOOM's results informed the decision to separate topology, ordering and geometric realization. The tested outputs did not establish equivalent directional boarding and per-pattern travel continuity to use LOOM as ARTERI's runtime engine. Trainsworld's `busGraph.ts`, `sheet.ts`, `layout.ts` and `draw.ts` informed the comparison of stop-based abstraction, deformation, ordering and continuous stroke construction. The runtime incorporates independent JavaScript changes. No Trainsworld or LOOM code was added to the runtime build. FDTJ locality maps are visual references and their artwork is not included in the distribution.

- [LOOM research](https://ad-publications.cs.uni-freiburg.de/smw-brosi.pdf) and [upstream code](https://github.com/ad-freiburg/loom)
- [Trainsworld active diagram documentation](https://github.com/circularsquare/trainsworld/blob/main/trainworld/docs/ui-diagram.md)
- [FDTJ transport map catalog](https://transportforjakarta.or.id/)
