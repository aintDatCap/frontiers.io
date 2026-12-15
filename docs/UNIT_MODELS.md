# Military Miniatures — unit art and rendering specification

**Status:** implemented baseline; see implementation and animation results below. This is the implementation and acceptance contract for the frontiers.io military miniature system. Read root [AGENTS.md](../AGENTS.md), [MAP.md](MAP.md), [MANPOWER.md](MANPOWER.md), and [STRATEGIC_COMMAND.md](STRATEGIC_COMMAND.md) and [ART_BIBLE.md](ART_BIBLE.md). Inspect current HEAD; the economy and simulation may be changing independently.

## 1. Goals and art direction

Make units feel physically present on the map without losing the readability or performance of a grand strategy game. All land, air, naval and headquarters formations must have an appropriate 3D representation at sufficiently close zoom. Preserve NATO-style counters, the current terrain, map LOD, fog of war, orders and simulation. The result is not a tactical combat simulator: a miniature represents a formation or stack, not individual personnel or equipment counts.

### Style exploration and chosen direction

| Direction                 | Visual character                                                          | Trade-off                                             |
| ------------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------- |
| A. Artistic low poly      | Bold silhouettes, deliberate facets, matte colors                         | Easy to generate, but too cartoonish if pushed far    |
| B. Wargame miniature      | Painted military shapes, slightly emphasized proportions, contact shadows | Readable, coherent and feasible procedurally          |
| C. Stylized semi-realism  | Chamfered armor, shaped surfaces, subtle wear, painted details            | Richer vehicles and aircraft, harder organic modeling |
| D. Operations-room pieces | Monochrome metal or wood-like silhouettes                                 | Elegant fallback/reference, less immersive            |

