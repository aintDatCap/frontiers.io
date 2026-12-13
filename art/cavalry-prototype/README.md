# Blender cavalry — Studio-only prototype

Original stylized mounted military miniature. Generic period-inspired bay horse, dark mane and tail, olive uniform, saddle, blanket, girth, bags, bedroll, stirrups, bridle and reins. Historical visual references: [National Army Museum, cavalry roles](https://www.nam.ac.uk/explore/cavalry-roles), [Australian War Memorial, military saddle](https://www.awm.gov.au/collection/C268400) and [mounted equipment](https://collection.awm.gov.au/C158877), [Imperial War Museums, Warwickshire Yeomanry](https://film.iwmcollections.org.uk/record/29379). The diagonal paired gait is informed by [equine locomotion research](https://pmc.ncbi.nlm.nih.gov/articles/PMC11828748/). Not a reconstruction of one regiment, breed or historical engagement. No third-party meshes or textures.

## Use

Run the development server and open `/model-studio.html`. Select **Cavalry**, then **Model source → Blender prototype** or **Compare original / Blender**. Both LODs support idle, movement and combat playback and phase scrubbing. Original remains the default. The optional manifest and uniquely named GLBs are not included in the campaign asset registry; failed prototype loading falls back independently of the original and the other prototypes.

## Modeling and animation

Two editable Blender master scenes are built through the live Blender MCP addon. The sculpt uses an organically fused horse core, independently shaped limbs, carefully fitted tack, separately modeled rider and vertex-painted surfaces. Candidate 3 fits the saddle pad and hollow girth to the actual decimated barrel surface for each LOD. One material and 17 named parts per model; GLB coordinates are grounded, Y-up, +Z-forward with identity transforms. The GLBs contain geometry and custom blend attributes, not baked clips.

The runtime prototype adapter implements a grounded, stylized diagonal trot (0.82 s), independently moving rider and tail, and braced combat with a raised decorative saber (1.5 s). It solves leg IK after blending foot targets rather than mixing incompatible joint matrices. Matching blend rings connect articulated surfaces, and the reins follow the rider's grip. Idle preserves subtle tail movement. No generic muzzle/smoke effects are used for this saber gesture. Reduced motion returns bind matrices. Shared pose and blend dispatch is gated by prototype part names; combat-cue suppression is gated by the unique prototype key. No gameplay, movement-speed or combat rules change.

## Reproduction

From the repository root, with Blender 5.3.1 and the Blender MCP addon running:

```sh
uvx --from mcp-for-blender python art/cavalry-prototype/build_via_mcp.py
blender -b test-results/blender-cavalry/master-library.blend --python art/cavalry-prototype/export.py -- assemble
python art/cavalry-prototype/manifest.py
npx prettier --write public/models/units/cavalry-blender-manifest.json
```

Export from the checked-in master without rebuilding the sculpt:

```sh
blender -b art/cavalry-prototype/cavalry.blend --python art/cavalry-prototype/export.py
```

Re-export from the master in an isolated output directory produced both GLBs byte-identically on this machine. Original and prototype SHA-256 values are recorded in `provenance.json`.

## Cost and scope

| Asset               | LOD1 triangles | LOD2 triangles |
| ------------------- | -------------: | -------------: |
| Procedural original |           1480 |           3588 |
| Candidate 1         |           2028 |           3400 |
| Candidate 2         |           2356 |           3760 |
| Candidate 3         |           2360 |           3764 |

Final GLBs: 145,056 / 205,112 bytes (original 61,880 / 128,536). The final LODs retain articulated leg connections, rider, saddle, stirrups, reins and distinct silhouette. LOD1 remains 59.5% above the original triangle count; LOD2 is 4.9% above. This is a deliberate Studio-only quality tradeoff, not compliance with a campaign geometry budget. A production rollout would require simplification, particularly LOD1, and dense in-map GPU profiling.

The actual isolated rigid-batch benchmark (`benchmark.json`) used Chrome/SwiftShader, 1440×900, 16 instances, 90 measured frames and 15 warmup frames. All four variants submit one draw call. Old/new median CPU submission is 0.3/0.3 ms for LOD1 and 0.2/0.3 ms for LOD2; p95 is 0.5/0.7 and 0.4/0.5 ms. Geometry buffer bytes increase from 51,520 to 161,528 (LOD1) and 124,168 to 235,680 (LOD2). These measurements are not physical GPU timing, FPS or proof of production readiness.

## Validation and evidence

```sh
CAVALRY_CAPTURE_DIR=test-results/blender-cavalry/candidate-3 CAVALRY_BENCHMARK=1 PLAYWRIGHT_CHANNEL=chrome node scripts/capture-blender-cavalry.mjs
npx tsx --test tests/cavalry-blender.test.ts
PLAYWRIGHT_CHANNEL=chrome npx playwright test tests/browser/cavalry-blender.spec.ts tests/browser/infantry-blender.spec.ts tests/browser/light-tank-blender.spec.ts tests/browser/unit-models.spec.ts --workers=1
npm test
npm run build
```

Actual rendered PNGs in the ignored capture directory include seven static angles, original/new views, native map-scale views, 17-phase sheets in four angles for each pose and each LOD, opposite-side sheets, six directed pose transitions, peak combat, move-contact and A/B Studio captures. Candidate 1 and 2 evidence is retained locally. Numerical GLB tests check finite geometry, normals, indices, blend weights, articulated ring continuity, hoof contact, diagonal pairs, link lengths, loop endpoints, interrupted transitions, disabled-motion identity, rein attachment and saber clearance. Browser tests exercise real playback, pause/resume, LOD switching while moving, A/B, optional asset fallback, benchmark, and existing infantry, tank and map behavior.

Final revision: all 147 unit tests and nine targeted browser tests passed; build passed with the existing large-chunk warning. Repository-wide Prettier reported 37 unrelated files, not reformatted.

## Independent review ledger

Read-only persistent reviewer inspected the actual rendered GLBs. Candidate 1 CHANGES REQUIRED: reins, stirrups, saddle pad and girth, shoulder and boot connections, face and technical evidence. Candidate 2 CHANGES REQUIRED solely for the pad intersecting the horse and the girth tab below the belly; reins, stirrups, rider joints and face findings closed. Candidate 3 uses a barrel-fitted pad with shortened side profile and a conforming hollow girth. The final review and scope receipts are recorded below.

**Final reviewer verdict: FINAL PASS — APPROVED exact frozen Candidate 3 for experimental Model Studio only. A1–A10 all CLOSED/PASS.** Independent visual review closed F1–F5; final technical gates were closed on the implementer receipts above. No required edits or blockers within Studio scope. Production adoption remains outside the approval.
