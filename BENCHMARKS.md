# Historical schematic benchmark

This evaluates the earlier desktop schematic compiler. See [VALIDATION](VALIDATION.md) for the phone Pre-Beta geographic alignment audit; the two evaluations are not directly comparable.

The [evaluation run](https://github.com/gazalied/arteri/actions/runs/48226792281) used the classic compiler carried forward from [ae2fd8c](https://github.com/gazalied/arteri/tree/ae2fd8c02c41ae91408634e0943ed523f6a08366) and the candidate at [e687b83](https://github.com/gazalied/arteri/tree/e687b8394b8a7da0590f1f10eedb8f629e64d749). All comparisons within each dataset use the same ZIP and selected routes. The [artifact](https://github.com/gazalied/arteri/actions/runs/48226792281/artifacts/16247967463) includes the raw SVGs, metrics, visual comparisons and browser screenshots. Copies of the visual comparisons below are kept with the repository.

## Inputs and provenance

| Dataset | Snapshot | SHA-256 | Routes | Served stops | Patterns |
| --- | --- | --- | ---: | ---: | ---: |
| PT Transportasi Jakarta | [MobilityData archive, 21 November 2026](https://mobilitydatabase.org/feeds/gtfs/mdb-1909) | `6f0c4f9161f3e930efe72d0cefc205dcbcb5fd74d9b8f013a3343d23131fc297` | 241 | 7875 | 691 |
| Greater Portland Transit District, Maine | [MobilityData archive, 25 November 2026](https://mobilitydatabase.org/feeds/gtfs/mdb-2642) | `2718d4ac361f1bd6dda60ee484eb959848e9f5f535ebba65df72632988238f3b` | 15 | 718 | 105 |

The TransJakarta archive matched the operator download byte for byte during baseline acquisition. The Portland agency makes its feed available for dissemination of its transit information. Both networks are credited here and in the benchmark filenames and SVG titles. The comparisons are transformed schematics, and the ZIP inputs are excluded from both source control and the built app. [PT Transportasi Jakarta feed](https://gtfs.transjakarta.co.id/files/file_gtfs.zip) · [Greater Portland developer terms](https://www.gpmetro.org/about-us/projects-initiatives/developers/)

## Visual evidence

Compared SVGs use 1,200 × 840 map viewports. Each locality has a fixed geographic center and a fixed ground scale, with a small center translation based on the nearest attached stops to account for displacement. Full-network views fit their own bounds. A branch can cross one crop edge differently after moving. The visible route counts expose this difference, and the input route selection stays fixed.

A **bend** is a centerline turn at a leg whose midpoint is in the viewport and whose sine magnitude exceeds 0.19. The **parallel overlap proxy** adds the projected overlap of drawn legs at least 9 pixels long, with parallel tangents and spacing smaller than their stroke widths require. It excludes legs on the same corridor and legs touching a shared graph node. It can count the same length in more than one pair. This is not a measurement of avoidable topological crossings. **Labels** counts placed names returned by the renderer, as opposed to names stored in GTFS. Full-network metrics use Detailed at the fitted overview scale for both engines. The full-network comparison images show Compact.

| View and render | Visible routes | Bends | Overlap proxy (px) | Labels |
| --- | ---: | ---: | ---: | ---: |
| [Full network](benchmarks/transjakarta-full-network.jpg) | 241 → 241 | 2933 → 1503 | 26 → 20 | 31 → 31 |
| [Menteng–Gondangdia](benchmarks/transjakarta-menteng-gondangdia.jpg) | 27 → 27 | 47 → 13 | 400 → 35 | 81 → 84 |
| [Bundaran HI–Tosari](benchmarks/transjakarta-bundaran-hi-tosari.jpg) | 28 → 28 | 18 → 19 | 0 → 160 | 38 → 44 |
| [Sudirman–Thamrin–Monas](benchmarks/transjakarta-sudirman-thamrin-monas.jpg) | 50 → 51 | 132 → 65 | 1940 → 373 | 146 → 114 |
| [Casablanca–Karet](benchmarks/transjakarta-casablanca-karet.jpg) | 38 → 38 | 38 → 18 | 98 → 110 | 83 → 104 |
| [CSW–ASEAN–Blok M](benchmarks/transjakarta-csw-asean-blok-m.jpg) | 35 → 36 | 67 → 33 | 2907 → 1894 | 56 → 54 |
| [Central Portland, Maine](benchmarks/portland-portland-central.jpg) | 14 → 14 | 101 → 36 | 167 → 0 | 85 → 76 |

[Full Portland overview](benchmarks/portland-full-network.jpg)

Menteng shows useful simplification on separate paths around Gondangdia. The east–west alignment near Monas is easier to trace, although the Tanah Abang approaches are still dense. The aggregate reductions at CSW–ASEAN coexist with a tangled major junction and do not warrant default promotion. The classic renderer draws a straighter Sudirman–Tosari spine. The new view exposes more labels at Tosari and Casablanca, but also introduces some parallel overlap there. At metropolitan scale both maps remain dense in the center. Central Portland retains its network and makes the street approaches less fragmented, with fewer captions.

The visual reference is FDTJ's [Downtown Jakarta City Bus Network Map, December 2021](https://www.transportforjakarta.com/_files/ugd/3e64af_f9976c69025945459f94d9b494e463b4.pdf) and its [locality maps](https://transportforjakarta.or.id/peta/). Its service era differs from the evaluated GTFS. The reference sets expectations for a readable spine, branch spacing, directional paths, station marks and context. Arteri's experimental output still has a gap at dense approaches and lacks transformed landmark or water layers.

## Semantics and performance

Both engines retained all 241 routes, 7,875 mapped boarding IDs and 691 ordered TransJakarta patterns, and all 15 routes, 718 stops and 105 patterns in Portland. The tests followed the directed arcs, checked the first and last boarding nodes, and verified all required visits in sequence. There were zero unplaced stops, missing platform visits, unordered call paths or foreign arcs in either run. The explicit five-ribbon fixture draws markers only on lines one, three and five.

| Stage | TransJakarta classic | TransJakarta bundle | Portland classic | Portland bundle |
| --- | ---: | ---: | ---: | ---: |
| Parse shared feed | 366 ms | Same input | 295 ms | Same input |
| Match corridors | `739.4` ms | `730.5` ms | `205.4` ms | `124.7` ms |
| Build passenger graph | `1678.6` ms | `1629.2` ms | `254.5` ms | `253.2` ms |
| Layout | `4872.3` ms | `331.8` ms | `1450.8` ms | `44.9` ms |
| Total compile | 8.19 s | 3.87 s | 2.06 s | 0.60 s |

Run on GitHub's Ubuntu 24.04 runner with Node v22.23.5. The candidate's additional TransJakarta pattern-graph stage took 1088.2 ms and its independent ordering took 70.5 ms. The classic compiler measures its final geometry and lane classification together. In the same Node process, the peak resident size reached 709 MiB by the classic measurement and 711 MiB by the end of both TransJakarta scenes. This is a process high-water mark. JSON scene sizes were 5.69 MB and 6.77 MB. SVG and scene timings are recorded for every view in the JSON artifact.

Playwright opened the actual app with the full feed in both modes. Desktop Chromium verified import, route and stop selection, Geographic/Schematic switching, Compact/Detailed, and SVG export. Browser worker layout times were 7.64 s classic and 3.92 s bundle. A 390 × 844 touch context exercised route selection, a pinch gesture and adding a second feed with colliding original IDs. Physical-device performance remains unmeasured.

The bundled LOOM sample completed all five stages. The full TransJakarta port reached GTFS graph extraction but did not complete within a deliberately bounded 45-second trial. That test establishes the outcome under this budget, rather than an upper bound on LOOM performance.

## Reproduce

Run the static app from `dist/` and open `http://127.0.0.1:8133/?schematic=bundle-v2`. The URL without the query uses the classic compiler.

```sh
python -m http.server 8133 --directory dist
node --expose-gc tools/benchmark-schematic.mjs /path/to/transjakarta.zip review/output transjakarta
node --expose-gc tools/benchmark-schematic.mjs /path/to/portland.zip review/output portland
node tests/bundle-layout.mjs
```

The Actions workflow runs the existing regression suite, benchmark and browser checks. Keep the classic renderer as the default. Bundle layout has a measurable advantage in several areas and remains an experimental alternative until the high-pressure interchanges are consistently easier to read.
