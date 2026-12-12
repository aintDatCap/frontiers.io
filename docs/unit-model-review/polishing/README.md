# Miniature polishing — catalog review

> Visual QA media are local, ignored artifacts, not versioned files. Existing captures may be retained locally; links to them require the corresponding local captures. Use the reproduction commands to regenerate available views; historical baselines require the original model version.

Baseline: `058cdf5`. The branch `feature/miniature-polishing` was fast-forward merged into master at `d8c5a12`; subsequent geometry work was committed directly on master (`a876c34`, `2685111`).

## Evidence

- [Review matrix](REVIEW_MATRIX.md): 70 GLBs (32 archetypes and three extra medium tank presets, each in two LODs). Each row links to original views and its own comparison panel.
- 350 baseline + 350 final 1024×1024 PNGs; 860 intermediate PNGs. Total: 1,560 individual studio captures, 70 ten-view comparisons and five family contact sheets.
- Family overview: [figures](contact-sheets/figures.png), [ground vehicles](contact-sheets/ground-vehicles.png), [aircraft](contact-sheets/air.png), [naval](contact-sheets/naval.png), [HQ](contact-sheets/hq.png).
- Real campaign: [land](campaign/land-selected.png), [HQ](campaign/hq-selected.png), [air](campaign/air-selected.png), [naval](campaign/naval-selected.png), [operative](campaign/map-operative.png), [tactical](campaign/map-tactical.png), [strategic terrain](campaign/terrain-strategic.jpg), [tactical terrain](campaign/terrain-tactical.jpg).
- Every asset was visually inspected in its individual ten-view before/after comparison. A subset of original 1024px images was opened separately. Later corrections to the 28 vehicle and four air entries were recaptured and their individual comparisons reopened. The five family sheets are navigation aids, not a substitute for individual review.

## Artistic and implementation choices

The style is deliberately low-poly, matte and symbolic at map scale, not a collection of exact historical replicas. Figures use continuous lofted limbs, shaped boots and differentiated poses/equipment; cavalry has shaped horse anatomy and a seated rider. Vehicles use closed annular track geometry, discrete wheels, fenders, shaped cab/hood/tarp, a distinct radio van and supported artillery mounts. Tank variants have distinct profiles. Aircraft have shaped propellers, attached nacelles, gull-wing CAS and twin-tail naval bomber. Ships have more coherent hulls, supported superstructures and recognizable deck arrangements. Shared indexed geometry, cap triangulation, removal of degenerate triangles and revised hip pivot preserve the existing animation/instancing architecture.

Visual references, used only for general silhouettes, not imported geometry or textures:

- [Warlord Games infantry](https://us.warlordgames.com/products/san-marco-marines-infantry-section)
- [The Tank Museum collection](https://tankmuseum.org/tank-nuts/tank-collection)
- [Smithsonian WWII aircraft](https://airandspace.si.edu/collections/wwii-aircraft)
- [Naval History and Heritage Command photographs](https://www.history.navy.mil/our-collections/photography.html)
- [Charles Jones scale ships](https://www.charlesjonesships.com/)

An independent reviewer inspected 26 aircraft/naval comparison panels and 13 full-resolution after views. No severe detached assemblies were confirmed in those views. The reviewer flagged CAS wheel-spat protrusions and irregular transport windows, addressed in `2685111`, with fresh visual comparisons. Remaining issues: dark shaded wing end caps, modest air/sea silhouette differentiation at map scale, abrupt but connected carrier hangar overhang, stylized submarine sail, crowded small deck details. Ground figures remain stylized and fine equipment is lost at map scale. The full catalog is not certified for every possible angle, wireframe, animation phase, hardware renderer or individual full-resolution image.

## Reproduce

With the development server running:

```sh
npm run models:generate
PLAYWRIGHT_CHANNEL=chrome node scripts/capture-miniature-review.mjs http://127.0.0.1:4201 after
.venv/bin/python scripts/compare-miniature-review.py
.venv/bin/python scripts/write-miniature-review.py
PLAYWRIGHT_CHANNEL=chrome node scripts/benchmark-unit-models.mjs http://127.0.0.1:4201/
npm test
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
npm run build
```

The Python scripts require Pillow. Preserve the baseline; do not capture `before` using changed assets. Archive a previous `after` directory as an iteration before re-rendering. The matrix script validates final capture metadata and image sizes; visual conclusions are recorded observations, not automatically inferred from pixels.

## Technical results

- 70/70 exported GLBs successfully reloaded by the exporter; two consecutive final runs produced identical SHA-256 for all 70 files. LOD1: 220–1,432 triangles (23,496 total); LOD2: 480–4,360 (68,456 total). Catalog size 4,427,468 bytes vs baseline 7,023,116 (−37.0%).
- Unit tests: 114/114 passed. Browser E2E: 8/8 passed with Chrome, including four-domain selection in a real campaign, operative/tactical thresholds, budget, controls, persistent preferences, failed asset fallback, economy/manpower and map restart.
- Production build passed, with existing large-chunk warnings. Changed TypeScript/JavaScript formatted. Global Prettier check retains pre-existing unrelated formatting failures; no unrelated mass formatting.
- No changes to simulation rules, map layer draw-call budget, thresholds or save schema.

## Performance

Chrome SwiftShader software renderer, 1440×900, same campaign and machine. Raw data [before](benchmarks/before.json), [after](benchmarks/after.json). The latter was measured at `a876c34` before the isolated CAS/transport fixes; the benchmark scene is land formations. Single runs are directional, not a hardware GPU performance guarantee.

| Tactical metric         |  Before |   After |
| ----------------------- | ------: | ------: |
| Visible stacks          |      13 |      13 |
| Model triangles         |  41,874 |  53,106 |
| Model draw calls        |      10 |      10 |
| Pan FPS, miniatures on  |    16.2 |    15.9 |
| Pan p95 interval        | 83.4 ms | 83.4 ms |
| Idle draw calls         |       0 |       0 |
| Pan FPS, counters only  |    22.1 |    20.8 |
| Pan FPS, reduced motion |    17.5 |    16.2 |

The scene remains below the 100,000 triangle/40 draw-call budgets. Triangle count rises 26.8% in the representative scene; pan FPS drops 1.9% in this run. Actual GPU profiling and repeated stress/leak/animation profiling remain outside this run.

## Agent execution

The six interrupted agents from the earlier session were cancelled without discarding changes. This continuation used only one independent reviewer, with no overlapping subagents, to avoid overloading NovaGPT.
