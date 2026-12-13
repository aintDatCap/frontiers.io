# Strategic Atlas — stylized 3D world map

**Status: implemented and independently reviewed; see [delivery ledger](STRATEGIC_ATLAS_REVIEW.md).** This is the single
normative map specification, replacing the former realistic terrain direction.
Read AGENTS.md, ART_BIBLE.md, UNIT_MODELS.md, GAME_DESIGN_GUIDE.md and IMPORT.md.
Follow the mandatory independent 3D review loop below.

## 1. Player experience and invariants

The map is a painted military tabletop relief, not a satellite image or
photorealistic landscape. At every zoom, especially the maximum 48× tactical
view (used for operational orders), a player in Political mode must recognize
who controls territory, the national frontier, occupation, provinces and units.
Political readability takes precedence over relief, surface detail and shadows.

Rebuild the visual geometry and material pipeline, not campaign geography.
The independent map uses Natural Earth 1:50m via world-atlas, with perturbed
Voronoi provinces clipped to territories and shared-boundary adjacency.
It has 25,948 land/sea regions (22,031 land, 3,917 sea), 72 playable nations
and a 3,600 × 1,500 province-ID raster. Preserve IDs, raster, projection,
centroids, land/sea masks, antimeridian connectivity, adjacency, map identity,
saves, movement rules, ports and gameplay terrain. Do not regenerate topology
for artistic reasons. Art is derived, never a second geographic truth.

Inspect terrain-scene.ts, terrain-material.ts, map-lod.ts, map-borders.ts,
map-raster.ts, map.ts and unit-model-layer.ts. The existing politicalWeight
curve fades to zero by 10×: this behavior is explicitly rejected. Fix it as
an early integrated slice, then deliver the whole visual overhaul; a shader
tint patch alone is not completion.

## 2. Artistic contract

Use Strategic Atlas palette in ART_BIBLE.md. Matte painted surfaces,
restrained directional light, broad soft tonal transitions, sculpted ridges
and simplified landforms. Avoid satellite imagery in final visible materials,
photorealistic microtexture, noisy vegetation, realistic rock grain, random
primitive trees, glittering water and distracting repeated patterns.

| Element          | Required appearance                                                     |
| ---------------- | ----------------------------------------------------------------------- |
| Plains           | Broad calm surfaces and subtle relief, neutral space for units          |
| Mountains        | Rounded sculpted ridges, selected silhouettes, compressed heights       |
| Hills / plateaus | Broad transitions, not granular DEM noise                               |
| Forests          | Generalized canopy masses or subdued painted areas                      |
| Desert / snow    | Selective ochre / cool ivory accents, never overriding ownership        |
| Ocean            | Muted steel blue, matte and quieter than land                           |
| Coast / rivers   | Clean continuous silhouettes, simplified ribbons, no floating waterways |
| Cities           | Existing labels / gameplay landmarks dominate; no decorative clutter    |

Use current elevation, rivers, biome and geography references as inputs;
stylize shape and scale, not just hue. Smooth height noise with broad
filters and ridge-preserving simplification; use restrained non-linear
height compression. Do not invent mountain ranges, shift shorelines or
flatten meaningful terrain. No exaggerated vertical country walls, seams
or toy gloss. Prefer purposeful broad forms over uniform triangle facets.

Initial base colors (not country colors): sea #58798C, plains #A6AD91,
ridge #8C8B82, desert #C2B28B, snow #D8DED9, coast #A8B5B4. Tune at actual
scale. Maintain stable distinguishable country identities and counter contrast.

## 3. Political and information layers

Maintain a single authoritative province-to-controller/owner mapping derived
from World and the existing raster. Do not bake national colors into static
GLBs. Update presentation data on control changes, not terrain meshes.
Occupation must remain distinct from annexation and respect existing visibility.

Political mode: compose tint and shaded relief in the same opaque surface
pass where practical. Initial blend targets in linear color space: 0.90
at strategic zoom, 0.75 at operational zoom, 0.65 at tactical/max zoom;
interpolate continuously, never below 0.60 anywhere in Political mode.
These are tuning constraints, not proof of perceptual readability.
Inspect neighboring colors under identical terrain/light; adjust palette
and shading if ambiguous. Bound relief modulation so snow, forest and
shadow cannot wash out control colors. Avoid bilinear interpolation of
province IDs or color bleeding across province/sea edges.

Terrain mode emphasizes physical terrain, with national frontiers legible.
Supply, Industry, Diplomacy, Infrastructure, Victory and Weather retain
their semantic fills and legends, not a competing political tint.
Selection, orders and national frontiers remain legible in thematic modes.

