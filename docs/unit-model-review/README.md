# Military Miniatures — implementation and QA

> Visual QA media are local, ignored artifacts, not versioned files. Existing captures may be retained locally; links to them require the corresponding local captures. Use the reproduction commands to regenerate available views; historical baselines require the original model version.

> Historical implementation baseline. The subsequent complete catalog polishing pass, updated measurements and individual before/after evidence are in [polishing/README.md](polishing/README.md) and [polishing/REVIEW_MATRIX.md](polishing/REVIEW_MATRIX.md).

## Run

From the repository root:

```sh
npm run dev
npm run models:generate
PLAYWRIGHT_CHANNEL=chrome node scripts/review-unit-models.mjs http://127.0.0.1:5173 docs/unit-model-review/after
PLAYWRIGHT_CHANNEL=chrome node scripts/benchmark-unit-models.mjs http://127.0.0.1:5173/
```

Open `/model-studio.html` on the dev server or in the production build. It has domain/archetype filters, national palettes, geometry presets, LOD 0/1/2, LOD comparison, orbit/pan/zoom/reset, map-angle and map-size views, lighting and background presets, bounds/pivot, wireframe, unlit view, animation controls and PNG exports. The contact sheet renders every exported asset from front, side, rear and map-scale views.

## Implementation

- `src/unit-models/registry.ts`: 32 archetypes, eight palettes (generic and seven national), four medium tank presets (generic plus German, Soviet and American-inspired), exact 8× and 20× entry thresholds; 0.25× tactical exit hysteresis; deterministic representative and explicit brigade aliases. Current equipment families use brigade silhouettes; a known heavy-cruiser family overrides a generic cruiser. The simulation has no exact historical medium tank IDs, so the national preset is a visual fallback rather than a claim about actual inventory.
- `src/unit-models/{shapes,land,air-sea,generate}.ts`: original procedural lofts, shaped armor, vertex colors, matte materials, named moving legs/propellers/track details. All geometry is Y-up, +Z forward; the renderer converts to (x, -y, height). Ground and waterline placement, hover, soft contact shadows and port search use the map raster/terrain, not the campaign's numerical mechanics.
- `public/models/units`: 70 GLBs and versioned manifest. 64 primary exports (32 × 2 LODs) and six extra medium tank exports. Palettes are per-instance tints, not duplicate geometry files. 7,023,116 bytes of GLBs; LOD 1 ranges from 192–984 triangles (15,628 total), LOD 2 from 348–3,448 (48,028 total). Some individual figures exceed the initial target slightly; the two-person infantry stack uses 984/3,448 triangles. Figures share base anatomy but have distinct silhouettes, equipment and clothing details. No external proprietary game models.
- `src/unit-models/assets.ts` loads a local manifest and GLB files once per scene; failures are cached and retain counters. No campaign-time procedural geometry generation. Both the studio and map use the exported geometry.
- `src/unit-model-layer.ts`: shared Three scene, instanced batches, viewport culling, selected priority, 64 stacks, 100,000 triangles and 40 draw calls budgets, cheaper LOD/counter fallback, pooled shadow/marker/wake, resource disposal. F3 exposes both Three totals and model submission estimates. The strategic path does not request assets or submit model draws. Animations are short, state-driven invalidations, not a new game loop.
- Miniatures and Effects checkboxes persist in local storage (effects respect initial reduced-motion preference). Counters remain in Pixi, with domain symbols and stack count. Province panel and Army order of battle expose individual formations. Selection and right-click orders continue to use existing campaign logic. No new fields are required in saves.

## Screenshots and reproducibility

`before/` contains the first four reference prototypes at studio and map scale. `after/` contains the revised screenshots, `all-contact-sheet.png` (70 GLBs, 280 views), its three cropped review slices, operative and tactical campaign screenshots, and selected land/air/naval/HQ screenshots. Reviewed the contact sheet across all domains; corrected wing winding, armored face normals, figure proportions and framing, rear naval turret directions, tank-destroyer silhouette, infantry kit differentiation and port clearance. Königsberg's selected fleet is visibly on water after the clearance correction.

The exporter reloads every GLB and validates the data/bounds and triangle counts. Two successive runs produced the same SHA-256 for all 70 GLBs. The tests also check uniqueness of the exported bytes and increasing triangle counts per LOD.

## Measurements

Chrome with SwiftShader, same 1936 Germany campaign, same machine and viewport per benchmark, baseline `07c50cb` (economy overhaul already included), development builds. These are software-renderer measurements, not GPU benchmarks. Raw JSON in `benchmarks/`. Idle FPS counts browser rAF callbacks; the game submits zero idle draws. A single comparison pair is directional rather than a statistical median.

| Scenario                         | Baseline pan FPS | New pan FPS | p95 frame interval | Idle draws |
| -------------------------------- | ---------------: | ----------: | -----------------: | ---------: |
| Strategic 2.309×                 |             26.8 |        25.1 |     50.1 → 50.0 ms |      0 → 0 |
| Tactical 31.031×, miniatures on  |             19.8 |        16.3 |     83.3 → 83.3 ms |      0 → 0 |
| Tactical 31.031×, counters only  |             19.8 |        20.3 |     83.3 → 66.7 ms |      0 → 0 |
| Tactical 31.031×, reduced motion |             19.8 |        15.0 |     83.3 → 83.4 ms |      0 → 0 |

Strategic difference −6.3% is inside the initial 10% target for this run. Tactical rendering has a measurable cost (−17.7% with miniatures on). The tactical scene initially submitted 13 stacks, 41,874 model triangles and 10 model draws; 50,808 total Three triangles versus 8,742 on baseline. All were below the configured caps. The unit test with 100 synthetic visible stacks checks 64 submitted and 36 overflow, with selection priority intact. Resource counters: baseline 71 buffers/88 textures, new 122/90 at first tactical sample, both two WebGL contexts. These are instrumented WebGL allocations, not GPU byte estimates. Cached resources remain resident when toggling counters-only until scene disposal.

## Validation scope and remaining limitations

- Unit suite includes catalog, aliases/fallback, geometry metadata, deterministic generator stats, unique assets, threshold/stack rules, fog eligibility, synthetic budget overflow, poses, reduced motion and layer disposal.
- Browser tests cover existing map selection/order/modes/max zoom/restart, industry/manpower, Studio controls/download and missing GLB fallback, actual LOD thresholds/caps and persistent preferences, all four domains selected in a real campaign, and fog/mode toggling. The visual effects use movement/combat/reserve/organization state already provided by the simulation; no artificial events are introduced.
- Exact historical insignia, full nation-specific uniforms and technology-era meshes are not provided. National palettes are stylized tints. Very narrow ports with no valid water footprint retain a counter. Ship wake and track movement are intentionally simplified, not a physical simulation. Some figure and aircraft classes remain stylistically close at map scale.
- The synthetic 100-stack cap test is not a hardware GPU stress benchmark; only a representative 13-stack live tactical benchmark is recorded. Repeated restart leak profiling, exhaustive live combat/mission animation transitions for every archetype, and save/load with every model variant are not fully measured.
- The repository-wide format check fails because concurrent commit `07c50cb` changed the indentation rule without reformatting unrelated files. Files changed by this implementation are formatted; unrelated files were not edited to resolve that pre-existing failure.
