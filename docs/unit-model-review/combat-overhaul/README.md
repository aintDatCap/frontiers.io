# Animation & combat feedback overhaul — review

Baseline: master `0df10ce`. This is a presentation-only change; the military simulation, damage, statistics and fog-of-war rules are unchanged.

## Per-model review

Both LODs of every listed archetype were regenerated. The links show actual rendered contact sheets (local ignored QA files). Baseline GIFs and sheets are preserved in `before/` from the existing animation review; they are not a fresh four-view baseline capture.

| Model       | Initial issue                                                 | New animation / review                                                                                                                                                                    |
| ----------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Infantry    | Aiming while marching; shoulder intrusion; synchronous firing | Transverse carry, independent arms and grip-driven elbow IK, alternating fire and standing/kneeling pair; original full-weight gait preserved. [Both LODs](after/infantry-review.png)     |
| Militia     | Shared rigid rifle pose                                       | Relaxed carry, aim transition, recoil; cap and palette retained. [Both LODs](after/militia-review.png)                                                                                    |
| Garrison    | Shared rigid rifle pose                                       | Same rig with retained bedroll, stance and equipment. [Both LODs](after/garrison-review.png)                                                                                              |
| Mountain    | Shared rigid rifle pose                                       | Same rig with retained mountain pack and cap. [Both LODs](after/mountain-review.png)                                                                                                      |
| Paratrooper | Shared rigid rifle pose                                       | Same rig with parachute pack and harness. [Both LODs](after/paratrooper-review.png)                                                                                                       |
| Marine      | Shared rigid rifle pose                                       | Same rig with retained uniform and pack. [Both LODs](after/marine-review.png)                                                                                                             |
| Engineer    | Shared rigid rifle pose                                       | Same rig with retained tools and side equipment. [Both LODs](after/engineer-review.png)                                                                                                   |
| Motorized   | Generic combat smoke                                          | Stops, one infantryman exits rear, steps down and walks around to firing position; reversible exit; unarmed truck stays stationary. [Both LODs](after/motorized-review.png)               |
| Mechanized  | Generic combat smoke                                          | Mounted gun and crew, distinct muzzle flash/recoil, one dismounted infantryman using shared rig, reversible deployment. [Both LODs](after/mechanized-review.png)                          |
| Carrier     | Generic combat smoke                                          | 6 s launch: deck aircraft, propeller, acceleration, lift, climb, dissolve and replacement; clear central lane and parked aircraft kept to the side. [Both LODs](after/carrier-review.png) |
| Submarine   | Generic combat smoke                                          | 5 s symbolic torpedo, progressive travel, four staggered bubble meshes and fade. [Both LODs](after/submarine-review.png)                                                                  |

## Captures and iterations

- Historical originals: `../animation/`; local copies of the affected movement/combat GIFs and sheets: `before/<model>-lod<N>-<move|combat>.<gif|png>`.
- New GIFs: `after/<model>-lod<N>-<threeQuarter|map>-<move|combat|enter|exit>.gif`.
- Complete sampled sheets: `after/<model>-lod<N>-<front|side|threeQuarter|map>-<idle|move|combat|enter|exit>.png`.
- Raw frames: `after/frames/<model>-lod<N>/`. [Capture index](capture-index.json): 6,296 real WebGL frames, four views, 22 assets. Each view samples 16 movement, 24 combat (60 naval), 12 entry, 12 exit and one idle frame. Duplicate loop endpoint omitted.
- Live map screenshots: [infantry](live-map/infantry-combat.png), [transport](live-map/transport-combat.png), [naval](live-map/naval-combat.png). Browser fixtures call the real hourly military resolver and assert active effects; not synthetic illustrations.

The initial review revealed shoulder/weapon pose problems and generic smoke. The first implementation exposed overly small airborne detail and occluded dismounts; the aircraft was enlarged and the dismount moved to the visible side with a rear step. Intermediate transition frames exposed detached wheels when interpolating rotation matrices; wheel phase is now integrated around the fixed axle. Final representative panels of all eleven archetypes, both LODs and all four views were opened and visually examined, along with full selected transport and naval sequences and live-map images. Grip contact is also tested numerically across phases. This is representative visual QA, not an exhaustive per-triangle collision proof or manual inspection of every raw frame.

