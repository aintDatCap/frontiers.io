# Blender infantry prototype

## Scope and artistic decision

A single original generic European 1936–45-inspired infantryman, no nationality variants or plinth. The existing procedural asset (a pair of soldiers) remains the default in the game and Model Studio. Select Infantry → Infantry source → Blender prototype or Compare original / Blender; choose the operative/tactical LOD. In prototype and A/B modes the palette is fixed to generic. This is a quality experiment, not a catalog replacement.

Visual references studied for silhouette, equipment and painted-miniature treatment (not copied, no external art imported):

- [National Army Museum, collection reference](https://collection.nam.ac.uk/detail.php?acc=1975-03-63-1-169)
- [Painted miniature gallery, Diorama.ru](https://diorama.ru/gallery/figures/2489/)
- [Valhalla Games, early-war army miniature painting](https://www.valhallagames.net/index.php/the-beginnings-of-a-new-early-war-german-army)
- [Warlord Games, Sascha Herm's American GI painting](https://www.warlordgames.com/step-by-step-american-gis-by-sascha-herm/)

Target: credible helmet skirt and human silhouette, shaped shoulders/hips, selective uniform folds and pockets, muted cloth/leather/metal/wood/skin, subdued contrast rather than toy gloss. Generic and intentionally not a reconstruction of any individual historical uniform.

## Workflow and source

Blender 5.3.1, live `mcp-for-blender` stdio server verified by executing bpy code. Geometry authored solely in Blender via bpy: editable connected ring meshes, variable cross-sections, shaped patches, local vertex painting, calculated normals, selective decimation. First blockout inspected in front/profile/rear/three-quarter, then detailed pass; corrected neck/shoulder joins, knee/boot silhouette, helmet, pack straps, stock and grip pose. A first aggressive decimation trial (624/1894 triangles) produced visibly ragged seams and helmet, so the operative mesh uses its own reduced sections and the tactical export preserves more joint topology. No external models, texture images, or Three.js artistic mesh generation.

`infantry.blend` contains both editable master scenes. Coordinates in the GLB: Y up, +Z forward, ground pivot, approximately 1.06 units tall. Both exports retain 12 identity-transform rigid meshes, vertex colors and a single matte material. GLBs contain no animation clips: they use the existing rigid-part runtime solver, with a suffix-specific low-carry/raised combat pose, two grip anchors and existing muzzle feedback. This preserves batching without skeletal skinning. The source bind pose is intentionally different from the animated Studio idle pose.

Reproduce from repository root:

```sh
# Blender must be open with the MCP addon listening; builds an isolated named scene.
uvx --from mcp-for-blender python art/infantry-prototype/build_via_mcp.py
blender -b test-results/blender-infantry/detail.blend --python art/infantry-prototype/export.py -- assemble
# Or re-export the committed editable source directly:
blender -b art/infantry-prototype/infantry.blend --python art/infantry-prototype/export.py
python art/infantry-prototype/manifest.py
npx prettier --write public/models/units/infantry-blender-manifest.json
```

Recreate Blender review captures from blockout or source using `blender -b <file> --python art/infantry-prototype/render_review.py -- blockout` (or `final`). Start Vite and run:

```sh
PLAYWRIGHT_CHANNEL=chrome INFANTRY_BENCHMARK=1 node scripts/capture-blender-infantry.mjs http://127.0.0.1:5173
```

Captures are in ignored `test-results/blender-infantry/` in accordance with AGENTS.md. No QA screenshots are runtime assets or committed. The script captures both LODs, both sources, idle/move/combat, front/side/rear/three-quarter/top/map, plus nine phase samples for each loop and three camera angles. A/B studio screenshots are also saved. Benchmark JSON is reproducible with the optional flag; recorded sample is committed separately.

## Geometry and performance

| LOD | Original asset (2 soldiers) | Original per soldier | Blender (1 soldier) | Target per soldier |  Blender GLB |
| --- | --------------------------: | -------------------: | ------------------: | -----------------: | -----------: |
| 1   |                       1,360 |                  680 |               1,064 |                400 | 43,592 bytes |
| 2   |                       4,608 |                2,304 |               3,192 |              1,500 | 97,292 bytes |

Original GLBs are 76,376 / 175,856 bytes; both have 24 parts. New LODs exceed the requested triangle targets by 166% / 113% and the original per-soldier triangles by 56% / 39%. Retained topology is an explicit prototype tradeoff for smoother helmet, facial contours, sleeves, boot and knee connections; the asset is not approved for catalog-wide rollout at this density. At equal formation count the single-figure prototype is cheaper, which must not be confused with improvement at equal soldier count.

Actual AnimatedBatch path in isolated Studio review scene, Chrome headless SwiftShader, 90 moving frames, 15 warmup, no terrain/simulation. One draw call for every case; CPU time includes pose/matrix upload submission and renderer call, not synchronized GPU time. See benchmark.json for full measurements.

| LOD | Original 16 instances | Blender 16 instances | Original 8 instances (16 soldiers) | Median CPU ms old 16 / new 16 / old 8 |
| --- | --------------------: | -------------------: | ---------------------------------: | ------------------------------------- |
| 1   |      21,760 triangles |               17,024 |                             10,880 | 1.0 / 0.4 / 0.4                       |
| 2   |      73,728 triangles |               51,072 |                             36,864 | 0.7 / 0.3 / 0.3                       |

This is a small local CPU submission test, not a hardware GPU benchmark or live-map FPS claim. The map manifest remains unchanged; there is no Blender runtime dependency.

## Visual and technical acceptance

Inspected actual Blender blockout and detailed renders, then browser renders from exported GLBs. Checked front/profile/rear/three-quarter/top, both map sizes and motion contact sheets. The new helmet, jacket/pack, hands and lowered carry read better than the old angular model in close view. Face and folds are simplified, rigid knee/elbow joins still noticeable on enlargement, low LOD remains faceted; no visible severe stock-through-body defect in reviewed frames. Grip endpoints verified numerically in 121 samples per loop plus transitions (under 0.002 world units). No skeletal skin deformation or world-distance foot-slide test: prototype is not selectable in the live map, and isolated Studio gait is in place. At actual map-size projection the advantage is much less visible, especially LOD1. Human artistic signoff has not been obtained.

Productivity: first verified MCP connection, blockout, detail, export, two visible correction passes and A/B integration in one session (roughly 10–15 minutes including QA/test work, not a controlled time trial against the procedural pipeline). Blender enabled editing and targeted surface corrections and preserved a reusable source. The observed result is a modest artistic improvement, not yet a professionally painted showcase miniature; MCP scripting still relies on careful human-like topology decisions. Do not extrapolate to vehicles or other models. Recommend evaluating the Studio A/B first, then deciding whether a more polished sculpt and a stronger operative topology reduction justify migrating the catalog.

Tests: 137 unit tests including new metadata and articulation checks, three targeted browser tests (prototype A/B plus existing Studio and fallback), production build. Full live-map browser suite and human playtest were not run for this Studio-only experiment.

Formatting: changed files pass Prettier and new Python files pass Ruff format. Repository-wide Prettier and Ruff checks report pre-existing unrelated formatting issues; those files were deliberately left untouched.
