# Game Interface — Painted Military Command Atlas

Status: active visual and interaction contract. Read [ART_BIBLE.md](ART_BIBLE.md),
[STRATEGIC_COMMAND.md](STRATEGIC_COMMAND.md), [GAME_DESIGN_GUIDE.md](GAME_DESIGN_GUIDE.md)
and [DEVELOPMENT_WORKFLOW.md](DEVELOPMENT_WORKFLOW.md). Extend Painted Military
Miniatures; do not replace simulation, save, map, or numerical contracts.

## Experience and architecture

The player commands a nation from an illustrated military tabletop, not a
corporate dashboard. Preserve the persistent map, full management workspaces
where useful, seven command areas, all actions, camera, selection, drafts,
scroll and keyboard behavior. World remains the sole authoritative state.

The independent screenshot audit found that a color-only skin is insufficient:
existing palette and icons are already useful. A separate canvas or framework
UI would duplicate layout, hit testing and accessibility. Select asset-driven
native TypeScript/DOM/CSS, preserve domain commands and semantic controls,
replace generic presentation and obsolete styles where feasible, and avoid
unnecessary DOM replacement. No new UI framework, duplicate simulation or state
store. Measure runtime effects rather than assuming gains.

## Visual grammar and assets

- Preserve Art Bible tokens. Matte painted gunmetal/olive instruments for
  commands, technical plates for industry/research, dossiers for administration.
  Controlled depth, thin highlights, no gratuitous grunge, rivets, glossy
  gradients, leather or ornaments on every row.
- Original purpose-built structural frames, corners, scalable buttons, plates,
  textures, control glyphs, insignia, equipment and atmospheric campaign art.
  Use SVG nine-slice where appropriate, CSS layout and live labels, transparent
  artwork for illustrations. Structural backgrounds are exempt from equipment
  silhouette occupancy rules. No baked dynamic text, proprietary assets,
  remote assets or UI icons derived from 3D models. Record provenance.
- Condensed or strongly weighted headings, readable body, tabular figures,
  clear units. Brass emphasizes commitment, olive selection, crimson danger;
  pair semantic color with labels or symbols. Normal, hover, pressed, selected,
  focused, disabled, pending and error states must be distinguishable.
- Avoid full-width equidistant navigation, repeated generic boxes, card grids
  for every metric, huge gaps/headers, arbitrary gauges or unlabeled controls.
  Use a ledger, tree, graph, dossier, instrument or inspector as appropriate.

## Screen contracts

| Area                         | Representation and priority                                                                                                                                                                                     |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Start / campaign             | Original key art, recognizable title, compact scenario and nation selection, persistent visible start action; search and continue/custom/load/settings/credits retained.                                        |
| HUD / map                    | Nation identity, strategic indicators, compact department dock, legible time controls, contextual province/formation inspector and reserved safe space for map tools. No permanent dashboard or forced minimap. |
| Production                   | Illustrated model identity, aligned capacity, throughput, efficiency, sector utilization, bottleneck/goal/priority and pause/lock; detailed settings and forecasts reachable.                                   |
| Equipment needs              | Comparable shortage, stock, committed quantities, expected output and next action; explicit horizon and pending states.                                                                                         |
| Economy                      | Material silhouettes, tabular stocks and flows, supply/autonomy/depletion, visible risk and sector capacity. Explain awaiting first settlement once; unknown is not zero.                                       |
| Research                     | Illustrated technical plates, real dependency graph, selected path, levels, goals, known capability/effect/constraints and project status; preserve strategy and model comparisons.                             |
| Military                     | Compact hierarchical formation symbols and readiness indicators with exact text; select and locate distinct; recruitment keeps choice/configuration/consequence workflow.                                       |
| Government / diplomacy       | Dossiers and institutional controls, national identity, real policy consequences, actions and trade constraints.                                                                                                |
| Briefing / alerts / settings | Actionable cause, severity, next action; consistent dialogs, focus, feedback and accessible controls.                                                                                                           |

Do not alter actual production capacity, research prerequisites, resource
calculations, personnel or eligibility to improve visuals. No fictional factory
counts or forecasts. Label synthetic Studio examples explicitly.

## Interaction and Studio

Short, interruptible visual transitions with reduced-motion support. Feedback
must communicate success/rejection and real consequences, never rely on sound
alone. Optional sound must be restrained, user-gesture unlocked and locally
generated or licensed. Keep critical actions accessible without hover or drag.
The UI Studio exercises shared styles, semantic controls, art sizes, fixtures
and states; it is not a second game engine. Build with the application and use
local assets. Studio-only approval does not establish in-game quality.

## Review and verification

Follow the mandatory independent visual/code review and scoped commit workflow.
Capture real game at 1280×720, 1920×1080, 2560×1080 and 580×800, including large
text, keyboard focus, interaction states, modal stack and map clearance.
Inspect actual screenshots. Validate first-day and settled resources,
production, research, military readiness, camera/draft persistence, no
unexpected horizontal overflow, broken controls or missing assets. Record
actual checks, limitations and reviewer dispositions; no claims of human
playtesting or formal accessibility compliance from agent review. Store
captures under ignored test-results; track assets, reproducible tests and
concise reports.
