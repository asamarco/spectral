# AGENTS

- Thin-film optics are computed client-side in src/lib/tmm.ts (Airy/transfer-matrix recursion) so stack edits update the spectrum and colour instantly without a server.
- Unit tests use the bun test runner (`bun test`); vitest is not installed.
- Conversion UI defaults live in src/lib/conversionSettings.ts so initial settings can be tested independently of rendering.
- Custom optical materials use pure model/table validation in src/lib/opticalMaterials.ts and an explicit per-designer registry passed to TMM; this keeps live updates isolated without mutating built-in materials.
- Al uses Cheng (2016), and Cu and Ti use Johnson–Christy data in src/lib/data/metalOpticalConstants.ts so these built-in absorbing materials have traceable optical constants.
- Built-in dielectrics are parametric definitions (BUILTIN_DIELECTRICS in src/lib/opticalMaterials.ts) so inline layer editors can load their original equations.
- Layer-local optical definitions are serialized on layers and resolved into a private simulation registry by src/lib/layerMaterials.ts; shared catalog materials must remain unchanged.
- MaterialEditor supports both catalog saving and inline live drafts; only validated drafts affect the simulation, so incomplete input keeps the last valid spectrum.
- The active input view is synced to the `tab` URL query parameter through src/lib/viewTabs.ts so views are shareable; keep tab parsing in that module rather than reading the URL inline.

- Thickness optimization runs in a cancellable client-side search in src/lib/stackOptimizer.ts with a precomputed color evaluator; score unclipped Lab using CIEDE2000 and RMS over active angles so RGB clipping never drives the search.
