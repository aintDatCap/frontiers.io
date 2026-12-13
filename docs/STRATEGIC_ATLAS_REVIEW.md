# Strategic Atlas delivery ledger

Base revision: `4e7dfb4bf36f89e318e7431a8b00b42015d5fd45`.
Implementation uses the existing 25,948-region geography, 3,600 × 1,500 raster,
DEM and river source without changing simulation, save format, or map identity.

**Acceptance status: independent visual and code PASS; exact-source runtime and performance gates PASS.**

## Art and independent review

Independent roles were reserved before production: visual reviewer
`agent-d59f76bb` and code reviewer `agent-05e3c45c` (read-only
deep-refactoring skill and applicable repository skills). Parent owns all
integrated edits. No reviewer modified candidate sources.

| Gate         | Candidate                                                                                               | Verdict / evidence                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Baseline     | Original renderer, 4e7dfb4                                                                              | Visual review of actual world, Berlin 4/8/48× and terrain; changes required |
| Prototype 1  | Six Blender MCP meshes, Alps/North Sea/Mediterranean × two styles                                       | Changes required, P1–P6                                                     |
| Prototype 2  | Refined sculpted/ restrained GLBs and editable master, 40 native captures                               | PASS for sculpted rule set, P1–P6 closed; not an integration approval       |
| Integrated 1 | Whole-world indexed atlas, initial material and overlay                                                 | Changes required (visual + code)                                            |
| Integrated 2 | Flat-water constraints, exact river drape, cancellation, manifest integrity, label collision mitigation | Code PASS, R1–R7 closed; visual re-review required                          |
| Integrated 3 | Restore lightweight global native strategic lines after measured regression                             | Targeted code PASS; visual I5/I6 changes required                           |
| Integrated 4 | Formation counts placed after model bounds; occupation badge repositioned                               | Targeted code PASS; I5/I6 closed; visual I7 changes required                |
| Integrated 5 | Selected city priority and alternate anchors with counter-only mode                                     | Independent visual and code PASS on exact integrated candidate              |

Round 2 prototype correction: higher sculpted relief, restrained base paint,
clearer categorized coastline and neighboring color contrast, more comparable
views. Approved Alps sculpted GLB fingerprint:
`11f0c36f7a2e7e98624523effc1d54f74dfd6aa54f33bc3d7355eba46f3d4ae1`.
Retain the six actual exports and editable Blender master in
[art/strategic-atlas](../art/strategic-atlas/README.md).

Integrated manifest SHA256:
`ff251faafd5fede04d9547ab6e689779bedf3e9a34faa4f34f8d1f444058c4fd`.
Exact generation repeated byte-for-byte, including the coast bitset and manifest
sidecar. Capture and raw output directories are ignored, never committed:
`test-results/atlas-review/round1`, `round2`, `integrated-r1`,
`integrated-r2`, and `test-results/strategic-atlas/world-r2`.

## Integrated finding dispositions

| Finding                       | Fix and independent evidence                                                                                                                                                                                                                          |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1 Raised water / naval pivot | Per-LOD wet-quad support bitset, zeroing actual shared edge samples; naval and port alignment. Reviewer sampled 618,080 water centers per LOD plus all 3,917 sea centroids; none raised.                                                              |
| R2 Floating/buried rivers     | Clip ribbons to each active mesh triangle; same categorical lookup clips sea fragments. Independent source-river probe: 111,381 operational and 131,249 tactical candidate triangles before runtime culling; max planar error below 7e-8 world units. |
| R3 Late initialization race   | Abort existing fetch on destroy, no host-wide canvas deletion, check disposed and abort before allocating GL.                                                                                                                                         |
| R4 Asset integrity            | SHA256 sidecar checked before manifest parse; compressed asset checks, bounded decompression and canonical identity checks; per-chunk fingerprints independently checked offline.                                                                     |
| R5 Categorical oracle         | Samples include index-zero cells, more than 700,000 subcell checks against shared-edge picker. Quantization is 0.05 map units (2.4 CSS px at 48×); raw nearest strategic cells avoid unnecessary detail.                                              |
| R6 Cache                      | LRU cap 72 entries / 32 MiB for inactive working set, soft for pinned visible set. Report geometry bytes separately from textures and fixed source buffers.                                                                                           |
| R7 Tilt/overlay               | Refresh when conservative projected displacement exceeds 1 CSS px. City label bounds reserve counters and miniatures.                                                                                                                                 |

