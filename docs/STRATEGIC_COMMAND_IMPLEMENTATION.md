# Strategic Command — implementation and verification

Baseline: Foundations `0dd5b15`, redesign brief `ada8077`; artwork correction
`3dff1ce`. This report describes the implemented code, not a declaration that
every item in STRATEGIC_COMMAND.md has been accepted. Five subagents were used
in total; the parent integrated the work and reviewed the actual screenshots.

## Architecture and subtraction

Local UI repair would have retained conflicting ownership budgets and arbitrary
stock targets. A single general allocation optimizer would have required an
unproven execution model. The implementation uses bounded, deterministic
domain planners and the existing synchronous World, with physical settlement
and validation at their existing boundaries.

| Area                                   | Implementation                                                                                                                                                                                                                        |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navigation, interaction, menu, credits | `main.ts`, `ui-shell.ts`, `style.css`, `custom-ui.ts`: seven areas, persistent map, search, map country selection, modal pause stack, scroll/draft state.                                                                             |
| Research                               | `research-system.ts`, `industry-ui.ts`, `ui-research-graph.ts`: one portfolio, national ownership share, investment, domain priorities, prerequisites, shared work and funding, design and adoption policy.                           |
| Industry / needs                       | `industrial-ai.ts`, `equipment.ts`, `industry-ui.ts`, `industry-workflows.ts`: shared demand, 30-day estimate, four production goals, manual/assisted/automatic modes, stale plan rejection, locks and individual or full acceptance. |
| Recruitment                            | `economy.ts`, `types.ts`, `main.ts`: batch formation orders, priority, real reserved personnel and deployment province.                                                                                                               |
| Resources / trade                      | `industrial-core.ts`, `industry-types.ts`, `strategy.ts`: national reserve policy, smoothed gross demand, stock vs daily energy, independent trade authorization and route-constrained proposals.                                     |
| Persistence                            | `game.ts`, `validation.ts`, `saves.ts`: schema v5 and separate browser slot; no old save deletion or parallel legacy simulation.                                                                                                      |
| Formatting and artwork                 | `ui-format.ts`, `ui-assets.ts`, `ui-art-manifest.json`, `public/assets/ui/`: shared format helpers and semantic art lookup.                                                                                                           |

Retired mechanisms include separate public/industrial research start and funding
actions, institute/program assembly, discipline allocation weights, arbitrary
material reserve inputs and per-line `stockTarget`. Explicit fixed-order
quantities remain meaningful player orders. The world still owns personnel,
equipment, sites, transport and research phase costs. Public/private work is
a partition of the same executed work, not an additional budget.

Gameplay defaults: reserve policies 7/30/90/180 days; research public share
SOV 100%, USA 20%, GER 45%, other nations 50%; trade separate from production
automation (manual for player, automatic for AI), forecasts are estimates
based on current constraints and settled output, not guarantees. Formation
batch orders allow 1–100 units with low/normal/high queue priority. Advanced leadership allocations validate a total of 100%, and four civilian presets use the same underlying policy weights. Research displays the complementary private share immediately.

## Original 2D illustrations

All 80 runtime illustrations are original LLM-authored SVG path/shape artwork:
12 resources, 36 equipment, 10 navigation, 15 industry, 7 research. They use a
shared painted palette, simplified recognizable features, transparent
backgrounds and subject-specific aspect ratios. Equipment profile/plan views
use up to 124×64 CSS px (96×52 narrow); HUD 24 px, resource ledger 32 px,
industry 48 px, research 32 px. No 3D model, raster source, web image, trace,
or screenshot is used to create runtime art. Existing nation flags remain
separate, with neutral fallback; they are not historically certified.

- `npm run ui:illustrations` recreates original SVGs and fits vector bounds.
- `npm run ui:review` creates labeled/unlabeled contact sheets and bounds
  evidence under ignored `test-results/strategic-command/2d-art/`.
- Canonical manifest `src/ui-art-manifest.json` records dimensions, source,
  recipe, origin, license, semantic variant and fallback.
