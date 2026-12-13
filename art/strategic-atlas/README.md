# Strategic Atlas — authoring and reproduction

The geographic authority remains the existing fallback map raster, province data and
DEM. This directory owns art source and offline generation only; no simulation data
or save format is changed.

## Look development

Two styles (sculpted and restrained), three regional samples (Alps, North Sea,
Mediterranean). The editable `atlas-prototypes.blend` master and the six exported
`reviewed/*.glb` files are the round-2 Blender MCP review artifacts. They are **not**
loaded by the game. The approved sculpted profile uses a four-interval/degree
native grid, one-cell DEM filter, 64% crest retention, 10-unit height scale and
0.80 exponent. The restrained alternative remains only for reproducible A/B
look development.

From the repository root, with the local Blender MCP addon running:

```sh
uvx --from mcp-for-blender python art/strategic-atlas/build_via_mcp.py
blender -b test-results/strategic-atlas/prototypes/atlas-prototypes.blend --python art/strategic-atlas/export.py
npx tsx art/strategic-atlas/prepare-masks.ts
PLAYWRIGHT_CHANNEL=chrome node scripts/capture-atlas-prototypes.mjs
```

The preview loads generated outputs under ignored `test-results/` via Vite
(`npm run dev`). Do not commit generated screenshot captures. Preserve the editable
master, actual reviewed GLBs, scripts and exact review receipts.

## Whole-world assets

```sh
npm run map:atlas
# Compare a second build without replacing the runtime assets:
npm run map:atlas -- test-results/strategic-atlas/repro
diff -qr public/atlas test-results/strategic-atlas/repro
```

Python 3 and the repository's existing Node/tsx dependencies suffice. No Blender,
network or additional Python packages are needed for offline world generation.
The build stages its outputs in a temporary directory, validates generation
success and copies the runtime representation. The same approved art rules
(`rules.py`) drive both authoring and world generation.

The runtime assets are gzip-compressed binary payloads named `.bin` to avoid
server-side automatic Content-Encoding decompression. The manifest contains
the exact source hashes, per-buffer fingerprints, dimensions, conventions
and total budgets. A SHA256 sidecar detects accidental manifest corruption
before parsing. It is generated, not manually edited. The shared quantized
height grid and adaptive indexed chunk recipes avoid transferring many redundant
GLBs. At runtime, only the visible chunk meshes and a bounded LRU of previously
visible meshes are constructed/uploaded; the global strategic mesh is batched
once. Coarse/fine adjacent edges interpolate the same coarser samples, including
normals; the global UV convention and periodic seam are shared. The active LOD
defines both visible geometry and picking/overlay/miniature heights. The
per-LOD coast bitset constrains wet-quad support samples (including stitched
coarse endpoints) to zero. River ribbons are clipped to individual active
triangles and the same categorical land mask. The 72-entry / 32 MiB LRU
cap excludes pinned visible working sets; reported bytes count geometry.

The static categorical atlas encodes relative neighbor slots, not country
colors or occupation state. It uses 8×8 patterns derived from canonical
smoothed border paths and is sampled without interpolation (0.05-world-unit subcell granularity;
strategic view uses nearest canonical cells). Dynamic color
changes use the existing controller palette. The physical matte paint is a
separate low-frequency field derived from biome and elevation. The old
satellite-style terrain image/generator are removed.

Imported maps, mismatched identities and missing or corrupt derived assets use
the existing playable flat renderer rather than an unrelated world surface.
F3 and the tactical canvas diagnostics expose the fallback reason and renderer
resource counts. Runtime assets are tracked under `public/atlas/`; any local
HOI3 import stays local.
