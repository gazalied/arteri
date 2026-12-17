# ARTERI Pre-Beta 1 candidate

ARTERI opens GTFS Schedule feeds as an interactive geographic map and transit diagram. Use the fictional Sagara Transit demo or open a GTFS ZIP. Switch between Geographic and Schematic while keeping the same service or boarding point selected. The Settings panel manages network layers and exports. [Live Arteri on GitHub Pages](https://gazalied.github.io/arteri/)

Targeted Reform V uses one schematic engine and three configurable map styles. The production site is on Alpha 0.0.16 while the candidate is under review. [Reform V rationale and benchmark instructions](benchmarks/targeted-reform-v/README.md) · [Benchmark evidence and release gates](BENCHMARKS.md)

## Explore the network

- Search for routes, stops and stations. A route can have several trip patterns, including short turns and loops. A station lists service by boarding point.
- Geographic uses source coordinates and shapes. Display offsets separate runs with sustained, aligned shape evidence and taper away at unsupported sections and sharp turns. Dashed route sections use stop order where shape evidence is missing. Shared station symbols show routes that board or alight there. Select the station for its boarding points and the full service list.
- Schematic uses one layout. The metropolitan overview groups shared corridors. Area and locality views progressively show more lanes and boarding details. Compact groups compatible services. Detailed displays more service patterns. Filtering or highlighting a route uses the existing scene.
- Settings offers Locality, Network and High Contrast map styles. A custom style can be imported as JSON. Edit one of the examples in `src/assets/styles/` as a starting point. Geometry changes rebuild the schematic in the worker. Paint-only changes update the current scene.
- Ready maps can be saved as editable project JSON or exported as SVG. Import older Arteri project files to rebuild their saved networks. The GTFS ZIP is the authoritative source for schedule fields.
- Ride matches GPS fixes to an imported route. Camera places nearby-stop markers using location and compass input. Record keeps local GPS traces or manually drawn lines that can be edited and exported as GTFS. These tools depend on device permissions and browser support. Local recordings and imported feeds are processed on the device.

## Data and cartography

The parser reads agencies, routes, trips, stops, ordered calls, shapes, transfers and pathways. Canonical stops retain source names and coordinates. Trips retain source identifiers and their service association. Route patterns preserve direction, call order and boarding eligibility. An unresolved call splits the drawable sequence. A supported geometric crossing can remain independent. The parsed model records exclusions. The application does not retain a complete copy of every table in compiled projects. Keep the original ZIP for full schedules and provenance.

The spatial resolver indexes served stops by valid GTFS station parents. It rejects implausible geographic separation and lets platform codes keep separate geometry. Where multiple coordinates form a sufficiently elongated group, it measures the observed span along principal axes in metres. The inferred line or outline represents coordinates supplied by the feed. For compact groups, measured coordinate extent can orient a rounded service symbol. The symbol size follows the service indicators and screen scale. The underlying platforms stay individually selectable. Parent associations do not generate transfers. Each secondary feed has independent source-qualified IDs. The release presentation maps Puri Beta names to Pre Beta and searches both spellings.

The worker matches shared corridors from shape alignment and ordered trip patterns, then derives cartographic runs and certified junction movements. Style dimensions inform space allocation and lane spacing. The layout searches forward across ordered samples for straighter routes with a bounded geographic deviation. Small bundles are reordered using movements at both ends. Shared curves and arm-specific ports are resolved before drawing. Canvas and SVG consume the same scene. Geographic composition uses the same route and platform identities with source-space positions.

## Source and build

| Location | Responsibility |
| --- | --- |
| `src/index.html`, `src/app/`, `src/assets/` | Shell, user interaction, demo, styles and typography |
| `src/transit/`, `src/workers/` | GTFS parsing, dataset identity, station inference and worker requests |
| `src/cartography/` | Passenger graph, layouts, route order, style, ribbons and labels |
| `src/maps/` | Geographic MapLibre and schematic Canvas/SVG |
| `src/fieldwork/`, `src/storage/` | Field tools and IndexedDB persistence |
| `src/vendor/` | MapLibre GL JS and fflate |
| `legacy/` | Historical tools and LOOM sources, licenses and reproduction instructions |
| `tests/`, `tools/`, `benchmarks/` | Regressions, benchmark tools and observed output |

```sh
node tools/build.mjs
python -m http.server 8133 --directory dist
node tests/arteri.mjs
node tests/atlas.mjs
node tests/bundle-layout.mjs
node tests/local-style.mjs
node tests/viewport.mjs
node tests/field.mjs
node tests/stations.mjs
```

Use Node.js 22 or newer. The build stages the native ES modules and static assets from `src/`, copies the license and writes `build.json`. GitHub Pages runs the tests on `main`, then publishes generated `dist/`. The build works under `/arteri/`. The benchmark workflow also exercises real datasets and Chromium. Source GTFS benchmark ZIPs stay out of the repository and production distribution.

## Limitations and attribution

CSW–ASEAN–Blok M remains difficult to trace in Detailed, and the Tosari trunk is less direct than the historical Classic drawing. Estimated station outlines depend on source parent and coordinate quality. Uncoded or ambiguous platforms keep independent points. Physical footprints and surveyed infrastructure are not included. Timetable and journey planning, real-time service and offline startup are deferred.

ARTERI source is GPL-3.0. MapLibre, OpenFreeMap, OpenStreetMap, fflate and PT Sans retain their notices and attribution. The default is inspired by FDTJ's maps. The implementation borrows cartographic principles from Trainsworld and LOOM without incorporating their layout code. [Source and notices](src/credits.html) · [FDTJ locality maps](https://transportforjakarta.or.id/peta/) · [Trainsworld diagram documentation](https://github.com/circularsquare/trainsworld/blob/main/trainworld/docs/ui-diagram.md) · [LOOM research](https://ad-publications.cs.uni-freiburg.de/smw-brosi.pdf)

**Development review (Targeted Reform VI):** the preview branch runs a traversal-certified semantic trunk layout by default; it is not a production release. See [actual evaluation and limitations](benchmarks/targeted-reform-vi/README.md). 
