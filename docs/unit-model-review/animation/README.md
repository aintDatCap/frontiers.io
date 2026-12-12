# Miniature animation review

> Visual QA media are local, ignored artifacts, not versioned files. Existing captures may be retained locally; links to them require the corresponding local captures. Use the reproduction commands to regenerate available views; historical baselines require the original model version.

Movement and combat use the same pose functions in the studio and live map. Each of the 70 assets has a movement and combat contact sheet and looping GIF, sampled at 16 uniformly spaced phases (the duplicate end frame is omitted). The preview is in-place: map units represent province stacks, not physically travelling soldiers.

## Examples

| Asset           | Movement                        | Combat                            |
| --------------- | ------------------------------- | --------------------------------- |
| Infantry LOD 2  | [Loop](infantry-lod2-move.gif)  | [Loop](infantry-lod2-combat.gif)  |
| Infantry LOD 1  | [Loop](infantry-lod1-move.gif)  | [Loop](infantry-lod1-combat.gif)  |
| Cavalry LOD 2   | [Loop](cavalry-lod2-move.gif)   | [Loop](cavalry-lod2-combat.gif)   |
| Artillery LOD 2 | [Loop](artillery-lod2-move.gif) | [Loop](artillery-lod2-combat.gif) |
| Fighter LOD 2   | [Loop](fighter-lod2-move.gif)   | [Loop](fighter-lod2-combat.gif)   |
| Destroyer LOD 2 | [Loop](destroyer-lod2-move.gif) | [Loop](destroyer-lod2-combat.gif) |

[Live battle screenshot](actual-combat.png) from the browser integration test (not a studio mock).

## Implementation

- Infantry uses two-link leg IK, a 60% stance phase, smooth swing, foot pitch and reach-limited hip height. The paired figures share part batches and alternate their gait. Cavalry uses a staggered four-leg gait.
- Ground combat stops marching and braces the legs; weapons recoil independently where applicable. Aircraft bank and ships roll. Exported anchors follow their actual animated model parts and drive pooled flash/smoke shaders. Unarmed or support silhouettes use a nearby disturbance rather than fictional muzzle fire.
- The map presents actual land-front participants and resolved hostile air/naval operations. Operation cues are transient presentation data, not saved simulation state; damage and combat resolution are unchanged. The map uses an accumulating animation clock and a bounded 1.8 s activity window. Effects can still be disabled.
- The loops are stylized miniature animations, not motion capture. No ballistic simulation, ship sinking or individual casualty animation is introduced. Tread belts remain fixed; sprockets rotate. At idle the clock is suspended rather than rendering continuously.

## Reproduction

Start the development server and run:

```sh
npm run models:generate
PLAYWRIGHT_CHANNEL=chrome node scripts/capture-animation-review.mjs http://127.0.0.1:4201
python scripts/compose-animation-review.py # Pillow required
npm test
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
npm run build
```

The capture script writes 2,240 raw frames to the ignored `test-results/animation-frames` directory. Unit tests check finite transforms, loop seams, reduced motion, anchor validity, infantry joint lengths and ground contact. Browser tests check real combat activation, removal, effects toggle and map budgets. Visual inspection is representative, not a frame-by-frame human review of all 2,240 frames.

## Validation result

119 unit tests and 9 browser tests passed; production build succeeded (existing chunk-size warning). Repeated generation produced identical hashes for all 70 GLBs. The SwiftShader benchmark at tactical zoom showed 13 visible stacks, 57,594 model triangles, 14 draw calls, 15.8 FPS during pan and zero idle draws. The prior polishing run had 53,106 triangles, 10 draw calls and 15.9 FPS. This is a software-renderer spot check, not a physical GPU measurement or worst-case combat benchmark; GIF generation overlapped with the benchmark. See [raw results](benchmark.json).