Prioritize selection/order feedback, national/control frontiers, counters
and labels, provincial boundaries, coast/rivers and finally base relief.
Avoid overlap. Use screen-space widths, not world-space width that grows
on zoom. Initial targets: national 1.5–2.5 CSS px, provincial 0.65–1.2 px
at full opacity, selection 2–3 px; tune contrast too. Occupation needs a
clear secondary cue and legend. Distinguish contested fronts only using
actual state. Preserve shared edges, junctions and islands, with smoothing
within the existing geographic tolerance; no gaps, duplicates or shifted picking.

National/control frontiers remain visible at every zoom. Provincial outlines
emerge gradually only when readable (initial 8× onset, 14× full; preserve
the delayed threshold unless measured UX justifies change). At 48× both
types and national fill must be unmistakable. Small countries and enclaves
remain distinct; selected province boundary remains clear below ordinary
province thresholds.

## 4. Asset production and architecture

Use Blender MCP for look development and real editable 3D terrain prototypes.
Read the 3D workflow in UNIT_MODELS.md. Prototype the same region using at
least two coherent stylizations before selecting one by review. Use Alpine
borderlands, northern European plains/coast and a mixed island or desert
region to establish transferable rules. Blender must produce real geometry,
not concept images or screenshots masquerading as meshes.

After approval, implement deterministic offline world generation from the
existing geographic inputs, with the approved style encoded in parameters
and algorithms. Do not hand-sculpt the entire globe or one mesh per province.
A Blender Python batch pipeline or another offline mesh generator may build
the final chunks; choose based on measured fidelity and cost. Blender is
mandatory for prototype look development, not a runtime dependency.
Three.js loads or constructs the generated mesh representation; PixiJS retains
its tactical overlay. Use existing runtime architecture and coordinate system.

Generate a coarse global representation and regional chunks with matching
geographic footprints and multiple LODs. Retopologize/simplify flat regions
more than ridges and coastlines. Share edge samples, normals and global UV
mapping. Adjacent LODs must meet without cracks or visible steps; document
stitching, constrained borders or equivalent solution. Avoid accidental
holes, degenerate triangles, invalid indices, overlapping surfaces and
z-fighting. Preserve a deterministic heightAt contract for the visible
surface; picking, lines, rivers, miniature anchors and camera use the same
geometry/height interpretation, including during LOD transitions.

Use indexed buffers and shared matte materials; no per-province mesh/material
or unnecessary transparent overlay pass. Asset format may be GLB or a compact
indexed terrain format with documented justification. Keep editable Blender
masters, generator code, settings, input provenance, asset manifest and
generation command. Manifest records map identity, chunk bounds, LOD,
triangle/vertex counts, bytes, height/UV conventions and hashes. Track
runtime assets or a deterministic offline build step; no network or Blender
required to play. Keep local imported map assets local. Imported maps must
use compatible derived terrain or a legible flat political fallback, never
misaligned Natural Earth geography. Missing/corrupt terrain assets must
fall back to the existing playable flat renderer with clear diagnostics.

## 5. Zoom and performance

| LOD         | Initial zoom | Art and gameplay                                                         | Initial global terrain triangle ceiling |
| ----------- | ------------ | ------------------------------------------------------------------------ | --------------------------------------: |
| Strategic   | Below 4×     | Broad relief, national fill/frontiers, aggregate counters                |                                  12,000 |
| Operational | 4–12×        | Sculpted regional features, province fade-in, strong political fill      |                                 108,000 |
| Tactical    | 12–48×       | Refined coast/ridges, complete province lines, persistent political fill |                                 432,000 |

Ceilings refer to total terrain geometry at each LOD, not triangles submitted
per frame. They reflect the former renderer's budgets, not measured new
assets. Tune chunk dimensions (existing 60×60 is a starting point), screen
error and hysteresis using measurements. Only visible chunks and necessary
neighbors loaded/submitted; bound cache and upload work. Do not retain all
high-resolution geometry on GPU unnecessarily. Report visible/total triangle
counts separately. Never silently trade away geographic accuracy or map
readability to hit a numerical target.

Keep current camera, pan, cursor-anchored zoom, orders, selection, antimeridian,
labels, map modes, fog, miniatures, reduced motion and responsive controls.
Keep on-demand rendering, adaptive terrain DPR, stable overlay resolution,
existing 64-stack/100,000 miniature triangle caps and at most two map WebGL
contexts. No per-frame global raster scan, geometry rebuild, texture allocation
or needless redraw. Dispose buffers, textures and listeners on exit/restart.