## Runtime design

The shared figure rig keeps the original two-link walking-leg solution at full movement weight. Pose weights interpolate from the current state over 0.72 s (2.1 s for deployment); interrupted transitions retain their current weights. A deterministic per-unit phase and accumulated presentation time are independent of simulation ticks and asset load completion. Visible tracks survive LOD changes. Pausing and reduced motion avoid accumulating animation time. A bounded activity window is derived from the longest active archetype cycle and transition; naval loops can finish at a seam, without permanently running the renderer. The Studio uses the same pose functions.

Rigid parts are merged by asset into one instanced geometry; a per-instance float texture supplies part transforms and dithered opacity in the shader. Effects remain bounded and pooled. Resources are disposed with the layer; the existing triangle/stack caps, candidate visibility filtering and counter fallback remain. No additional WebGL context. The new `unitModelCombatVisuals` diagnostic counts visible dedicated transient parts.

## Performance

Chrome headless, SwiftShader, 1440 × 900. Comparable spot runs on the same laptop, not hardware GPU benchmarks. Raw files: [baseline](benchmark-before.json), [final](benchmark-after.json), [dense baseline](dense-before.json), [dense final](dense-after.json).

| Metric                                       | Before |  After |
| -------------------------------------------- | -----: | -----: |
| Tactical pan FPS                             |   14.3 |   15.2 |
| Tactical pan p95 interval (ms)               |    100 |   83.4 |
| WebGL calls during pan sample                |    850 |    522 |
| Idle draw calls                              |      0 |      0 |
| Dense combat FPS                             |    7.4 |    7.5 |
| Dense combat p95 interval (ms)               |  183.4 |  183.2 |
| Dense combat model draw calls, sampled frame |     20 |      6 |
| Dense combat model triangles, sampled frame  | 95,860 | 96,030 |
| Dense submitted miniatures                   |     22 |     22 |

Dense fixture: 48 formations, 24 resolved infantry battles, 22× zoom. The pre-existing 100,000 triangle budget limits submitted miniatures to 22 in both runs; remaining formations keep their counters. No artificial reduction in miniature count. The short dense run is not a statistical guarantee; it does not cover a dense mixed naval/transport fleet. The preliminary iteration had temporarily reduced capacity; final geometry optimization restores the original submitted count.

## Verification and limits

- 122/122 unit tests and 11/11 browser tests passed.
- Production build succeeded; existing >500 kB chunk warning remains.
- Global Prettier check reports 68 files, including pre-existing formatting in main.ts; touched animation modules and tests pass formatting. The unrelated existing formatting is deliberately not rewritten.
- 70 GLBs validated; repeated generation checked against SHA-256 hashes including the manifest.
- Tests exercise existing gait, finite poses/loop seams, grip contact, wheel centers, interrupted transitions, LOD, reduced motion, budgets, disposal and real combat state changes.
- One dismounted figure per vehicle is a deliberate scale/budget choice. Covered truck passengers are not individually rendered in transport mode. Submarine does not dive; this avoids conflicts with the sea surface. Dismount/reboarding is stylized, including a short dithered fade, not a fully articulated climb. The small naval effects remain subtle at actual map scale.
- Track state is retained while the formation is a map candidate, not indefinitely for units that leave the viewport. No general mesh-collision solver was added. The historical baseline lacks fresh four-view transition captures.

## Reproduction

Run from the repo root, with Chrome installed and Pillow in the Python environment:

```sh
npm run models:generate
npm run build
npm run preview -- --port 4202
# In another terminal:
PLAYWRIGHT_CHANNEL=chrome node scripts/capture-combat-overhaul.mjs http://127.0.0.1:4202
.venv/bin/python scripts/compose-combat-overhaul.py
PLAYWRIGHT_CHANNEL=chrome node scripts/benchmark-unit-models.mjs http://127.0.0.1:4202
# Dense fixture imports TS modules from Vite dev server:
PLAYWRIGHT_CHANNEL=chrome node scripts/benchmark-combat-models.mjs http://127.0.0.1:4201
npm test
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```

Per repository AGENTS.md, visual QA media are kept locally in this directory and ignored by Git; scripts, metadata, benchmark JSON and this report are versioned. The old baseline must be regenerated from the original version if the local copies are lost.