The round-2 code reviewer explicitly passed all R1–R7. The round-3 change
affects strategic stroke rendering only. The same code reviewer rechecked exact
source SHA256 `9e386c580f603c0c44996ffd25a4e3fc17bd96a2d6a2b7cc25855cdc3ba0180f`
and explicitly passed the scoped delta; other core fingerprints unchanged.

Visual integration rounds identified camera centering, river drape, city-label collisions and coverage gaps (I1–I4), then missing stack totals and occupation badges hidden by models (I5/I6). The final overlay reserves model/counter bounds before placing mandatory stack totals and relocates occupation marks with contrasting backing where a formation is present. The same code reviewer passed the round-4 scoped changes at `src/map.ts` SHA256 `f8d7d417f27454d4070b550f84fe4c1b15e7008062a712387b702394c53fb301`. Approximate collision boxes and crowded edge cases remain best-effort; counters are never silently suppressed.

I7: selected-city names could disappear in counter-only view. Draw the selected city before neighboring labels, try four bounded alternate anchors for selected or stacked cities, and retain a mandatory selected label fallback. Both independent reviewers explicitly passed exact `src/map.ts` SHA256 `a1fa55363b983b4957b82af3bdea223d79c5c3be95fb71c3261f74f5adf1cc3e`, with unchanged manifest. Fresh native captures of Berlin and Tokyo with and without miniatures, and Berlin at 4×, show names plus formation totals. All visual findings AT-01–05, P1–P6, I1–I7 closed. Evidence: `test-results/atlas-review/integrated-final` and `integrated-i7`; actual Chrome/SwiftShader game and fixture, no page/shader errors or fallback. Forest, snow, occupied Paris, air and naval anchoring were independently inspected. DPR2 world passed; optional DPR2 transition run timed out (DPR1 transitions passed). Minor crowding and approximate placement in very dense/edge situations remain nonblocking.

## Geometry and asset budgets

| LOD         | Total triangles | Ceiling |
| ----------- | --------------: | ------: |
| Strategic   |          12,000 |  12,000 |
| Operational |         107,900 | 108,000 |
| Tactical    |         431,950 | 432,000 |

240 adaptive chunks, 720 LOD recipes. Runtime compressed data and manifest
total 1,729,620 bytes (five binary files, manifest and sidecar).
Sea is matte #58798C; political blending uses linear color with 90% → 75%
→ 65% weight, thematic fills remain exact. The strategic pass uses native
one-pixel borders rather than globally triangulated wide strokes; regional
national/province and selection lines remain wider and hierarchical.

## Reproduction and verification

Run from repository root:

```sh
npm run map:atlas
npm run map:atlas -- test-results/strategic-atlas/repro-r2
diff -qr public/atlas test-results/strategic-atlas/repro-r2
npm test
npm run build
npm run format:check
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
PLAYWRIGHT_CHANNEL=chrome node scripts/capture-atlas-world.mjs
MAP_BENCHMARK_RUNS=2 MAP_BENCHMARK_MS=1500 PLAYWRIGHT_CHANNEL=chrome node scripts/benchmark-map.mjs
```

Initial integrated 151/151 unit and 22/22 browser checks passed. Revised
candidate 153/153 unit tests and build passed, including seven atlas tests:
720 meshes and hashes, shared edges/normals, exact tilted ray, categorical
agreement, sea-plane invariants, ribbon coplanarity and source integrity.
44 new native captures produced no shader or page errors, including the
1944 occupation scenario, all map modes and four responsive sizes.
Round 3 full browser suite: 25/25 passed, including three new browser cases. Second full suite passed 25/25 across the I7 correction; exact-source unit/build verification passed (153/153 and production build). Exact approved-source full browser suite passed 25/25 (2.6 minutes). Initial format check had 37
pre-existing warnings; unrelated formatting is not in this scope.

## Performance

Baseline: archived exact base, Germany 1936, 1440 × 900, same Chrome/
SwiftShader driver, two runs per level, 1500 ms measurement window.
Round 2 median movement times in ms (median of two run medians):

| Zoom      | Baseline | Round 2 | Round 3 | Change vs baseline |
| --------- | -------: | ------: | ------: | -----------------: |
| World fit |     33.3 |   200.0 |    33.3 |               0.0% |
| 2.5×      |     50.0 |  133.25 |    41.7 |             -16.6% |
| 4×        |    116.6 |   108.3 |    83.4 |             -28.5% |
| 8×        |    133.3 |  133.35 |   116.6 |             -12.5% |
| 12×       |    100.0 |   100.0 |   91.65 |              -8.3% |
| 20×       |   108.35 |  100.05 |   83.35 |             -23.1% |
| 48×       |     83.3 |    75.0 |    66.6 |             -20.0% |

