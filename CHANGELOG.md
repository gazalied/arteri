# ARTERI — Changelog

Dates refer to verified development/release milestones. Pre-Beta is the public release on mobile and desktop; the established desktop Alpha 0.0.16 layout and compiler are retained.

## 2026-12-23 — Unified Pre-Beta settings

- Both devices display Pre-Beta, with the established desktop layout retained. On phones, geographic and schematic controls live in the single Settings sheet.
- GTFS layer visibility changes preserve map camera, including during schematic recompilation.

## 2026-12-22 — Mobile map type and startup

- Added a full-width map-type picker with illustrated Geografis and Skematis choices and an active-state outline.
- Geographic remains the startup default; schematic compiles locally on demand without requiring a fresh GTFS import.
- Phone-only first-paint classification prevents the old Alpha toolbar and schematic canvas from flashing before the module loads.
- Schematic detail and grid controls live in the phone picker; desktop remains unchanged.

## 2026-12-22 — Automatic geographic alignment (mobile)

- Introduced shared mode-aware map matching, regional OSM graph packs, background processing, local caching and regional PBF/JSON import.
- Preserves the original feed and fieldwork; ambiguous sections are not forced onto a road or railway.
- Validated full and partial acceptance on the pinned TransJakarta feed; tested a community MRT Jakarta feed for rail interoperability.
- Also corrected both directions of JAK.47 near Simpang Herman Susilo and improved matching of small GPS dwell reversals.

[Automatic alignment commit](https://github.com/gazalied/arteri/commit/f0cc16e8f878dc99e0991a6aa191cc7722c86106) · [JAK.47 correction](https://github.com/gazalied/arteri/commit/3445db8aa59158db88658db81bc64c04f1d3a713) · [Validation](VALIDATION.md)

## 2026-12-21 — Mobile Pre-Beta

- Introduced phone-only map-first navigation, search, route/stop detail sheets, and a geographic-first experience.
- Kept desktop Alpha controls and schematic tools.
- Refined route direction and via controls, preserved camera position and kept route connection badges colour-coded.
- Added strict route/pattern and served-stop map focus.
- Made mobile sheets edge-to-edge, Settings draggable, and advanced controls collapsible.
- Added initial individually reviewed OSM corrections and road/rail classification.

[Phone UI PR](https://github.com/gazalied/arteri/pull/8) · [Phone refinements](https://github.com/gazalied/arteri/commit/1c9673ea5daa50efbd95460428c3b3f1e8a21710) · [Successful deployment](https://github.com/gazalied/arteri/actions/runs/50825385974)

## Earlier Alpha / experimental schematic

The Classic compiler and desktop interface were retained at Alpha 0.0.16. Bundle v2 remains an experimental alternative with a separate layout graph, ordered ribbons, and historical comparison metrics. Earlier development evidence is preserved in [BENCHMARKS](BENCHMARKS.md), [CARTOGRAPHY](CARTOGRAPHY.md) and [DECISIONS](DECISIONS.md), not represented as a finished phone release.

## Open (not released)

See [STATUS](STATUS.md) and [KNOWN ISSUES](KNOWN_ISSUES.md) for remaining geometry gaps, physical-device validation, and schematic readiness.
