# Arteri development

Verify the current GitHub head before editing and keep substantial changes isolated until the release gates pass. Keep GTFS source names, coordinates, boarding IDs, ordered calls, route membership and transfers independent of visual transformations. Do not use station or city names as layout overrides.

Keep deployable modules and assets in src/ and build dist/ with tools/build.mjs. GitHub Pages deploys main. The Alpha baseline at a2d7ace199236a650c478bba7563eff122942270 and the legacy LOOM tools permit comparison outside the deployment.

Run the unit suite and the real-feed benchmark workflow for cartographic changes. Compare the same feed, route set, scale and viewport. Inspect rendered maps at CSW and Kuningan and verify station selection at Bundaran Senayan. Document weak results, retain licensing notices, and keep private data, benchmark feed ZIPs, credentials and personal fieldwork out of source control.