Round 2 failed the strategic performance gate despite zero idle draws at
every level. Global tessellated borders were replaced with native cached
pixel lines. Round 3 passes the 10% median gate at every measured level,
zero idle draws, no browser/GL errors, load 2,869 ms vs 3,712 ms baseline.
Round-3 moving p95 pairs in ms: 33.4/33.4, 50.1/50.1, 133.4/100.1,
166.7/133.3, 100/133.3, 100/100, 66.8/66.7. Raw evidence in
`test-results/strategic-atlas/candidate-benchmark-r3.json` and
`baseline/benchmark-all-v2.json`. Both runs used the identical benchmark script.
One-native-pixel strategic frontier width is a reviewed exception to the
initial 1.5–2.5 CSS-pixel target; wider local borders remain unchanged. World fit cannot
translate (pan range zero); it measures attempted movement rendering.
SwiftShader software timing is not physical GPU timing.

Round 4 repeats the identical benchmark after I5/I6.

| Zoom      | Baseline median ms | Final median ms | Change | Final p95 ms (two runs) |
| --------- | -----------------: | --------------: | -----: | ----------------------- |
| World fit |               33.3 |            33.3 |   0.0% | 50 / 49.9               |
| 2.5×      |               50.0 |            50.0 |   0.0% | 66.7 / 50.1             |
| 4×        |              116.6 |           91.65 | -21.4% | 116.7 / 100.1           |
| 8×        |              133.3 |          116.65 | -12.5% | 166.6 / 133.4           |
| 12×       |              100.0 |            83.3 | -16.7% | 100 / 100               |
| 20×       |             108.35 |           116.6 |  +7.6% | 133.4 / 200             |
| 48×       |               83.3 |            66.6 | -20.0% | 66.8 / 66.7             |

All measured medians within the 10% gate, zero idle draws, no page/GL errors, load 3,299 ms. The 20× p95 shows run variability; not a physical GPU claim. Raw result: `test-results/strategic-atlas/candidate-benchmark-r4.json`.

Final acceptance requires independent visual and code verdicts and all required verification; the round-5 results below close those gates.

Round 5, after the selected-city placement fix, uses the exact candidate approved by both reviewers.

| Zoom      | Baseline median ms | Approved median ms | Change | Approved p95 ms (two runs) |
| --------- | -----------------: | -----------------: | -----: | -------------------------- |
| World fit |               33.3 |               33.3 |   0.0% | 50 / 50                    |
| 2.5×      |               50.0 |               50.0 |   0.0% | 50.1 / 66.7                |
| 4×        |              116.6 |             108.35 |  -7.1% | 149.9 / 116.7              |
| 8×        |              133.3 |             133.45 |  +0.1% | 150.1 / 150.1              |
| 12×       |              100.0 |              100.0 |   0.0% | 116.7 / 116.7              |
| 20×       |             108.35 |              116.6 |  +7.6% | 133.3 / 116.7              |
| 48×       |               83.3 |               75.0 | -10.0% | 83.4 / 83.4                |

Performance gate PASS: all median movement times within 10%, zero idle draws in all 14 cases, load 3,213 ms, no page/GL errors, same Chrome/SwiftShader settings. Raw result: `test-results/strategic-atlas/candidate-benchmark-r5.json`. Global Prettier check retains 34 pre-existing warnings vs 37 at baseline, no new file warnings. Vite build retains nonblocking bundle-size warning.

Sampled maxima across the 14 final benchmark snapshots: 22,000 submitted terrain triangles (baseline 96,800), 8,060 separate river triangles, 28 terrain draw calls, 28 active / 43 resident chunks, 2,556,012 resident geometry bytes, 65 renderer geometries, 11 textures, 81,446 model triangles and five model draw calls (model counts unchanged from baseline). Sampled CPU map submission diagnostic maximum 292.1 ms includes synchronous update/upload and is not GPU timing; baseline lacks this diagnostic. Zero cache evictions on this short camera path do not imply unbounded residency. Full per-run counts are in raw JSON; unavailable baseline diagnostics are not treated as zero measurements.
