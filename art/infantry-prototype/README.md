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

`infantry.blend` contains both editable master scenes. Coordinates in the GLB: Y up, +Z forward, ground pivot, approximately 1.02 units tall after refinement. Both exports retain 12 identity-transform mesh nodes, vertex colors and a single matte material. GLBs contain no animation clips: they use the existing rigid-part runtime solver, with a suffix-specific low-carry/raised combat pose, two grip anchors and existing muzzle feedback. The polishing pass adds continuous weighted surfaces using the same joint matrices in Studio and the instanced renderer, without new animation clips or a Blender runtime dependency. The source bind pose is intentionally different from the animated Studio idle pose.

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

Captures are in ignored `test-results/blender-infantry/` in accordance with AGENTS.md. No QA screenshots are runtime assets or committed. The script captures both LODs, both sources, idle/move/combat, front/side/rear/three-quarter/top/map, plus nine phase samples for each loop and three camera angles. Sheets are composed from current frames in memory, and both prototype LODs include idle-to-move, move-to-combat and combat-to-idle transition sheets. Set `INFANTRY_CAPTURE_DIR` to an isolated output directory for each review revision. A/B studio screenshots are also saved. Benchmark JSON is reproducible with the optional flag; recorded sample is committed separately.

## Polishing pass (2026-12-13)

Rebuilt sleeves, trousers and boot uppers as continuous surfaces with edge loops around elbow, knee and ankle. The Blender-authored `_BLEND_A` and `_BLEND_B` attributes interpolate up to three existing part transforms. Shoulders and hips use a torso influence; elbows, knees and ankles blend to adjacent limb/foot transforms. Separate sole and cuff remain rigid. Shoulder/torso boundary is still an overlap, not a fully welded body; a crease remains noticeable in extreme close-up.

Resculpted the helmet into a lower dome with flared skirt and rolled rim; reshaped the boot into a flatter toe with an integrated ankle and separate sole; rebuilt the backpack with a compact rounded rectangular canvas body, layered flap and straps. The earlier high-LOD face had asymmetric jaw/cheek landmarks and separate eye and brow details; the refinement below replaces them with broad painted facial planes. Refined the non-functional rifle silhouette with flattened sides, narrower stock and contrasted metal plane. Appearance remains stylized.

Iterated after an attribute naming collision, shoulder lobes, vertical cross-sections, boot shape, pack/straps, eyes and stock. Actual exported browser renders inspected at both LODs, five views, map-size projection and multiple phases of walk/combat. Before/after of the previous Blender prototype is retained locally in `test-results/infantry-polish/` (not committed). The `compare-{lod}-{pose}.png` sheets show previous model above and polished one below.

## Refinement and independent review (2026-12-13)

User-directed refinement: remove helmet chin strap and separate facial micro-geometry, straighten military torso, shorten neck and slightly shorten legs. Retain helmet, pack, boots, weapon and continuous joint blending. The prototype alone uses a 0.96 leg-link scale, with a matching bind offset of 0.0184 and the ankle height unchanged. Animated torso lean is reduced to 42% of the preceding value. Shared solver defaults remain unchanged for all other figures. The collar is integrated into the coat and facial planes use vertex-color shading. The final asset is not a map-default replacement.

Review ledger (persistent independent read-only reviewer `agent-c3b39a3d`, baseline commit `9c258c6`):

| Round       | Verdict              | Findings and disposition                                                                                                                                                                                                                                                                    |
| ----------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline    | Criteria established | R1 remove chin strap; R2 simplified readable face; R3 upright military torso; R4 proportionate neck; R5 subtle leg shortening; R6 joint and grip continuity; R7 loop/transition and evidence integrity; R8 Studio-only isolation and cost verification.                                     |
| Candidate 1 | CHANGES REQUIRED     | R2: face too featureless in close-up; R7: existing contact sheets stale despite fresh individual frames; R6 pending complete phase evidence. R1/R3/R4/R5/R8 accepted.                                                                                                                       |
| Candidate 2 | PASS                 | R2 resolved with lower painted eye planes, broad integrated nose and cheek/lower-face shading; R7 resolved by composing sheets only from current capture frames and adding transitions; R6 closed on sampled pose evidence and joint tests. All R1–R8 closed. F1 (Blender backup) excluded. |

Evidence: `test-results/infantry-refinement/before/`, `candidate-1/` and `candidate-2/` in the same directory. Candidate 2 includes six current loop sheets, two transition sheets, close-up and native map-scale views, comparison sheets (previous above, current below) and benchmark JSON. The reviewer independently reran four prototype tests successfully, inspected current exported browser images for both LODs and checked the scoped diff and benchmark. Some image retrieval calls were blocked, but all six loop sheets and both transition sheets were inspected. The review establishes sampled visual quality, not continuous video inspection or a hardware GPU benchmark. Parent independently verified 139 unit tests, four browser tests (including existing live map), production build and changed-file formatting. No remaining material review findings.

Reproduce current evidence with:

