# Art Bible — Painted Military Miniatures

Status: target art direction for Strategic Command, not evidence of generated
assets. The existing miniature models set the reference for the entire game.
See STRATEGIC_COMMAND.md, UNIT_MODELS.md and MAP.md for functional contracts.
[GAME_INTERFACE.md](GAME_INTERFACE.md) extends this identity with structural UI assets, screen composition and a shared UI Studio.

## Identity

An interactive painted military scale-model table: matte painted metal,
wood, rubber, terrain relief, recognizable silhouettes, restrained period
character, contemporary readable controls. Neither photorealistic military
simulation nor flat generic dashboard. No gratuitous grunge, neon, emoji,
randomly mixed icon packs, noisy backgrounds, heavy paper textures on tables,
or fake physical materials that reduce readability. Keep the existing
miniatures' stylized proportions, animation quality and national identity.
Do not use screenshots or artwork ripped from commercial games.

## Shared tokens — Strategic Atlas

| Role                   | Starting color |
| ---------------------- | -------------- |
| Graphite background    | #181D24        |
| Gunmetal surface       | #252D37        |
| Slate elevated surface | #343F4C        |
| Military olive         | #85916B        |
| Brass accent           | #C5A46D        |
| Ivory primary text     | #EEE8DA        |
| Metal muted text       | #B7C0C8        |
| Steel blue             | #7D9FB9        |
| Muted crimson          | #CB6965        |
| Positive text          | #B0C49A        |
| Warning text           | #E2BF86        |
| Critical text          | #F0A19D        |
| Information text       | #AEC9DE        |

Tune contrast by actual adjacent surfaces (normal text at least 4.5:1,
meaningful controls 3:1). Semantic colors always paired with text/icon/status.
Use shared CSS tokens, no per-screen palette. Condensed readable headings,
neutral sans-serif body (e.g. Barlow Condensed and IBM Plex Sans if available
under appropriate license), tabular numerals, 4/8px spacing rhythm, thin borders,
subtle highlights and restrained shadows, stable hover/focus/active states.
Opaque management surfaces; map overlays legible over all terrain. Do not use
brass for every label or decorate every panel. Primary actions clear.
1920x1080 reference, expandable anchored layout; text scaling and keyboard
focus, reduced motion and responsive sizes defined in Strategic Command.

## Generated illustrated asset family

### Mandatory: purpose-built 2D illustrations

Create original SVG illustrations or transparent PNG artwork specifically for
the interface, using LLM-authored vector art or multimodal image generation.
Optimized lossless WebP derivatives are acceptable. The 3D miniatures are
a style/reference source only: **do not render, photograph, capture or
trace the existing Three.js models to create runtime UI artwork.** This
supersedes the previous model-render pipeline. Replace already generated
model-render icons and retire scripts dedicated exclusively to baking these
icons, without removing map models, Model Studio or visual QA tools.

Prioritize recognition over miniature fidelity: bold, distinctive silhouettes,
simplified larger features, controlled interior detail, strong value separation
and readable painted shading. Avoid generic geometric pictograms, tiny
perspective models, excess empty margins, heavy shadows and pedestals.
Use side/profile or shallow three-quarter views for equipment (tanks,
trucks, guns, aircraft and ships); use a consistent shallow three-quarter
view for resource objects. Adapt composition to each category, not one
rigid camera angle for everything. Fill roughly 85–90% of the available
width or height without cropping; preserve essential proportions but
exaggerate identifying features where useful. No baked text, background
scenery or badges. Transparent backgrounds and clean alpha edges.

Functional controls remain a small coherent SVG set; flags remain accurate
flat/vector assets (not hallucinated by image generation). Do not use
web-sourced reference images as shipped assets.

Inventory (cover actual catalog, not just examples):

- All seven primary materials, energy, fuel, supplies, treasury and manpower.
  Coal lumps, ferrous ingots, strategic alloys with distinct metal shape,
  aluminum, copper ingots, raw rubber, crude-oil drum, fuel jerrycan,
  supply crate, power generator/lightning, money, personnel helmet.
  Steel vs alloys vs aluminum must be distinguishable in grayscale/shape.
