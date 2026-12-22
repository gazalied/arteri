# ARTERI — Known issues

Current phone Pre-Beta / desktop Alpha 0.0.16, as of 22 December 2026.

## Geography and mobile UI

- The earlier mobile Alpha-shell flash was addressed by selecting the phone layout before first paint. Slow network/GTFS parsing and physical Android startup still need device measurements.
- Automatic matching is conservative. Unsupported modes, unavailable graph data, sparse/disconnected geometry, conflicting paths and uncertain boarding sequences can leave raw GTFS segments. The included Jabodetabek graph covers transit corridors plus rail, not all streets or the world. Regional OSM import expands coverage without changing the GTFS.
- The map graph and rendered basemap can represent different OSM snapshots. Source geometry and OSM may each contain errors. Conditional access and turn relations are not comprehensively resolved.
- The matcher is a visual approximation, not a guarantee of actual route operation or a navigation engine. Stop positions remain source GTFS coordinates.
- The first matching pass processes in the background and can take time on a phone; physical-device timing is not yet established.

## Schematic (desktop and phone)

The Classic renderer opens by default on desktop; on mobile it is opt-in via the map-type picker and built on demand. Use the desktop Renderer menu in Schematic view or `?schematic=bundle-v2` to open Bundle v2. The map identifies the Classic fallback if Bundle v2 cannot produce a valid scene.

Graph constraints focus on parallel overlaps and constrained approach lengths. Distinct-grade and source-required crossings cannot be classified reliably from every GTFS feed. The benchmark labels its conflict measures as screen-space proxies. Ribbon spacing remains imperfect in dense multi-arm junctions.

The alternative layout preserves source stop IDs, graph attachments and selected route identity. Local crowding can still suppress captions. Full precomputed zoom-level label placement and a continuous warp for water, landmarks and maps are pending. GTFS presence and shape confidence do not establish street infrastructure or transfer permissions.

The browser import guard remains 32 MiB compressed. Opening data locally does not provide offline startup. Physical mobile-device performance, turn-by-turn navigation, comprehensive schedules, GTFS Realtime and a GTFS discovery platform are outside this branch.

See [STATUS](STATUS.md) for proposed priorities and [VALIDATION](VALIDATION.md) for coverage and test evidence.
