# Remaining limitations

The classic renderer opens by default. Use the Renderer menu in Schematic view or `?schematic=bundle-v2` to open Bundle v2. The map identifies the Classic fallback if Bundle v2 cannot produce a valid scene.

Graph constraints focus on parallel overlaps and constrained approach lengths. Distinct-grade and source-required crossings cannot be classified reliably from every GTFS feed. The benchmark labels its conflict measures as screen-space proxies. Ribbon spacing remains imperfect in dense multi-arm junctions.

The alternative layout preserves source stop IDs, graph attachments and selected route identity. Local crowding can still suppress captions. Full precomputed zoom-level label placement and a continuous warp for water, landmarks and maps are pending. GTFS presence and shape confidence do not establish street infrastructure or transfer permissions.

The browser import guard remains 32 MiB compressed. Opening data locally does not provide offline startup. Physical mobile-device performance, turn-by-turn navigation, comprehensive schedules, GTFS Realtime and a GTFS discovery platform are outside this branch.