Measure baseline versus candidate with the same campaign, viewport, driver,
camera path and settings. Repeat runs for world zoom, intermediate and dense
48× views; record median/p95 frame time, CPU submission, actual GPU time if
available, draw calls, submitted terrain/model triangles, texture/geometry
counts, load size/time and cache behavior. Initial performance gate: no
material regression (within 10% median movement frame time) and zero idle
draws with no active animation/effect. Explain any deviation with evidence
and optimize before acceptance. SwiftShader is not physical GPU timing.
Extend F3 diagnostics and scripts/benchmark-map.mjs for all levels.

## 6. Mandatory 3D review and refinement loop

Do not start bulk production before a read-only independent subagent has
derived criteria from this spec and reviewed the actual prototype assets.
Use the same workflow as reviewed Blender infantry/light tank models
(UNIT_MODELS.md, [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md)). Apply
the separate visual/code roles for hybrid renderer work; the Visual Reviewer
must independently capture and inspect actual prototype and integrated output.
Parent owns integration; reserve reviewer capacity before implementing.
Parallelize disjoint work only; never allow reviewers to modify the candidate.

1. Capture the old renderer in the same regions, camera, zoom and settings;
   record asset/renderer budgets and exact baseline revision.
2. Build editable Blender prototypes via MCP, export actual meshes and
   produce comparable in-engine screenshots. Inspect topology, silhouette,
   materials, seams, picking and actual display scale.
3. Give the independent reviewer exact candidate revision, assets, screenshots
   and acceptance criteria. Require explicit PASS / CHANGES REQUIRED / BLOCKED
   with concrete findings and evidence; no approval from code or thumbnail alone.
4. Fix each material defect, regenerate all affected LODs, rerun relevant tests
   and capture fresh evidence. Maintain a finding ledger with stable IDs.
5. Send the revised candidate to the same reviewer, repeat until explicit
   PASS. Approval expires after material changes. No arbitrary round limit.
6. Generate and integrate the entire world only from an approved visual rule
   set. Review integrated world again; repeat correction and review until PASS.
   Prototype approval is not approval of world integration.

Do not stop after the prototype or a passing build. If Blender MCP, reviewer,
asset inspection or a technical gate is unavailable, state the precise blocker
and complete independent feasible work; never fabricate approval.

## 7. Acceptance matrix

- Compare old/new world, European plains, Alps, occupied frontier, desert,
  forest/snow, island/coast, small states and antimeridian. Capture 1×, 4×,
  8×, 12×, 20× and 48×; verify boundaries around every transition.
- Inspect Political, Terrain and every thematic mode, selection, orders,
  occupation/control change, fog and dense land/air/naval formations. Political
  tint remains visible in actual exported/integrated output at 48×.
- Test shared-edge agreement, UV/height alignment, deterministic generation,
  finite indices/normals, bounds, no cracks, memory budget and fallback.
- Verify identical map identity and save compatibility; test zoom/pan/picking,
  movement, river/coast alignment, restart and imported-map isolation.
- Inspect native display screenshots at 1280×720, 1920×1080, 2560×1080
  and narrow viewport; preserve UI/label contrast. Run performance gate.
- Run npm test, npm run build, npm run format:check and full browser suite
  (PLAYWRIGHT_CHANNEL=chrome npm run test:browser). Document existing
  unrelated failures separately. Record reviewer PASS, reproducible
  evidence and focused commits. No declaration of completion on partial scope.

## 8. Geographic sources and reproducibility

Derived atlas build: `npm run map:atlas`. See the [art source and build guide](../art/strategic-atlas/README.md)
and [review ledger](STRATEGIC_ATLAS_REVIEW.md) for fingerprints, independent
review findings, repeat generation and measured acceptance status.

Existing source generation: npm ci; npm run map; npm run map:rivers;
uv venv .venv; uv pip install --python .venv/bin/python Pillow;
.venv/bin/python scripts/setup-elevation.py. The existing Natural Earth
terrain image may be a reference/input only, not the final surface.
Do not rerun or alter canonical map data unnecessarily in this rework.
Credits: [public/map-credits.txt](../public/map-credits.txt).
Coordinates wrap at the antimeridian; the visual cut begins at −160°.
The independent map is an approximate historical reconstruction from
modern geography, not a historically exact province map or a globe.
The local importer retains its own map identity; see IMPORT.md.
Current campaign format v5 rejects older formats without deleting user files.
Legacy renderer measurements are available in Git before this specification;
capture a fresh comparable baseline for the rework.

## 9. Miniature and combat integration

Preserve the presentation clock, phase continuity across LOD, explicit pause,
fog filtering, instanced batches and archetype-aware bounded effect windows.
Dismounted troops, carrier aircraft and torpedoes are presentation parts, not
new simulation entities. Preserve the existing animation and combat feedback
contracts in UNIT_MODELS.md; terrain changes must not bury, float or displace
miniatures or their hit regions. Existing review reports remain historical QA.