The required default is **B + C: Military Miniatures**, without toy-like plinths. A and D inform silhouettes and optional presentation studies; do not implement four separate complete asset packs. Build original WWII-era inspired shapes, not copies of commercial assets or a promise of exact historical replicas. Use desaturated olive (#6c755d), steel (#696e70), sand (#b5a17c), field gray (#797b69), charcoal (#393f45), earth (#836b50), with appropriate skin, cloth, rubber and glass tones. Use controlled contrast, bevels, hand-painted-style vertex colors/texture shading, restrained wear, subtle contact shadows and consistent light direction. No neon, exaggerated saturation, chunky cartoon heads, randomly scattered props, glossy toy plastic, heavy black outlines or basettes. Avoid full national-color recoloring: use small badges, flag colors or neutral insignia on the counter; distinguish allegiance through UI as well as color. No need for politically charged historical symbols.

Inspect at actual map-camera angles and projected sizes, not just close-up studio views. Prefer an unmistakable silhouette over a small detail nobody can see. Keep map exaggeration intentional: tank and ship dimensions relative to terrain are symbolic; use a consistent screen-space size policy, not literal geographical scale.

## 2. Scope and model catalog

The earlier 23-model proposal was a starting point. The current BRIGADES catalog in src/command/military.ts has 31 IDs. Require 32 base visual archetypes below (separate light and heavy cruiser silhouettes; generic cruiser remains usable). Each archetype must have an operative and tactical model, genuinely different geometry/detail, plus an appropriate counter representation. Shared parametrized generators are encouraged; an identical mesh merely recolored does not count as a distinct archetype when silhouette differences are specified. New simulation types found at implementation time must also be covered via an explicit compatible mapping. Do not introduce new combat unit types merely to display an art asset.

| Archetype ID     | Current brigade ID or mapping                     | Recognizable silhouette                                                   |
| ---------------- | ------------------------------------------------- | ------------------------------------------------------------------------- |
| infantry         | infantry                                          | Two or three soldiers, helmet, jacket, rifle carried low, backpack, boots |
| militia          | militia                                           | One or two lightly equipped figures, simpler uniform                      |
| garrison         | garrison                                          | Guard figure, helmet and kit, restrained defensive posture                |
| mountain         | mountain                                          | Mountain troops, larger packs and appropriate clothing                    |
| paratrooper      | paratrooper                                       | Compact airborne kit, distinctive helmet/harness                          |
| marine           | marine                                            | Naval infantry kit and silhouette                                         |
| engineer         | engineer                                          | Utility gear and tools, recognizable support figure                       |
| cavalry          | cavalry                                           | Horse and mounted rider, not a soldier with a horse icon                  |
| motorized        | motorized                                         | Cargo truck, rounded cab, hood, covered/open bed                          |
| mechanized       | mechanized                                        | Half-track, wheels plus tracks, sloped body                               |
| light_armor      | light_armor                                       | Compact hull and small turret                                             |
| medium_armor     | armor                                             | Angled hull, tracks, turret, hatches, road wheels                         |
| heavy_armor      | heavy_armor                                       | Broader hull, bulkier turret and armor                                    |
| artillery        | artillery                                         | Field gun, wheels, carriage and trail                                     |
| anti_tank        | anti_tank                                         | Lower-profile gun and shield                                              |
| anti_air         | anti_air                                          | Elevated mount and distinctive gun carriage                               |
| rocket_artillery | rocket_artillery                                  | Recognizable stylized launcher rack on carriage/vehicle                   |
| tank_destroyer   | tank_destroyer                                    | Low casemate or turretless armored silhouette                             |
| fighter          | fighter                                           | Single-engine fighter, tapered wing, tail, canopy                         |
| cas              | cas                                               | Ground-attack aircraft, visibly different wing/fuselage profile           |
| tactical_bomber  | bomber                                            | Twin-engine medium bomber, broad fuselage                                 |
| strategic_bomber | strategic_bomber                                  | Four-engine heavy bomber, long wings                                      |
| naval_bomber     | naval_bomber                                      | Maritime aircraft with identifiable twin-engine/wing profile              |
| transport_plane  | transport_plane                                   | Transport fuselage, cargo profile, broad wings                            |
| destroyer        | destroyer                                         | Long narrow hull, small turrets, funnels                                  |
| light_cruiser    | cruiser (generic default)                         | Medium hull, multiple turrets, bridge and funnels                         |
| heavy_cruiser    | explicit heavy cruiser/equipment data, if present | Larger superstructure and turret profile, available in studio regardless  |
| battleship       | battleship                                        | Large armored hull, main turrets, layered superstructure                  |
| carrier          | carrier                                           | Full flight deck, island, deck markings                                   |
| submarine        | submarine                                         | Low rounded hull, conning tower, deck detail                              |
| transport_ship   | transport_ship                                    | Merchant hull, bridge, holds and cargo gear                               |
| hq               | hq                                                | Command/radio truck or staff vehicle, antenna, HQ marker                  |

### Variations and identity

Required initial variants: original generic palette plus national palettes for GER, SOV, USA, ENG, FRA, ITA and JAP (fallback for all other tags). At least three distinct medium tank silhouette presets inspired by typical German, Soviet and US wartime designs, with both LODs; choose by known equipped model first, otherwise national generic preset. Do not assert that a specific historical tank exists in a formation without simulation evidence. National uniforms and palette adjustments should be coherent, not exact country-wide historical claims. Additional technology-era and nation-specific aircraft/ship/vehicle geometries can be extended through a registry; additional exhaustive historical variants are future work, not a prerequisite for the initial full system. Where equipment model IDs already exist in HEAD, map supported families/model IDs explicitly and use the generic family when no exact art exists. Never invent equipment, consume resources, or alter combat statistics for visual purposes.

## 3. Unit LOD and state

Unit LOD is distinct from terrain LOD (strategic <4×, operative 4–12×, tactical ≥12×). Keep existing province border fade 8–14× and maximum zoom 48×.

| Unit level | Default zoom | Representation                                             |
| ---------- | ------------ | ---------------------------------------------------------- |
| LOD 0      | Below 8×     | Existing counters only, current strategic aggregation      |
| LOD 1      | 8–20×        | Simplified 3D model plus compact counter                   |
| LOD 2      | From 20×     | Detailed miniature plus compact counter, selective effects |

Use modest hysteresis or a short fade around thresholds to prevent flicker, without rendering two complete catalogs concurrently. Default thresholds are tunable in a centralized config. Keep a working persistent **Counters only / Miniatures + counters** setting, and an animations/effects toggle or reduced-motion mode. Counters-only preserves all existing functionality. Do not create a third continuously rendering WebGL context on the map.

Stacking: one representative miniature per visible province stack, with the selected unit taking precedence, then deterministic domain/composition-based selection from actual units/brigades. Distinguish air/naval/land in counter and tooltip, expose mixed-stack composition and support selection of each unit through existing UI; never count a group as one real unit. For a selected mixed stack, show its selected formation's archetype without permanently replacing others. Handle dead/empty/unknown units safely, do not draw invisible enemy units, and never leak hidden composition through asset preloading, badges, effects or diagnostics. Unknown types have a documented domain fallback and counter.

Placement: map XY to Three world (x, -y, height), account for actual terrain LOD heightAt and camera tilt, with correct projection for counter anchor/picking. Land stays on ground, air hovers with a small soft shadow, ships sit at waterline or at a valid port anchor (do not place ships on mountains). Keep strategic province selection and right-click orders authoritative; unit selection must work through the existing map interaction and compact counter. A click on a visible miniature should resolve the correct province/formation through explicit screen hit regions or controlled raycasting; the overlay must not steal unrelated clicks. Avoid overlap with label/selection; clamp projected size (initial targets roughly 20–36 px at operative scale and 36–64 px at tactical scale, adjusted after screenshot tests). Keep models clear of important adjacent counters.

### Animation and feedback

Read existing orders, progress, organization, actual battle/mission/entrenchment state where available. Do not invent battles, simulate extra movement, mutate world state or change the campaign clock. Model heading follows a valid route/movement vector; stationary heading stable. Prefer orientation and small pose changes over interpolation that visually crosses invalid terrain. Animate soldier idle/short marching cycle, vehicle movement/limited track motion, aircraft propellers and mild banking, ship subtle wake while underway. Keep effects understated: selection rim/marker, low organization desaturation, simple reserve/entrenchment indicator if supported, short dust/wake/smoke or combat flash only when the corresponding visible state is real. No constant particles, full scene post-processing, huge explosions or per-unit shadow-map passes. Pause continuous decorative animations when camera and simulation are idle; selection, camera, world-state change or short bounded effects invalidate rendering. Respect reduced motion. Provide explicit tests for each domain and state transition; unavailable state is not faked.

## 4. Blender-first art production and runtime assets

New artistic models and major reworks use Blender MCP to author editable
geometry. Existing procedural assets remain supported runtime baselines;
Three.js integrates and animates exports, not the default artistic authoring
tool for new unit meshes. Do not copy proprietary assets or use image-only
mockups. Use purpose-built topology, matte materials, selective detail and
coherent silhouettes. For geographic terrain, MAP.md defines the separate
deterministic world-generation stage after Blender look development.

### Mandatory independent modeling review

Follow [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md). Reserve an independent Visual Reviewer before modeling and a separate Code Reviewer for hybrid changes. The Visual Reviewer independently captures and inspects actual output. Study references and capture baseline, blockout
and actual exported candidates at multiple angles, both LODs and native
map size. Review animation loops and transitions for animated models.
Require explicit PASS / CHANGES REQUIRED / BLOCKED on actual evidence,
not author summaries. Fix findings, export again, regenerate evidence,
rerun tests and ask the same reviewer to reassess until PASS on the final
revision. Maintain a finding ledger; no arbitrary iteration count. Recheck
integrated assets after material changes. No completion without independent
approval and technical acceptance. See the reviewed [infantry](../art/infantry-prototype/README.md) and
[light tank](../art/light-tank-prototype/README.md) prototypes for reproducible examples; Studio-only approval does
not authorize production adoption.

Use one normalized coordinate convention (e.g. asset Y-up, +Z forward, origin at ground/waterline), documented scale and pivots, convert once at the map boundary. Define named movable parts (turret, wheels/propeller, limbs) as required. Bake static transforms, normals and colors; merge static geometry by material, retain only movable subparts. Use one or a few shared matte Lambert/standard materials with deliberate lighting and color-space handling. Follow MAP.md for terrain integration. Prefer baked AO/soft shadow meshes over expensive real-time per-unit shadows.

Create reusable deterministic GLB assets for each archetype and both geometric LODs, or an equivalent prebuilt reusable geometry format if a demonstrated runtime constraint prevents GLB. GLB is the default: export with Blender glTF for new art, retain GLTFExporter for existing procedural baselines, load with GLTFLoader, validate exports, document any compression extensions and loader requirements. Export offline from editable Blender sources or regenerate existing procedural baselines, not during each campaign. Keep generator source, registry, build command and generated assets in repository (or documented deterministic generation step if size dictates; ordinary game build must still include assets). Manifest includes stable ID, category, LOD, national variant, mesh/triangle count, material count, bytes, bounds, pivot, moving parts, generation seed/version and asset path. Asset load failure must gracefully keep counters; no broken UI, requests to external URLs, or duplicate loading every camera move. Validate every generated asset; preview actual exported assets, not only generator source.

Suggested organization (adapt to HEAD): src/unit-models/ for registry, shape generators, palettes, assets/loader and model selection; src/unit-model-layer.ts for scene integration; scripts/generate-unit-models.* for reproducible export; public/models/units/ for assets and manifest; model-studio.html or a development-only route for inspection; tests/unit-models.test.ts and tests/browser/unit-models.spec.ts. Keep main.ts and map.ts changes small and focused.

### Initial triangle budgets per miniature

| Asset                  | LOD 1 target | LOD 2 target |
| ---------------------- | -----------: | -----------: |
| Individual soldier     |          400 |        1,500 |
| Tank / tracked vehicle |          500 |        2,000 |
| Truck                  |          350 |        1,200 |
| Aircraft               |          400 |        1,600 |
| Destroyer              |          600 |        2,000 |
| Battleship             |        1,200 |        4,000 |
| Carrier                |        1,500 |        5,000 |

Budget is in triangles, not vertices; sum all soldiers and attached pieces in a squad. Cavalry, artillery and other ships use comparable class budgets. These are targets, not claims about measured performance; document deviations with silhouette/benchmark justification. Shared atlas preferably 1024–2048 maximum per atlas, keep textures and models lightweight; record total on-disk and GPU estimates. Optimize and validate exports with glTF tooling if useful, do not add a decoder whose cost exceeds benefit.

## 5. Runtime performance and architecture

Integrate in the existing Three TerrainScene and Pixi tactical layer. Use same camera, world coordinates, culling and lifecycle; no separate map animation loop. Instance repeated static geometry by archetype/LOD/material (and chunk if helpful), use vertex/instance colors or shared palette atlas rather than cloning materials per unit. For animated parts use bounded shared batches or pooled instances, update transforms only on actual changes/active animation. Load/cache models once and dispose GPU resources/listeners on exit/restart; shared resource ownership must be explicit. Do not generate geometry/textures per frame or per identical unit.

Cull offscreen/hidden formations before allocating instances. Keep a configurable upper budget, initially at most 64 visible miniature stacks and 100,000 submitted model triangles (excluding terrain); prioritize selected, visible central/near units and use counters/cheaper LOD for overflow, never hide military information. Use stable prioritization to avoid popping. Tune measured draw-call budget, aim at no more than 40 additional model draw calls in representative dense views (batch wherever possible). Effects use fixed pooled capacities. The low-zoom rendering path must not issue model draw calls or advance model animations; camera idle must still have no continuous rendering when state is unchanged and no deliberate short effect is active.

Extend existing F3 panel with model LOD, visible stacks, submitted instances/triangles/draw calls, cache loads and fallback/overflow counts; distinguish terrain vs model statistics if separately measurable (label totals accurately if not). Benchmark baseline vs new on the same simulation/build/viewport/driver, using scripts/benchmark-map.mjs plus dense tactical scenarios, camera movement, idle, reduced motion and repeated restart. Report measured FPS/frame intervals, draw calls, triangle counts, memory/resource counts and sample conditions. Target no material regression below 8× (e.g. median movement FPS within 10% under comparable repeated runs); preserve existing zero idle draws. Do not claim hardware GPU performance based on SwiftShader. Document measurements and tune caps/LOD if regression persists.

## 6. Model Studio

Build a working development tool before mass-producing assets, accessible via a dedicated route or dev page and documented command. It must load the same exported models and material settings that the game uses. Include catalog filters by domain and variant, LOD 0 counter preview and LOD 1/2 geometry, rotate/orbit/zoom/pan/reset, map-angle preset, adjustable neutral and representative terrain/water backgrounds, wireframe, bounding box, scale/pivot and lighting preview, animation selection/play/pause/scrub or restart, and useful mesh statistics. Show loading/error state and keyboard-operable controls. Provide export/regenerate workflow (CLI is fine; no dead buttons). Provide deterministic screenshot/contact-sheet generation for every model and both LODs: at least three angles and map-scale preview, with ID/LOD labels and actual asset stats. Screenshots are QA artifacts, not runtime dependencies.

The reference catalog and Studio already exist. For each new or reworked
asset, compare the current production baseline against Blender candidates
in Studio and then in its intended runtime scope. Keep original assets
selectable during experimental Studio-only evaluation; promote only after
explicit scope and integrated acceptance. Record reproducible review evidence.

## 7. Implementation and acceptance

For new or reworked assets, use focused commits for the scoped models,
reviewed exports, runtime integration and evidence. Subagents can work on
disjoint assets or QA; agree contracts and palette first. Never stage
unrelated concurrent work or revert other agents' changes.

Completion requires every item below, not merely a prototype or proposed patch:

- [x] Model Studio runs and all required controls work.
- [x] All 32 archetypes have valid distinct LOD 1/2 models, registry and exported assets; all current brigade IDs and newly introduced supported types mapped, with fallback.
- [x] National palette presets and three distinct medium tank presets (both LODs) work; all outputs deterministic and offline.
- [x] Every land/air/naval/HQ domain renders in real campaigns at proper positions and scales; no models below 8×, detailed models from 20×, transition stable, NATO option persists.
- [ ] Selected unit and mixed stacks remain identifiable/selectable; order, fog, visibility, camera, map modes, scenario/load/restart and save compatibility verified.
- [ ] Motion/heading and restrained state-dependent effects functional for every domain, no invented state, reduced motion and idle/on-demand rendering preserved.
- [x] Visual review of actual exported assets for both LODs, contact sheets and in-map screenshot examples (land, air and sea, multiple zoom levels, selected and crowded stacks). Fix visibly poor silhouettes or materials instead of counting placeholders.
- [x] Unit tests cover registry exhaustiveness, bounds/pivots, deterministic output, LOD transitions, stack priority, fallback, fog filtering, caps and resource disposal. Validate exports (finite vertices/normals, triangle indices, mesh and material counts, no invalid bounds or assets).
- [x] Browser E2E covers studio, asset load failure, thresholds, all domains, click/order, counters-only toggle, animation setting, fog, theme/mode changes, 48× camera, restart and no WebGL/shader errors; existing map tests still pass.
- [ ] Benchmark documented with actual data, budgets and comparisons; no material strategic performance regression, no extra low-zoom model draws, idle rendering preserved, dense view bounded.
- [ ] Build, tests and formatting pass; document generation, catalog mapping, coordinates, LOD config, diagnostics, usage, performance and known limitations; all own changes in focused commits.

Run npm run format:check, npm test, npm run build, PLAYWRIGHT_CHANNEL=chrome npm run test:browser (or configured Chromium), and relevant new asset/benchmark commands. Preserve other agent work: inspect git status/diffs before every commit, stage explicit paths/hunks only; use isolated worktree for comparison if useful. If an unrelated concurrent change breaks validation, record exact failure, validate own changes against a compatible snapshot and do not claim the combined repository passes. Complete the agreed asset scope and its acceptance gates; do not stop at a blockout, partial deliverable, passing compilation alone or a roadmap. If a genuine external blocker makes a requirement impossible, exhaust feasible alternatives without bypassing the required art review, complete all independent work and report exact remaining item and required user action rather than pretending it is done.

## Implementation results (2026-12-12)

See [Military Miniatures implementation and QA](unit-model-review/README.md) for the actual catalog, before/after screenshots, 280-view contact sheet, test and benchmark results, implementation decisions and remaining limits. The checklist is deliberately not fully marked: exhaustive live-state transitions, variant-specific save/load/restart resource profiling, repeated hardware/dense tactical benchmarks and the unrelated repository-wide formatting failure remain outside the verified completion scope. The existing campaign and map E2E tests pass.

## Animation and combat overhaul

The new presentation pipeline replaces the original generic smoke on motorized, mechanized, carrier and submarine. Shared figure poses in `figure-animation.ts` preserve the walking IK at full movement weight and solve arm transforms from rifle grips. Transport deployment is a non-looping combat transition; the mounted mechanized crew and dismounted rifleman use separate weapon anchors. Naval transient meshes in `naval-animation.ts` use 6 s launch and 5 s torpedo cycles with per-part opacity.

`animation-state.ts` keeps interpolated state weights and deterministic phase on the presentation clock, independent of simulation ticks and asset-loading completion. The visible tracks persist across LOD changes. `animated-batch.ts` merges rigid parts into one instanced draw per asset and applies per-instance transform and opacity data from a float texture. No additional WebGL context or simulation units are created. The map uses bounded archetype-aware animation windows instead of the former fixed 1.8 s window. Effects remain opt-out and gated by actual visible combat.

See the [overhaul review](unit-model-review/combat-overhaul/README.md) for before/after captures, measurements, limitations and reproduction commands. The earlier animation review is retained as historical baseline.
