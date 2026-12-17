# Targeted Reform VI — review candidate (17 December 2026)

**Not accepted for production.** Control: Reform V `37e042bf884a8d4f29fc02b9df5e4e9928990a51`, PR #5. Production remains unchanged.

## Architecture and decision

VI removes the mandatory uniform movement-channel grid and equal-membership run split from the active schematic compilation path. The original source/passenger graph and ordered pattern walks are retained. `semantic-evidence.mjs` leaves sparse edges ungridded; in dense areas it matches evidence in a 210 m cell with at least five distinct services (and nearby cells). This is an uncertain cartographic abstraction, not verified infrastructure. `semantic-layout.mjs` derives traversal-certified movements and prioritizes through pairings, forms longer trunks across membership changes, simplifies trunk spines with scale-sensitive geometric tolerance, expands space with spatial pressure and iterative constraints, and resolves shared normal offsets and arm-specific ports. Only movements backed by patterns connect ports; stations follow serving lanes. `semantic-appearance.mjs` assigns distinct diagram colors when source colors conflict; these are presentation-only and can differ substantially from the original color. `movement-view.mjs` uses a thick detailed style, local bank-aware scale, level-based casing, label candidates and leaders and actual segment route rosters; SVG and Canvas consume the same scene. A real worker uses VI without a URL parameter. Saved V scenes are recompiled. V is kept only for comparative development. No third-party code copied, no new dependencies or license change.

Several bounded alternatives were executed and visually inspected: ungridded source evidence (sparse route improved, dense tangle); dense matching plus separable regional expansion (strong trunk, extreme displacement); local radial pressure (better label and corridor hierarchy); final combined local pressure/separation. All are heuristic. There is no proof of positive radius or nonoverlap at every dense junction, no joint exact cluster optimizer, no explicit crossing classification guarantee. 879 port approaches in TJ cannot attain the requested trim budget; these are not classified as actual crossings. The screen-space expansion of lanes can exacerbate conflict at short approaches.

## Actual outputs and interpretation

Same pinned TJ feed SHA256 `6f0c4f9161f3e930efe72d0cefc205dcbcb5fd74d9b8f013a3343d23131fc297`, Portland `2718d4ac361f1bd6dda60ee484eb959848e9f5f535ebba65df72632988238f3b`. No feeds redistributed. Benchmarks use actual runtime scene with source anchor and specified scale; different schematic distortion changes the route cohort inside a fixed locality viewport. Therefore raw crossing counts are not matched-cohort avoidable crossing measures. Full SVG review gallery holds V and VI output.

| Region | Observed | Gate |
|---|---|---|
| D41 | Long southern trunk considerably straighter and thicker; northern hooks and crowding remain, color changed. | Partial |
| D31/D32 | Different branch colors and stronger lines, but shared southern route alignment has overlap/zigzags. | Fail |
| Slipi | More continuous main trunk, more station labels and route identifiers; crossings still ambiguous. | Partial |
| Senayan | Coordinated large turn, but weaving on exit, duplicated labels; geographic station model retained (not a newly measured footprint). | Fail |
| CSW | Bay labels and terminal approaches visible, but northern cluster contains severe crossing/tangle. VI crop includes more services than V. | Fail |
| Kuningan | Multiple severe conflicting line banks; worse visual result than V. | Fail |
| Overview | Entire network shown, still congested at metropolitan zoom. | Fail |

Measured in Node v24.24.0, same executor; not physical device tests. V TJ compile 4265 ms; VI 4462 ms (import 591 ms, corridor matching 1326.6 ms, passenger graph 1536.7 ms, pattern graph 893.5 ms, scene 704.9 ms; max RSS 678 MiB, serialized scene/layout 24,711,520 bytes). Portland VI 1202 ms. TJ 241 routes, 7875 boarding identities, 691 patterns; Portland 15 routes, 718 boarding identities, 105 patterns. Both report zero missing routes, stops, patterns, broken or discontinuous source walks, foreign arcs, missing platforms or unordered calls under the existing validator. This does not prove visually correct realizations at dense junctions. VI 844 trunks, V 2377 runs (not equivalent definitions). D41 turn-degree proxy 1421→866; D31/D32 3963→6515; Slipi 21 visible services in both, raw intersections 76→67, labels 2→15; CSW 25→34 visible services, raw intersections 46→413; Kuningan 28→36, 360→816. Do not promote on these metrics.

## Reproduction

```sh
ARTERI_REFORM=reform-vi node tools/benchmark-schematic.mjs /path/to/tj.zip /tmp/vi-tj transjakarta
ARTERI_REFORM=reform-vi node tools/benchmark-schematic.mjs /path/to/portland.zip /tmp/vi-portland portland
ARTERI_REFORM_VI=1 node tests/movement-layout.mjs /tmp/vi-fixtures
node tools/build.mjs
```

The 16 compact VI fixtures exercise deterministic output, every certified arc, exact movement seams, correct call membership, finite coordinates, straight bank spacing, separated services, loops, terminal and independent crossing; the subcell control fixture uses V. They are not proofs of dense metropolitan geometry. Existing ES module unit tests passed, with legacy dependencies restored to run local-style. Legacy WASM engine test could not run in the execution snapshot because its feed fixture and WASM files were not materialized. Browser test was attempted but its Chromium executable was missing; do not claim desktop/mobile interaction verification from this execution. No physical-device tests or new transfer verification. Historic FDTJ examples and six supplied reference images were inspected; no exact network-equivalence claim. The new layout is independently implemented, informed by public transit-cartography principles; no fresh upstream LOOM execution or Trainsworld code reuse.

**Recommendation:** separate review preview only. Do not merge or call Pre-Beta 1 released: visually stronger sparse and Slipi examples coexist with substantial dense failures. 
