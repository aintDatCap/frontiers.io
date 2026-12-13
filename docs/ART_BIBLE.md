# Art Bible — Painted Military Miniatures

Status: target art direction for Strategic Command, not evidence of generated
assets. The existing miniature models set the reference for the entire game.
See STRATEGIC_COMMAND.md, UNIT_MODELS.md and MAP.md for functional contracts.

## Identity

An interactive painted military scale-model table: matte painted metal,
wood, rubber, terrain relief, recognizable silhouettes, restrained period
character, contemporary readable controls. Neither photorealistic military
simulation nor flat generic dashboard. No gratuitous grunge, neon, emoji,
randomly mixed icon packs, noisy backgrounds, heavy paper textures on tables,
or fake physical materials that reduce readability. Keep the existing
miniatures' stylized proportions, animation quality and national identity.
Do not use screenshots or artwork ripped from commercial games.

## Shared tokens

| Role                     | Starting color |
| ------------------------ | -------------- |
| Coal background          | #1E2527        |
| Steel surface            | #303A3C        |
| Military olive selection | #59644E        |
| Brass accent             | #B8A174        |
| Ivory primary text       | #DED7C5        |
| Metal muted text         | #8F9B9D        |
| Positive                 | #80B995        |
| Warning                  | #D8AD60        |
| Critical                 | #D87970        |
| Information              | #83B2D0        |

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

Use actual LLM/multimodal image generation or connected asset-generation tools
when available. Do not merely ask an LLM to write generic geometric SVG icons
and call the result painted art. Use a reviewed reference/contact sheet and
consistent generation recipe across batches. For equipment use existing
Three.js model renders with standardized camera and light wherever appropriate;
generate missing illustrations to match. Functional controls remain a small
coherent SVG set; flags remain accurate flat/vector assets (not hallucinated
by image generation). Do not use web-sourced reference images as shipped assets.

Master recipe: isolated single object or compact coherent group, three-quarter
view from above (~25–35 degrees elevation; consistent facing), orthographic
or weak perspective, broad soft upper-left key light with subtle lower-right
shadow, matte painted surfaces, moderately worn edges, simplified geometry,
readable value contrast, no lettering, border, background scenery or baked
UI badge. Center silhouette with ~10–15% safe padding on all sides; preserve
object proportions. Limited olive/steel/earth palette with material-specific
color cues. Consistent canvas and grounding; avoid cut-off parts, extra objects,
blurry details, floating artifacts and visible seams. Transparent background
(or clean removable background); alpha edges must not halo on dark panels.

Inventory (cover actual catalog, not just examples):

- All seven primary materials, energy, fuel, supplies, treasury and manpower.
  Coal lumps, ferrous ingots, strategic alloys with distinct metal shape,
  aluminum, copper ingots, raw rubber, crude-oil drum, fuel jerrycan,
  supply crate, power generator/lightning, money, personnel helmet.
  Steel vs alloys vs aluminum must be distinguishable in grayscale/shape.
- Five industrial sectors, extraction/refinery/power/storage/investment
  and construction/maintenance where used.
- All equipment families/formation domains in production, recruitment,
  equipment comparison and military screens. Reuse 3D assets with stable
  render presets, same lighting and palette; use appropriate family illustration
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
at real HUD size (24px) and list/detail sizes; generate small-size simplified
variant when necessary. Use atlases only if profiling/loading benefits.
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

Make terrain feel like the same painted scale-model table: muted cohesive
land/sea palette, legible elevation, forests/rivers/shorelines, consistent
light direction and shadows/material roughness. Political colors must remain
distinct and understandable, occupation/selection and map modes must retain
their semantics. Use existing terrain geometry/geographic data/LOD; do not
regenerate map topology for style. Keep scale transitions (strategic NATO to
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
Verify icon coverage via manifest/catalog checks, no missing/remote assets,
appropriate licenses and accurate attribution. Document any necessary
fallback. Run browser map/animation/interaction tests and compare render
budgets. Track actual runtime assets and reproducible generation scripts,
not generated QA captures (use ignored test-results/). No claim of artistically
complete pass without visually examining actual integrated game.