- `tests/ui-art.test.ts` checks actual runtime catalog coverage, unique local
  files, provenance and absence of raster/3D/remote dependencies.
- Previous 53 model-rendered WebP assets and dedicated icon baking scripts
  have been removed. The map GLBs, Model Studio and existing 3D visual QA
  scripts remain unchanged.

The parent inspected unlabelled sheets at actual CSS sizes, fixed five
cropping issues and refined aircraft, ships and cavalry. Final bounds check:
80 assets, zero clipped and zero undersized, approximately 89% dominant-axis
occupancy with a conservative stroke margin. Visual distinction is an
assistant assessment, not a blinded human recognition study. Adjacent ship
and armor subclasses naturally have related silhouettes.

## Verification

The full map contains 25,948 provinces, 72 nations and initially 335 units.
The 90-day benchmark verifies daily nonnegative resources, balanced flows,
capacity ceilings, integer gear, non-stockable energy, and exact save/load
round trip. Two runs of each scenario produced identical state hashes:

| Scenario                                                              | Mean day ms (runs) | p95 day ms (runs) | Save bytes |
| --------------------------------------------------------------------- | -----------------: | ----------------: | ---------: |
| Peace                                                                 |    205.37 / 209.56 |   285.46 / 319.22 | 21,215,310 |
| Stress: war, embargo, coal shortage, industrial damage and occupation |    306.02 / 308.12 |   493.59 / 465.23 | 21,217,704 |

Peace hash: `f87a0bb36bc4f7edd6d9436891b77c42b1242b2a0141f4aab0331a4e99b4c979`.
Stress hash: `17b6c9ee68f17e7cb0a131f4ead23e95f394813531dc8d046c1444dd0b741e1c`.
Concurrent QA processes affected wall-clock timings, so these numbers establish
bounded measured cost and deterministic replay, not an isolated performance gain.
A 10-day profile measured approximately 287 ms mean and 491 ms p95 per day, versus the initial 225 ms mean and 373 ms p95. This remaining regression is not accepted as a performance improvement. Runtime route indexes and staggered weekly import reviews reduced the intermediate 1811 ms p95.

An obsolete `province.ic` reference in the stress script was replaced by the
authoritative site damage command rather than relaxing save validation.

Unit suite: 135 passed, zero failed; full Playwright suite: 16 passed, zero failed; TypeScript/Vite build passed. All changed Prettier-supported files pass formatting; the global check still reports 38 pre-existing warnings in unchanged files. Vite retains
a bundle size advisory. Browser screenshots cover 26 states per viewport at
1280×720, 1920×1080, 2560×1080 and 580×800 (104 captures), plus a narrow-screen 18 px text check. Actual screenshots
and contact sheets remain ignored. Browser checks cover art load, panel
overflow, map picker, menu, credits and assisted preview, along with existing
map/miniature/combat and persistence tests. The narrow viewport check also verifies root, workspace and menu bounds, not only individual panels.

The unchanged map benchmark at 1440×900, using Chrome/SwiftShader, recorded 60.1 FPS idle (16.7 ms p95, zero draws) and 18.9 FPS while panning at zoom 3.857 (66.7 ms p95, 512 px range). This is a software-rendered measurement without a comparable baseline, not a hardware performance claim.

Local QA evidence: `test-results/strategic-command/`, including `browser-verified.log`, `unit-final.log`, `build-final.log`, `map-benchmark.log`, `verified-*.log` and `2d-art/`.

## Remaining acceptance gaps

The implementation deliberately does not claim complete acceptance of the
larger specification. Remaining work includes a dated force-planning goal
with explicit theater demand, full revision-keyed demand projection caching,
complete audit of every legacy numeric control and country action, campaign
reload persistence for all view drafts/favorites, a historical flag audit and
a human recognition study. Forecasts are constrained estimates, not a
guarantee of exact future production; full forecast-vs-settlement calibration
is not established. No performance
gain or historical precision is claimed. Existing military behavior and
geometry were preserved; this is not a new realism or map-generation pass.
