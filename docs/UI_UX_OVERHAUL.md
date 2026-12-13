# Foundations — Strategic War Room

Map first, seven primary areas: Command, Economy, Production, R&D, Government,
Diplomacy, Military. Secondary views expose all supported operations. Main
management views occupy the workspace and return to the same map/camera.
Province/formation inspector is contextual and collapsible; plans remain a
map overlay, mission targeting returns to the map.

Visual direction: coal #151b20, steel #252f35, olive #414b40, brass #d1ba87,
ivory text, semantic shortage/progress colors. Icons and text together.
Use original vector UI assets and locally generated equipment portraits;
historical flag coverage must be distinguished from generic/simplified
fallbacks. No third-party copyrighted game assets. Data-heavy pages use
aligned columns, capacity/progress bars, clear action hierarchy, filters
and details for advanced settings; not endless vertical forms.

R&D: Technologies (one catalog, real prerequisites), Projects (phase,
progress, bottleneck, priority and optional advanced controls), Designs
(contracts, offers, licenses and procurement), Policy (national funding,
automation, science/institutes and organization incentives). Leadership
allocation belongs under Government. No second public research queue.

Economy: comparative resource balances/reserve forecast with drilldowns,
sector utilization, investments and trade. Production: equipment line
silhouettes, current output, capacity, efficiency, targets, locks and
recruitment; expose meaningful choices, not arbitrary fields. Alerts
link to actual bottlenecks and disappear when resolved. Preserve manual
controls and avoid automation overriding locked lines.

## Implementation status

Implemented: seven-area navigation, management workspace, persistent map and
collapsible province inspector, original SVG asset families and flag fallbacks,
real technology dependency graph and project controls, demand-driven production
suggestions, global search, equipment comparison, war auto-pause and text size
preferences. Existing industry automation remains available.

Remaining design targets: comprehensive historical flag and equipment portrait
coverage, fully persistent filters and presets, complete keyboard/accessibility
audit, granular draft-safe rendering and full visual/playability review.