- Five industrial sectors, extraction/refinery/power/storage/investment
  and construction/maintenance where used.
- All equipment families/formation domains in production, recruitment,
  equipment comparison and military screens. Use purpose-built 2D illustrations
  with consistent palette and shading; use appropriate family illustration
  for variants without dedicated model; don't pretend identical art is a unique
  historically accurate model. Air, naval, HQ and support included.
- Seven main navigation areas, research domains and tech illustrations
  (components, machines, labs; selective enough to avoid visual clutter),
  diplomatic and logistics action categories, meaningful status illustrations,
  selected event/overview art where useful.
- All playable nation flags, appropriate to scenario/regime where known;
  validate from reliable references, explicit neutral fallback for unsupported
  or custom identities, distinguish approximations in provenance. No false
  historical certification or copied protected game assets.
- Functional close/back/chevron/plus/minus/search/pause/checkbox etc. use
  consistent SVG geometry, not painted illustrations.

## Pipeline and integration

Create a few master assets and inspect them next to the real 3D map and
miniatures before batch generation. Keep original high-resolution masters
(e.g. 512/1024 px, as tool permits), use reproducible crop/alpha cleanup,
downsample to appropriate 24/32/48/64/96/128/256 variants or sensible shared
sizes, optimized transparent WebP/PNG, SVG for flags/control icons. Test
at 24px HUD, 32px compact rows and 48–96px equipment rows. Inspect at actual
CSS dimensions, not enlarged previews. Use a simplified small-size variant
when needed; widen the illustration slot for long equipment rather than
shrinking everything to a tiny square. Test recognition without labels. Use atlases only if profiling/loading benefits.
No huge source images in HUD, no remote runtime asset dependencies, no
unnecessary framework or per-frame raster generation.

Use tracked public/assets/ui/{resources,equipment,industries,navigation,
research,flags,events,icons} or equivalent coherent taxonomy. Stable semantic
asset IDs and a manifest with paths, dimensions, origin/tool, provenance,
generation recipe/reference version, license/attribution, variant and
fallback. One asset lookup, shared by all screens. Decorative image next to
label is hidden from assistive tech; standalone meaningful icon has accessible
name. Keep missing asset fallback deterministic and visible in QA; no broken
images or missing primary families. Record tool limitations honestly; if
generation cannot be performed, it is an unresolved art deliverable, not
permission to claim generic placeholders satisfy the spec. No font files
from an unauthorized source.

## Map and miniatures

The map is a stylized painted military tabletop relief, not a realistic
terrain texture. The authoritative rework is [MAP.md](MAP.md): Blender MCP
look development, deterministic world meshes with chunked LODs, matte
simplified landforms and persistent national tint in Political mode at
every zoom, including 48×. Preserve canonical geography, not the old
realistic geometry or shader. Keep scale transitions (strategic NATO to
tactical miniatures), visibility/fog-of-war, hit targets, navigation, map labels
and diagnostics. Preserve all movement and combat animations including
rifle placement, carrier aircraft and submarine torpedo feedback. No extra
render load for cosmetic detail without budget/profile evidence. Compare
before/after at representative zoom and camera positions, day/war states and
land/sea/air formations.

## Acceptance

Inspect a real contact sheet of all runtime illustrations at actual display
sizes on target palette; consistent perspective, light, edge quality, scale,
silhouette, distinguishability and no unwanted artifacts. Inspect every
management view, map, modal, HUD and credits at desktop/narrow/ultrawide.
Verify each equipment family is visually identifiable at actual size, including
rifles, artillery, trucks, armor, aircraft and ship classes. Reject any runtime
UI icon derived from a 3D render. Verify icon coverage via manifest/catalog
checks, no missing/remote assets,
appropriate licenses and accurate attribution. Document any necessary
fallback. Run browser map/animation/interaction tests and compare render
budgets. Track actual runtime assets and reproducible generation scripts,
not generated QA captures (use ignored test-results/). No claim of artistically
complete pass without visually examining actual integrated game.
