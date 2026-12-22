# Schematic cartography

This describes the experimental desktop schematic, not the mobile geographic map. Classic remains the desktop default; mobile Pre-Beta intentionally uses geography.

The historical [FDTJ downtown bus map](https://www.transportforjakarta.com/_files/ugd/3e64af_f9976c69025945459f94d9b494e463b4.pdf) and the [Menteng locality map](https://transportforjakarta.or.id/peta/) establish the visual reference. Evaluate whether a reader can follow a route, understand branch departures, recognize the street structure and distinguish the actual boarding locations. The historical editions describe their own service network. Arteri draws the services in the imported feed.

The experimental engine plans space in schematic units. One unit begins at 100 metres in the projection. Lane pitch is 0.158 units, nominal stroke 0.115 units, and outer clearance 0.158 units on either side. The envelope is the nominal stroke plus the gaps between lane centers and both margins. Stops and complex junctions add point clearance. Screen stroke dimensions vary with the zoom level.

The solver relaxes the same working graph against geographic anchors, preferred directions, minimum leg lengths and neighboring parallel envelopes. It fits a common axis to a long through-run only where direction and shared service evidence support it. A conflicting short leg damps movement at its own controls first. Near-octilinear legs get a soft angle target. Original axes guide other legs. It indexes candidate neighbors from their geographic positions. Geometric feasibility includes preserving the direction of reference legs and retaining all shared endpoints. There is no city-name rule or fixed geographic grid.

Ordering compares the verified later branches of both routes up to 18 hops from either end. An ambiguous next hop casts no vote. A stable insertion order minimizes the conflicts it considers, and the slot allocator preserves continuing lanes across consecutive corridor runs. The score counts disagreement with these branch preferences. It does not count the visual crossings of an entire map.

A shared turn uses one center and equal angular samples, with separate radii based on ribbon offset. A tightly constrained curve can still require an offset fallback. Experimental Detailed uses per-ribbon stop ticks or points. This avoids drawing a continuous station bar across routes that pass without stopping. Confirmed station and transfer relationships still come from the feed. Label candidates give priority to major stops and reject collisions with service ink at locality scale. This can reduce label density in crowded areas. The classic renderer keeps its original symbol and label policies.

Compact and Detailed use the same geometric scene. Both scale information density to the viewport. The alternative does not currently warp a geographic background or build separately optimized locality maps.