```sh
INFANTRY_CAPTURE_DIR=test-results/infantry-refinement/recheck PLAYWRIGHT_CHANNEL=chrome INFANTRY_BENCHMARK=1 node scripts/capture-blender-infantry.mjs
```

## Shoulder and face reconstruction (2026-12-13)

User feedback after the preceding approval: shoulders still appeared detached from the torso and the face was only shading. Reconstructed both open armholes in Blender with matched, oppositely wound sleeve boundaries, shared normals and identical effective torso weights. The torso and sleeves retain separate nodes for the runtime transform layout, not overlapping closed shells. Lofted shoulder sections use transported frames and local relaxation; both LODs preserve the actual seam through export. Eyes, irises, eyebrows and lips now have shallow closed relief geometry embedded in the face, with an integrated nose. No chin strap was added. The backpack harness uses closed ribbons projected onto the actual garment and pack by Blender BVH queries. The prior proportions and animation solver remain unchanged.

Review evidence: baseline `ae8f876`, independent reviewer `agent-b0f96e42`. Candidate 5 required shoulder and harness refinements. Candidate 7 closed topology and face but required harness clearance. Candidate 8 independently closed the shoulder visual gate, topology, face, no chin strap, LOD1 harness, evidence format and Studio-only isolation; requested LOD2 raised pocket clearance. Candidate 9 includes raised pocket/collar surfaces in the final harness projection and denser LOD2 sampling. Independent final verdict: PASS on candidate 9 for the Studio experiment only. R1–R7 closed by cumulative reviews and targeted regression; R8 accepted for the experiment, not production. The reviewer verified both current GLB hashes, reran all six focused tests, inspected the four previously failing LOD2 views and found all 129 LOD1 capture images byte-identical to candidate 8. Minor local faceting around pockets remains cosmetic. The six focused tests passed on candidate 9. Static captures for both LODs and all poses completed, and phase/transition files were generated; the final automated capture run was interrupted during benchmarking by a browser navigation. Evidence in `test-results/infantry-shoulder-face/candidate-8/` and `candidate-9/`. Earlier candidate evidence is kept locally, not committed.

Reproduce with:

```sh
INFANTRY_CAPTURE_DIR=test-results/infantry-shoulder-face/recheck INFANTRY_CLOSEUP_PHASES=1 PLAYWRIGHT_CHANNEL=chrome INFANTRY_BENCHMARK=1 node scripts/capture-blender-infantry.mjs
```

## Geometry and performance

| LOD | Original asset (2 soldiers) | Previous prototype | Current prototype | Target per soldier |       New GLB |
| --- | --------------------------: | -----------------: | ----------------: | -----------------: | ------------: |
| 1   |                       1,360 |              1,940 |             2,972 |                400 | 108,424 bytes |
| 2   |                       4,608 |              4,302 |             5,496 |              1,500 | 184,320 bytes |

12 parts and one material at each LOD. Compared with the immediately preceding prototype, triangle counts increased by 53.2% and 27.8%. Both exceed the original production budget; this is a Studio-only artistic and deformation experiment, not a production replacement.

Actual AnimatedBatch path in an isolated Studio review scene, Chrome headless SwiftShader, 90 moving frames, 15 warmup, no terrain/simulation. One draw call for every case; CPU time includes pose/matrix upload submission and renderer call, not synchronized GPU time. The recorded benchmark.json describes candidate 8, not the last LOD2 strap adjustment; the candidate 9 run was interrupted by browser navigation.

| LOD | Original 16 instances | Blender 16 instances | Original 8 instances (16 soldiers) | Median CPU ms old 16 / new 16 / old 8 |
| --- | --------------------: | -------------------: | ---------------------------------: | ------------------------------------: |
| 1   |      21,760 triangles |               47,552 |                             10,880 |                       0.8 / 0.4 / 0.4 |
| 2   |      73,728 triangles |               82,816 |                             36,864 |                       0.7 / 0.3 / 0.4 |

Extra weight attributes and additional texture fetches increase GPU work; CPU submission time does not establish GPU performance. Prototype remains Studio-only; production map manifest unchanged.

## Acceptance and limitations

Both GLBs exported by Blender MCP workflow and loaded through existing pipeline. Joint target mappings, weight ranges and sums, metadata, grip alignment, finite transforms and transitions tested. Browser test checks actual blend shader compile errors and instanced path for one draw call. Continuous shells resolve obvious knee/elbow separation in reviewed poses, and shoulder boundaries now match exactly in the exported meshes and sampled runtime poses. Linear blending can still crease at deep bends. Face and folds remain stylized. No live-map foot-slide or hardware GPU test, or human artistic signoff.

Tests: 141 unit tests and production build passed on candidate 8; all six focused tests passed on candidate 9. Four browser tests passed on candidate 7; candidate 8 rerun timed out waiting for screenshot download in the Studio test, during concurrent unrelated workspace edits. Prototype gait tests additionally verify shortened link lengths, planted ankle height, coincident joints, grips and transitions. New jacket tests check complete matched armhole boundaries, opposing winding, normals, effective weights and coincidence through sampled runtime poses. No other models or production art assets changed. Repository-wide formatting issues were previously observed and deliberately not touched.
