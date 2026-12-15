import { provinceIndustrialCapacity } from './economy/industrial-core';
import { cycleSeconds } from './unit-models/pose';
import { transitionDuration } from './unit-models/animation-state';
import { Application, Container, Graphics, Sprite, Texture, Text } from 'pixi.js';
import type { World, Province, Unit } from './types';
import type { MapRaster } from './game';
import { ensureStrategy } from './politics/strategy';
import { visibleProvinceIds } from './command/plans';
import { MAP_WIDTH as W, MAP_HEIGHT as H, mapX, mapY, rasterColumn } from './map-raster';
import { TerrainScene, cameraTilt, projectSurfaceY } from './terrain-scene';
import { ATLAS_SEA_COLOR, atlasPoliticalColor } from './terrain-material';
import { MapBorders, MAX_MAP_ZOOM, simplifyBorder, type BorderPath } from './map-borders';
import { mapLod, provinceOpacity, smoothstep } from './map-lod';
import { MapDiagnostics } from './map-diagnostics';
import {
    archetypeFor,
    paletteFor,
    presetFor,
    representative,
    unitLod,
    visibleFormation,
} from './unit-models/registry';
import type { Miniature } from './unit-model-layer';
import { battleDetails } from './command/military';
import { operationCombatTargets } from './command/operations';
import { missionOf } from './types';

function storedModelPreference(key: string, fallback: boolean) {
    try {
        const v = localStorage.getItem('frontiers.models.' + key);
        return v === null ? fallback : v === 'true';
    } catch {
        return fallback;
    }
}
function saveModelPreference(key: string, value: boolean) {
    try {
        localStorage.setItem('frontiers.models.' + key, String(value));
    } catch {
        /* Storage is optional. */
    }
}

export type MapMode =
    | 'political'
    | 'terrain'
    | 'supply'
    | 'industry'
    | 'diplomacy'
    | 'infrastructure'
    | 'victory'
    | 'weather';
const terrain: Record<string, number> = {
    sea: ATLAS_SEA_COLOR,
    plains: 0x87916c,
    forest: 0x4b6a51,
    mountain: 0x918b7c,
    urban: 0xb6aaa0,
    desert: 0xc2ac76,
    jungle: 0x326b53,
    marsh: 0x65746a,
};
export class WarMap {
    app = new Application();
    scene = new Container();
    overlay = new Graphics();
    private borderLayer = new Graphics();
    private strategicBorders = new Graphics();
    private strategicReady = false;
    private borderViewKey = '';
    private borderBuilds = 0;
    private provincePaths = 0;
    private frameId = 0;
    private frameTime = 0;
    private pixiRenders = 0;
    private diagnostics?: MapDiagnostics;
    private miniatureEnabled = storedModelPreference('enabled', true);
    private modelEffects = storedModelPreference(
        'effects',
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    private modelCandidates: Miniature[] = [];
    private modelAnimationEnd = 0;
    private modelAnimationPaused = false;
    setModelAnimationPaused(paused: boolean) {
        if (paused === this.modelAnimationPaused) return;
        this.modelAnimationPaused = paused;
        this.modelPhaseAt = 0;
        this.requestFrame();
    }
    private modelWorldHour = -1;
    private modelPhase = 0;
    private modelPhaseAt = 0;
    private modelControls?: HTMLElement;
    private modelHeadings = new Map<number, number>();
    private portAnchors = new Map<number, readonly [number, number] | null>();
    private counterHits: {
        x: number;
        y: number;
        radius: number;
        province: number;
        unit: number;
    }[] = [];

    private visibleIds?: Set<number>;
    private cities: Province[] = [];
    private occupied: Province[] = [];
    private occupationLegend?: HTMLElement;
    private terrainFallback = '';
    private labelsCache = new Map<string, Text>();
    private labelOccurrences = new Map<string, number>();
    private borders!: MapBorders;
    labels = new Container();
    unitsLayer = new Container();
    private counters = new Map<number, { graphic: Graphics; style: string }>();
    base!: Sprite;
    texture!: Texture;
    canvas = document.createElement('canvas');
    ctx!: CanvasRenderingContext2D;
    zoom = 1;
    ox = 0;
    oy = 0;
    mode: MapMode = 'political';
    private countryFilter: Set<string> | null = null;
    world: World;
    selected = -1;
    unit = -1;
    selectedUnits = new Set<number>();
    draftPlan: import('./command/plans').PlanIntent | null = null;
    private selectionBox?: HTMLDivElement;
    private showSelectionBox(x: number, y: number, dx: number, dy: number) {
        if (!this.selectionBox) return;
        const el = this.selectionBox;
        el.hidden = false;
        Object.assign(el.style, {
            left: Math.min(x, x + dx) + 'px',
            top: Math.min(y, y + dy) + 'px',
            width: Math.abs(dx) + 'px',
            height: Math.abs(dy) + 'px',
        });
    }
    private hideSelectionBox() {
        if (this.selectionBox) this.selectionBox.hidden = true;
    }
    onBoxSelect: (ids: number[]) => void = () => {};
    fog = true;
    onSelect: (p: Province, u?: Unit, toggle?: boolean) => void = () => {};
    onOrder: (p: Province) => void = () => {};
    onHover: (p?: Province) => void = () => {};
    private drag: {
        x: number;
        y: number;
        ox: number;
        oy: number;
        moved: boolean;
        box: boolean;
    } | null = null;
    private ps: Map<number, Province>;
    private raster: MapRaster;
    private pixels!: Int32Array;
    private image!: ImageData;
    private terrainScene?: TerrainScene;
    private resizeObserver?: ResizeObserver;
    private readonly listeners = new AbortController();
    private readonly keys = new Set<string>();
    private zoomTarget = 1;
    private zoomAnchor = { x: 0, y: 0 };
    private lastOverlay = 0;
    private overlayTilt = 0;
    private lastPalette = '';
    private disposed = false;
    private labelBoxes: { x: number; y: number; w: number; h: number }[] = [];
    private countryLabels: { p: Province; name: string; tag: string; count: number }[] = [];
    private countryKey = '';
    constructor(w: World, raster?: MapRaster) {
        this.world = w;
        this.ps = new Map(w.provinces.map((p) => [p.id, p]));
        this.raster = raster ?? { width: 180, height: 75, ids: w.provinces.map((p) => p.id) };
    }
    async init(host: HTMLElement) {
        await this.app.init({
            resizeTo: host,
            autoStart: false,
            background: 0x000000,
            backgroundAlpha: 0,
            antialias: true,
            resolution: Math.min(devicePixelRatio, 2),
            autoDensity: true,
            preference: 'webgl',
        });
        host.appendChild(this.app.canvas);
        this.selectionBox = document.createElement('div');
        this.selectionBox.className = 'map-selection-box';
        this.selectionBox.hidden = true;
        this.selectionBox.setAttribute('aria-hidden', 'true');
        host.appendChild(this.selectionBox);
        this.app.canvas.classList.add('tactical-canvas');
        this.app.canvas.setAttribute('aria-label', 'Interactive world map');
        this.app.canvas.tabIndex = 0;
        this.diagnostics = new MapDiagnostics(host);
        this.canvas.width = Math.min(4096, Math.max(1440, this.raster.width));
        this.canvas.height = Math.round((this.canvas.width * H) / W);
        this.ctx = this.canvas.getContext('2d')!;
        this.image = this.ctx.createImageData(this.canvas.width, this.canvas.height);
        this.pixels = new Int32Array(this.canvas.width * this.canvas.height);
        for (let y = 0; y < this.canvas.height; y++) {
            const sy = Math.min(
                this.raster.height - 1,
                Math.floor(((y + 0.5) / this.canvas.height) * this.raster.height),
            );
            for (let x = 0; x < this.canvas.width; x++) {
                const sx = rasterColumn(((x + 0.5) / this.canvas.width) * W, this.raster.width);
                this.pixels[y * this.canvas.width + x] =
                    this.raster.ids[sy * this.raster.width + sx] ?? -1;
            }
        }
        this.borders = new MapBorders(this.pixels, this.canvas.width, this.canvas.height);
        this.texture = Texture.from(this.canvas);
        this.texture.source.scaleMode = 'nearest';
        this.base = new Sprite(this.texture);
        this.base.width = W;
        this.base.height = H;
        this.scene.addChild(
            this.base,
            this.strategicBorders,
            this.borderLayer,
            this.labels,
            this.overlay,
            this.unitsLayer,
        );
        this.app.stage.addChild(this.scene);
        try {
            this.terrainScene = await TerrainScene.create(
                host,
                this.canvas,
                this.world,
                this.raster,
                () => this.requestFrame(),
                this.listeners.signal,
            );
            if (this.disposed) {
                this.terrainScene.destroy();
                return;
            }
            this.base.visible = false;
        } catch (error) {
            if (this.disposed) return;
            // A second WebGL context is optional: preserve gameplay with the 2D map.
            this.terrainFallback = error instanceof Error ? error.message : String(error);
            console.warn('3D terrain unavailable; using flat map', error);
        }
        if (this.disposed) return;
        this.installModelControls(host);
        this.resizeObserver = new ResizeObserver(() => this.app.queueResize());
        this.resizeObserver.observe(host);
        this.app.renderer.on('resize', () => {
            if (!this.disposed) {
                this.transform();
                this.drawOverlay();
            }
        });
        this.redraw();
        this.focus(this.world.nations[this.world.player].capital, 3.8);
        const el = this.app.canvas;
        const signal = this.listeners.signal;
        el.addEventListener('contextmenu', (e) => e.preventDefault(), { signal });
        el.addEventListener(
            'pointerdown',
            (e) => {
                if (e.button === 0 || e.button === 1) {
                    e.preventDefault();
                    el.focus({ preventScroll: true });
                    el.setPointerCapture(e.pointerId);
                    this.zoomTarget = this.zoom;
                    this.requestFrame();
                    this.drag = {
                        x: e.offsetX,
                        y: e.offsetY,
                        ox: this.ox,
                        oy: this.oy,
                        moved: e.button === 1,
                        box: e.button === 0 && e.shiftKey,
                    };
                }
            },
            { signal },
        );
        el.addEventListener(
            'pointermove',
            (e) => {
                if (this.drag) {
                    const d = this.drag,
                        dx = e.offsetX - d.x,
                        dy = e.offsetY - d.y;
                    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
                    if (d.moved && d.box) {
                        this.showSelectionBox(d.x, d.y, dx, dy);
                        return;
                    }
                    if (d.moved) {
                        this.ox = d.ox + dx;
                        this.oy = d.oy + dy;
                        this.transform();
                        this.refreshOverlay();
                        return;
                    }
                }
                this.onHover(this.pick(e.offsetX, e.offsetY));
            },
            { signal },
        );
        el.addEventListener('pointerleave', () => this.onHover(), { signal });
        el.addEventListener(
            'pointercancel',
            () => {
                this.drag = null;
                this.hideSelectionBox();
                this.drawOverlay();
            },
            { signal },
        );
        el.addEventListener(
            'pointerup',
            (e) => {
                const hit =
                    e.button === 0
                        ? this.counterHits.find(
                              (h) =>
                                  Math.hypot(
                                      e.offsetX - (h.x * this.zoom + this.ox),
                                      e.offsetY - (h.y * this.scaleY + this.oy),
                                  ) <= h.radius,
                          )
                        : undefined;
                const miniature =
                    e.button === 0 && !hit
                        ? this.terrainScene?.modelHit(e.offsetX, e.offsetY)
                        : undefined;
                const target = hit ? { provinceId: hit.province, unitId: hit.unit } : miniature;
                const p = target ? this.ps.get(target.provinceId) : this.pick(e.offsetX, e.offsetY);
                if (e.button === 2 && p) {
                    this.onOrder(p);
                    return;
                }
                if (e.button !== 0 && e.button !== 1) return;
                const drag = this.drag;
                const moved = drag?.moved;
                if (drag?.box && moved) {
                    const x0 = Math.min(drag.x, e.offsetX),
                        x1 = Math.max(drag.x, e.offsetX),
                        y0 = Math.min(drag.y, e.offsetY),
                        y1 = Math.max(drag.y, e.offsetY);
                    const inside = (x: number, y: number) =>
                        x >= x0 && x <= x1 && y >= y0 && y <= y1;
                    const sites = new Set(
                        this.counterHits
                            .filter((h) =>
                                inside(h.x * this.zoom + this.ox, h.y * this.scaleY + this.oy),
                            )
                            .map((h) => h.province),
                    );
                    for (const c of this.modelCandidates) {
                        if (
                            inside(
                                c.x * this.zoom + this.ox,
                                this.projectedY(c.x, c.y) * this.scaleY + this.oy,
                            )
                        ) {
                            const u = this.world.units.find((u) => u.id === c.unitId);
                            if (u) sites.add(u.province);
                        }
                    }
                    const ids = this.world.units
                        .filter((u) => {
                            if (u.tag !== this.world.player || u.strength <= 0) return false;
                            if (sites.has(u.province)) return true;
                            const p = this.ps.get(u.province);
                            if (!p) return false;
                            const [x, y] = this.xy(p);
                            return inside(x * this.zoom + this.ox, y * this.scaleY + this.oy);
                        })
                        .map((u) => u.id);
                    this.drag = null;
                    this.hideSelectionBox();
                    this.onBoxSelect([...new Set(ids)]);
                    this.drawOverlay();
                    return;
                }
                this.drag = null;
                if (moved) {
                    this.drawOverlay();
                    return;
                }
                if (e.button === 0 && p) {
                    const visible =
                        !this.fog || visibleProvinceIds(this.world, this.world.player).has(p.id);
                    const stack = this.world.units.filter(
                        (u) => u.province === p.id && (visible || u.tag === this.world.player),
                    );
                    const own =
                        stack.find((u) => u.tag === this.world.player && u.kind !== 'hq') ??
                        stack.find((u) => u.tag === this.world.player);
                    this.onSelect(
                        p,
                        stack.find((u) => u.id === target?.unitId && u.strength > 0) ??
                            own ??
                            stack[0],
                        e.shiftKey,
                    );
                }
            },
            { signal },
        );
        el.addEventListener(
            'wheel',
            (e) => {
                e.preventDefault();
                this.zoomAnchor = { x: e.offsetX, y: e.offsetY };
                this.zoomTarget = this.clampZoom(this.zoomTarget * Math.exp(-e.deltaY * 0.0015));
                this.requestFrame();
            },
            { passive: false, signal },
        );
        const navigationKeys = new Set([
            'arrowleft',
            'arrowright',
            'arrowup',
            'arrowdown',
            'w',
            'a',
            's',
            'd',
        ]);
        window.addEventListener(
            'keydown',
            (e) => {
                if (e.key === 'F3') {
                    e.preventDefault();
                    if (!e.repeat) {
                        this.diagnostics?.toggle();
                    }
                    return;
                }
                const key = e.key.toLowerCase();
                if (
                    !!el.closest('[inert]') ||
                    !navigationKeys.has(key) ||
                    e.ctrlKey ||
                    e.altKey ||
                    e.metaKey ||
                    document.activeElement?.matches('input,textarea,select,[contenteditable=true]')
                )
                    return;
                e.preventDefault();
                this.keys.add(key);
                this.requestFrame();
            },
            { signal },
        );
        window.addEventListener(
            'keyup',
            (e) => {
                if (this.keys.delete(e.key.toLowerCase()) && !this.keys.size)
                    this.refreshOverlay(true);
            },
            { signal },
        );
        window.addEventListener(
            'blur',
            () => {
                if (this.keys.size) {
                    this.keys.clear();
                    this.refreshOverlay(true);
                }
            },
            { signal },
        );
        // Pixi's automatic ticker stays stopped. Draw once per invalidated frame.
        this.requestFrame();
    }
    private installModelControls(host: HTMLElement) {
        const panel = document.createElement('div');
        panel.className = 'unit-model-controls';
        Object.assign(panel.style, {
            position: 'absolute',
            top: '48px',
            left: '10px',
            zIndex: '5',
            display: 'flex',
            gap: '8px',
            alignItems: 'center',
            padding: '5px 8px',
            background: 'rgba(15,27,34,.88)',
            border: '1px solid #53676b',
            borderRadius: '4px',
            fontSize: '11px',
            color: '#dbe9df',
        });
        const control = (
            name: string,
            id: string,
            value: boolean,
            change: (value: boolean) => void,
        ) => {
            const label = document.createElement('label'),
                input = document.createElement('input');
            input.type = 'checkbox';
            input.id = id;
            input.checked = value;
            Object.assign(input.style, {
                display: 'inline-block',
                width: '13px',
                height: '13px',
                padding: '0',
                margin: '0',
                verticalAlign: 'middle',
                accentColor: '#c6ad7d',
            });
            label.style.whiteSpace = 'nowrap';
            label.append(input, document.createTextNode(' ' + name));
            panel.append(label);
            input.addEventListener('change', () => change(input.checked), {
                signal: this.listeners.signal,
            });
            return input;
        };
        const mini = control('Miniatures', 'unit-miniatures', this.miniatureEnabled, (v) => {
            this.miniatureEnabled = v;
            saveModelPreference('enabled', v);
            this.modelAnimationEnd = 0;
            this.drawOverlay();
        });
        const effects = control('Effects', 'unit-effects', this.modelEffects, (v) => {
            this.modelEffects = v;
            saveModelPreference('effects', v);
            this.modelAnimationEnd = v
                ? this.modelPhase +
                  Math.max(
                      0,
                      ...this.modelCandidates.map((c) =>
                          c.pose === 'idle'
                              ? 0
                              : cycleSeconds(c.id, c.pose) + transitionDuration(c.id),
                      ),
                  )
                : 0;
            this.requestFrame();
        });
        if (!this.terrainScene) {
            mini.disabled = true;
            effects.disabled = true;
            panel.title = '3D terrain unavailable; NATO counters remain enabled';
        }
        const legend = document.createElement('span');
        legend.className = 'occupation-legend';
        legend.textContent = '/// Occupied territory';
        legend.title = 'Controller differs from legal owner; visible territory only';
        legend.setAttribute('aria-label', 'Diagonal marks indicate occupied territory');
        legend.hidden = true;
        panel.append(legend);
        this.occupationLegend = legend;
        host.append(panel);
        this.modelControls = panel;
    }
    private portAnchor(p: Province): readonly [number, number] | undefined {
        if (p.terrain === 'sea') return [mapX(p.x), mapY(p.y)];
        // Largest operative footprint: 32 px at 8×, radius ~2 map units.
        // Require surrounding open water, not merely a water cell under the pivot.
        const water = (a: number, b: number) => {
            if (b < 0 || b >= H) return false;
            a = ((a % W) + W) % W;
            const row = Math.min(this.raster.height - 1, Math.floor((b / H) * this.raster.height));
            const cell =
                this.raster.ids[row * this.raster.width + rasterColumn(a, this.raster.width)];
            return (
                this.ps.get(cell)?.terrain === 'sea' &&
                [1, 8, 48].every((z) => (this.terrainScene?.heightAt(a, b, z) ?? 0) < 0.05)
            );
        };
        const level = unitLod(this.zoom);
        const clearance = level === 2 ? 1.4 : 2.1;
        const cacheKey = p.id * 3 + level;
        const open = (a: number, b: number) =>
            water(a, b) &&
            Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).every((t) =>
                water(a + clearance * Math.cos(t), b + clearance * Math.sin(t)),
            );
        if (!p.port) return undefined;
        if (this.portAnchors.has(cacheKey)) return this.portAnchors.get(cacheKey) ?? undefined;
        const x = mapX(p.x),
            y = mapY(p.y);
        const neighbors = p.neighbors
            .map((id) => this.ps.get(id))
            .filter((q): q is Province => q?.terrain === 'sea')
            .sort(
                (a, b) =>
                    Math.hypot(mapX(a.x) - x, mapY(a.y) - y) -
                    Math.hypot(mapX(b.x) - x, mapY(b.y) - y),
            );
        for (const sea of neighbors) {
            let dx = mapX(sea.x) - x;
            if (Math.abs(dx) > W / 2) dx -= Math.sign(dx) * W;
            const dy = mapY(sea.y) - y;
            const steps = Math.max(16, Math.min(200, Math.ceil(Math.hypot(dx, dy) * 4)));
            for (let i = 1; i <= steps; i++) {
                const a = (((x + (dx * i) / steps) % W) + W) % W,
                    b = y + (dy * i) / steps;
                if (b < 0 || b >= H) continue;
                if (open(a, b)) {
                    const result = [a, b] as const;
                    this.portAnchors.set(cacheKey, result);
                    return result;
                }
            }
        }
        // Coastal raster centroids may lie across a narrow inlet. Search nearby sea
        // in increasing radius and cache the nearest valid water footprint.
        for (let radius = 1; radius <= 12; radius += 0.5) {
            const samples = Math.ceil(radius * 12);
            for (let i = 0; i < samples; i++) {
                const angle = (i * Math.PI * 2) / samples,
                    a = (((x + radius * Math.cos(angle)) % W) + W) % W,
                    b = y + radius * Math.sin(angle);
                if (open(a, b)) {
                    const result = [a, b] as const;
                    this.portAnchors.set(cacheKey, result);
                    return result;
                }
            }
        }
        this.portAnchors.set(cacheKey, null);
        return undefined;
    }
    private miniature(
        u: Unit,
        p: Province,
        combatTarget: number | undefined,
        missionTarget: number | undefined,
        mission: boolean,
    ): Miniature | undefined {
        const point = u.kind === 'naval' ? this.portAnchor(p) : ([mapX(p.x), mapY(p.y)] as const);
        if (!point) return;
        const [x, y] = point,
            target = this.ps.get(combatTarget ?? u.order[0] ?? missionTarget ?? -1);
        let heading = this.modelHeadings.get(u.id) ?? ((u.id * 0.61803398875) % 1) * Math.PI * 2;
        if (target) {
            let dx = mapX(target.x) - x;
            if (Math.abs(dx) > W / 2) dx -= Math.sign(dx) * W;
            const dy = mapY(target.y) - y;
            if (Math.hypot(dx, dy) > 0.001) heading = Math.atan2(dx, dy);
        }
        this.modelHeadings.set(u.id, heading);
        const moving =
            ((u.progress > 0 && u.order.length > 0) || mission) &&
            u.organization > 0 &&
            u.supply > 0;
        return {
            unitId: u.id,
            provinceId: p.id,
            id: archetypeFor(u, this.world.nations[u.tag]?.industry?.models),
            kind: u.kind,
            x,
            y,
            heading,
            palette: paletteFor(u.tag),
            preset: presetFor(u.tag),
            selected: u.id === this.unit || this.selectedUnits.has(u.id),
            organization: u.organization,
            reserve: !!u.reserve,
            pose: combatTarget !== undefined ? 'combat' : moving ? 'move' : 'idle',
        };
    }
    private get tilt() {
        return this.terrainScene ? cameraTilt(this.zoom) : 0;
    }
    private get scaleY() {
        return this.zoom * Math.cos(this.tilt);
    }
    private clampZoom(z: number) {
        const fit = Math.min(this.app.screen.width / W, this.app.screen.height / H);
        return Math.max(Math.max(fit, 0.08), Math.min(MAX_MAP_ZOOM, z));
    }
    private refreshOverlay(force = false) {
        const now = performance.now();
        if (
            force ||
            now - this.lastOverlay >= 85 ||
            Math.abs(Math.tan(this.tilt) - Math.tan(this.overlayTilt)) * 10 * this.scaleY > 1
        ) {
            this.lastOverlay = now;
            this.drawOverlay(false);
        }
    }
    private moveCamera(ms: number) {
        if (this.disposed) return;
        let moved = false;
        const oldLod = mapLod(this.zoom),
            oldBorders = provinceOpacity(this.zoom) > 0,
            oldUnits = unitLod(this.zoom);
        if (Math.abs(this.zoomTarget - this.zoom) > 0.001) {
            const difference = this.zoomTarget - this.zoom;
            const z =
                Math.abs(difference) < 0.012
                    ? this.zoomTarget
                    : this.zoom + difference * (1 - Math.exp(-ms / 75));
            this.zoomAround(z, this.zoomAnchor.x, this.zoomAnchor.y);
            moved = true;
        }
        const left = this.keys.has('arrowleft') || this.keys.has('a');
        const right = this.keys.has('arrowright') || this.keys.has('d');
        const up = this.keys.has('arrowup') || this.keys.has('w');
        const down = this.keys.has('arrowdown') || this.keys.has('s');
        if (left || right || up || down) {
            const dx = Number(left) - Number(right),
                dy = Number(up) - Number(down);
            const distance = (ms * 0.75) / (dx && dy ? Math.SQRT2 : 1);
            this.ox += dx * distance;
            this.oy += dy * distance;
            moved = true;
        }
        if (moved) {
            this.transform();
            this.refreshOverlay(
                oldLod !== mapLod(this.zoom) ||
                    oldUnits !== unitLod(this.zoom) ||
                    oldBorders !== provinceOpacity(this.zoom) > 0 ||
                    (Math.abs(this.zoomTarget - this.zoom) < 0.001 && !this.keys.size),
            );
        }
    }
    private projectedY(x: number, y: number) {
        return projectSurfaceY(y, this.terrainScene?.heightAt(x, y, this.zoom) ?? 0, this.tilt);
    }
    private groundPoint(x: number, y: number) {
        const gx = (x - this.ox) / this.zoom,
            gy = (y - this.oy) / this.scaleY;
        return [
            gx,
            this.terrainScene ? this.terrainScene.unprojectY(gx, gy, this.tilt, this.zoom) : gy,
        ] as const;
    }
    private zoomAround(z: number, x: number, y: number) {
        const [gx, gy] = this.groundPoint(x, y);
        this.zoom = this.clampZoom(z);
        this.ox = x - gx * this.zoom;
        this.oy = y - this.projectedY(gx, gy) * this.scaleY;
    }
    xy(p: Province) {
        const x = mapX(p.x),
            y = mapY(p.y);
        return [x, this.projectedY(x, y)] as const;
    }
    pick(x: number, y: number) {
        const [gx, gy] = this.groundPoint(x, y);
        if (gx < 0 || gx >= W || gy < 0 || gy >= H) return;
        // A resampled imported raster may contain provinces too small for the
        // display texture; retain its full-resolution picking in that case.
        if (this.raster.width !== this.canvas.width || this.raster.height !== this.canvas.height) {
            const col = rasterColumn(gx, this.raster.width);
            const row = Math.floor((gy / H) * this.raster.height);
            return this.ps.get(this.raster.ids[row * this.raster.width + col]);
        }
        return this.ps.get(this.borders.pick(gx, gy));
    }
    focus(id: number, z = this.zoom) {
        const p = this.ps.get(id);
        if (!p) return;
        this.zoom = this.clampZoom(z);
        this.zoomTarget = this.zoom;
        const [x, y] = this.xy(p);
        this.ox = this.app.screen.width / 2 - x * this.zoom;
        this.oy = this.app.screen.height / 2 - y * this.scaleY;
        this.transform();
        this.drawOverlay();
    }
    zoomBy(factor: number) {
        this.zoomAnchor = { x: this.app.screen.width / 2, y: this.app.screen.height / 2 };
        this.zoomTarget = this.clampZoom(this.zoomTarget * factor);
        this.requestFrame();
    }
    worldView() {
        this.zoom = Math.min(this.app.screen.width / W, this.app.screen.height / H);
        this.zoomTarget = this.zoom;
        this.ox = (this.app.screen.width - W * this.zoom) / 2;
        this.oy = (this.app.screen.height - H * this.scaleY) / 2;
        this.transform();
        this.drawOverlay();
    }
    private renderTerrain(moving = false, now = 0) {
        this.app.canvas.dataset.mapZoom = this.zoom.toFixed(3);
        this.app.canvas.dataset.mapOffsetX = this.ox.toFixed(3);
        this.app.canvas.dataset.mapOffsetY = this.oy.toFixed(3);
        const active =
            !this.modelAnimationPaused &&
            this.modelEffects &&
            this.miniatureEnabled &&
            this.zoom >= 8 &&
            (this.modelPhase < this.modelAnimationEnd ||
                (moving && this.modelCandidates.some((c) => c.pose !== 'idle')));
        if (active && now > 0) {
            if (this.modelPhaseAt)
                this.modelPhase += Math.min(0.25, Math.max(0, (now - this.modelPhaseAt) / 1000));
            this.modelPhaseAt = now;
        } else this.modelPhaseAt = 0;
        const phase = this.modelPhase;
        this.terrainScene?.setModels(this.modelCandidates, {
            width: this.app.screen.width,
            height: this.app.screen.height,
            zoom: this.zoom,
            ox: this.ox,
            oy: this.oy,
            tilt: this.tilt,
            enabled: this.miniatureEnabled,
            effects: this.modelEffects,
            phase,
            animationEnd: this.modelAnimationEnd,
            animating: active && (moving || phase < this.modelAnimationEnd),
        });
        this.terrainScene?.setView(
            this.app.screen.width,
            this.app.screen.height,
            this.zoom,
            this.ox,
            this.oy,
            this.tilt,
            this.mode,
            moving,
        );
    }
    transform() {
        const bound = (offset: number, map: number, view: number) => {
            if (map <= view) return (view - map) / 2;
            const margin = Math.min(80, view * 0.15);
            return Math.max(view - map - margin, Math.min(margin, offset));
        };
        this.ox = bound(this.ox, W * this.zoom, this.app.screen.width);
        this.oy = bound(this.oy, H * this.scaleY, this.app.screen.height);
        this.scene.position.set(this.ox, this.oy);
        this.scene.scale.set(this.zoom, this.scaleY);
        this.requestFrame();
    }

    private isMoving() {
        return (
            Math.abs(this.zoomTarget - this.zoom) > 0.001 ||
            this.keys.size > 0 ||
            !!this.drag?.moved
        );
    }

    private requestFrame() {
        if (this.disposed || this.frameId) return;
        this.frameId = requestAnimationFrame((now) => this.drawFrame(now));
    }

    private drawFrame(now: number) {
        this.frameId = 0;
        if (this.disposed) return;
        // Ignore time spent idle, but preserve camera speed during slow frames.
        const interval = this.frameTime ? now - this.frameTime : 16.7;
        const delta = Math.min(200, interval);
        this.frameTime = now;
        const start = performance.now();
        this.moveCamera(delta);
        const moving = this.isMoving();
        this.renderTerrain(moving, now);
        this.app.render();
        this.pixiRenders++;
        const terrain = this.terrainScene?.diagnostics();
        const canvas = this.app.canvas;
        canvas.dataset.mapLod = mapLod(this.zoom);
        canvas.dataset.provinceOpacity = provinceOpacity(this.zoom).toFixed(3);
        canvas.dataset.provincePaths = String(this.provincePaths);
        canvas.dataset.borderBuilds = String(this.borderBuilds);
        canvas.dataset.terrainTriangles = String(terrain?.triangles ?? 0);
        canvas.dataset.terrainTotalTriangles = String(terrain?.totalTriangles ?? 0);
        canvas.dataset.terrainRiverTriangles = String(terrain?.riverTriangles ?? 0);
        canvas.dataset.terrainDrawCalls = String(terrain?.terrainDraws ?? 0);
        canvas.dataset.terrainResidentChunks = String(terrain?.residentChunks ?? 0);
        canvas.dataset.terrainActiveChunks = String(terrain?.activeChunks ?? 0);
        canvas.dataset.terrainResidentBytes = String(terrain?.residentBytes ?? 0);
        canvas.dataset.terrainCacheHits = String(terrain?.cacheHits ?? 0);
        canvas.dataset.terrainCacheMisses = String(terrain?.cacheMisses ?? 0);
        canvas.dataset.terrainCacheEvictions = String(terrain?.cacheEvictions ?? 0);
        canvas.dataset.terrainGeometries = String(terrain?.geometries ?? 0);
        canvas.dataset.terrainTextures = String(terrain?.textures ?? 0);
        canvas.dataset.terrainFallback = this.terrainFallback;
        canvas.dataset.mapCpuMs = (performance.now() - start).toFixed(3);
        canvas.dataset.unitModelLod = String(terrain?.models.lod ?? 0);
        canvas.dataset.unitModelInstances = String(terrain?.models.instances ?? 0);
        canvas.dataset.unitModelTriangles = String(terrain?.models.triangles ?? 0);
        canvas.dataset.unitModelDrawCalls = String(terrain?.models.drawCalls ?? 0);
        canvas.dataset.unitModelStacks = String(terrain?.models.stacks ?? 0);
        canvas.dataset.unitModelSubmitted = String(terrain?.models.submitted ?? 0);
        canvas.dataset.unitModelSelected = terrain?.models.selectedModel ?? '';
        canvas.dataset.unitModelSelectedHit = JSON.stringify(terrain?.models.selectedHit ?? null);
        canvas.dataset.unitModelCombatCues = String(terrain?.models.combatCues ?? 0);
        canvas.dataset.unitModelCombatVisuals = String(terrain?.models.combatVisuals ?? 0);
        canvas.dataset.unitModelDomains = JSON.stringify(terrain?.models.domains ?? {});
        canvas.dataset.unitModelLoads = String(terrain?.models.cacheLoads ?? 0);
        canvas.dataset.unitModelFallbacks = String(terrain?.models.fallbacks ?? 0);
        canvas.dataset.terrainRenders = String(terrain?.renders ?? 0);
        canvas.dataset.pixiRenders = String(this.pixiRenders);
        canvas.dataset.terrainResolution = String(terrain?.resolution ?? 1);
        this.diagnostics?.update({
            zoom: this.zoom,
            lod: mapLod(this.zoom),
            moving,
            frameMs: interval,
            cpuMs: performance.now() - start,
            triangles: terrain?.triangles ?? 0,
            drawCalls: terrain?.drawCalls ?? 0,
            resolution: terrain?.resolution ?? 1,
            borderBuilds: this.borderBuilds,
            provincePaths: this.provincePaths,
            pixiRenders: this.pixiRenders,
            models: terrain?.models,
            terrainTotal: terrain?.totalTriangles ?? 0,
            riverTriangles: terrain?.riverTriangles ?? 0,
            terrainDraws: terrain?.terrainDraws ?? 0,
            cache: terrain
                ? [
                      terrain.activeChunks,
                      terrain.residentChunks,
                      terrain.residentBytes,
                      terrain.cacheHits,
                      terrain.cacheMisses,
                      terrain.cacheEvictions,
                  ]
                : undefined,
            gpuResources: terrain ? [terrain.geometries, terrain.textures] : undefined,
            fallback: this.terrainFallback,
        });
        if (
            moving ||
            (!this.modelAnimationPaused &&
                this.miniatureEnabled &&
                this.modelEffects &&
                this.zoom >= 8 &&
                this.modelPhase < this.modelAnimationEnd)
        )
            this.requestFrame();
        else {
            this.frameTime = 0;
            // moveCamera/overlay may have queued a duplicate frame from inside this frame.
            if (this.frameId) {
                cancelAnimationFrame(this.frameId);
                this.frameId = 0;
            }
        }
    }

    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.listeners.abort();
        if (this.frameId) cancelAnimationFrame(this.frameId);
        this.selectionBox?.remove();
        this.diagnostics?.destroy();
        this.modelControls?.remove();
        for (const label of this.labelsCache.values()) label.destroy();
        this.labelsCache.clear();
        this.resizeObserver?.disconnect();
        this.terrainScene?.destroy();
        this.keys.clear();
        this.app.destroy(true, { children: true, texture: true, textureSource: true });
    }
    setMode(mode: MapMode) {
        this.mode = mode;
        this.redraw();
    }
    setCountryFilter(tags: Set<string> | null) {
        this.countryFilter = tags;
    }
    color(p: Province) {
        if (this.countryFilter && p.terrain !== 'sea' && !this.countryFilter.has(p.controller))
            return 0x454e50;
        if (p.terrain === 'sea' && this.mode !== 'weather') return terrain.sea;
        switch (this.mode) {
            case 'terrain':
                return terrain[p.terrain];
            case 'supply':
                return (
                    (Math.round(160 * (1 - p.supply / 100)) << 16) |
                    (Math.round(75 + (125 * p.supply) / 100) << 8) |
                    65
                );
            case 'industry':
                return provinceIndustrialCapacity(p) ? 0xd9ae5b : 0x555e61;
            case 'infrastructure':
                return 0x20332c + Math.round(p.infrastructure * 1.6) * 0x10100;
            case 'victory':
                return p.vp ? 0xd1ae5c : 0x565e68;
            case 'weather':
                return { clear: 0x7d916e, rain: 0x66879b, snow: 0xd9e1e4, storm: 0x594e83 }[
                    ensureStrategy(this.world).weather[p.id] ?? 'clear'
                ];
            case 'diplomacy': {
                const n = this.world.nations[this.world.player],
                    other = this.world.nations[p.controller];
                return p.controller === n.tag
                    ? 0x65a085
                    : this.world.wars.includes([n.tag, p.controller].sort().join(':'))
                      ? 0xc15a50
                      : n.faction && n.faction === other?.faction
                        ? 0x699ec4
                        : 0x777e81;
            }
            default:
                return atlasPoliticalColor(this.world.nations[p.controller]?.color ?? 0x777777);
        }
    }
    redraw() {
        const palette = new Map<number, number>();
        for (const p of this.world.provinces) palette.set(p.id, this.color(p));
        const countryKey = this.world.provinces.map((p) => p.controller).join(',');
        if (countryKey !== this.countryKey) {
            this.countryKey = countryKey;
            this.rebuildCountryLabels();
            this.strategicReady = false;
            this.borderViewKey = '';
        }
        const key =
            this.mode +
            '|' +
            this.world.provinces
                .map((p) => palette.get(p.id) + ':' + p.controller + ':' + p.owner)
                .join(',');
        if (key === this.lastPalette) {
            this.drawOverlay();
            return;
        }
        this.lastPalette = key;
        const buf = this.image.data,
            ids = this.pixels;
        const maxId = Math.max(...this.ps.keys(), 0),
            useDense = maxId < 1000000;
        const lut = useDense ? new Int32Array(maxId + 1).fill(terrain.sea) : null;
        if (lut) for (const [id, color] of palette) if (id >= 0) lut[id] = color;
        for (let i = 0; i < ids.length; i++) {
            const id = ids[i],
                c = id >= 0 ? (lut?.[id] ?? palette.get(id) ?? terrain.sea) : terrain.sea;
            const k = i * 4;
            buf[k] = (c >>> 16) & 255;
            buf[k + 1] = (c >>> 8) & 255;
            buf[k + 2] = c & 255;
            buf[k + 3] = 255;
        }
        this.ctx.putImageData(this.image, 0, 0);
        if (this.terrainScene) {
            this.terrainScene.updateTexture();
        } else this.texture.source.update();
        this.drawOverlay();
    }
    private rebuildCountryLabels() {
        this.countryLabels = [];
        for (const nation of Object.values(this.world.nations)) {
            const capital = this.ps.get(nation.capital);
            if (!capital || capital.controller !== nation.tag) continue;
            const queue = [capital],
                seen = new Set([capital.id]);
            const origin = mapX(capital.x);
            const relativeX = (p: Province) => ((mapX(p.x) - origin + W * 1.5) % W) - W / 2;
            let sx = 0,
                sy = 0;
            for (let i = 0; i < queue.length; i++) {
                const p = queue[i];
                sx += relativeX(p);
                sy += p.y;
                for (const id of p.neighbors) {
                    if (seen.has(id)) continue;
                    const q = this.ps.get(id);
                    if (!q || q.terrain === 'sea' || q.controller !== nation.tag) continue;
                    seen.add(id);
                    queue.push(q);
                }
            }
            const x = sx / queue.length,
                y = sy / queue.length;
            const distance = (p: Province) => (relativeX(p) - x) ** 2 + ((p.y - y) * 4) ** 2;
            const p = queue.reduce((best, q) => (distance(q) < distance(best) ? q : best), capital);
            this.countryLabels.push({ p, name: nation.name, tag: nation.tag, count: queue.length });
        }
        this.countryLabels.sort((a, b) => b.count - a.count);
    }
    private labelOverlaps(box: { x: number; y: number; w: number; h: number }) {
        return this.labelBoxes.some(
            (b) =>
                box.x < b.x + b.w &&
                box.x + box.w > b.x &&
                box.y < b.y + b.h &&
                box.y + box.h > b.y,
        );
    }
    private label(
        text: string,
        x: number,
        y: number,
        size: number,
        color = 0xffeac1,
        centered = false,
        avoidOverlap = false,
    ) {
        // Rasterize at screen size rather than magnifying tiny world-space glyphs.
        const fontSize = Math.max(9, Math.min(19, size * this.zoom));
        const w = text.length * fontSize * 0.63 + 4,
            h = fontSize * 1.4;
        const box = {
            x: x * this.zoom + this.ox - (centered ? w / 2 : 0),
            y: y * this.scaleY + this.oy - (centered ? h / 2 : 0),
            w,
            h,
        };
        if (avoidOverlap && this.labelOverlaps(box)) return false;
        this.labelBoxes.push(box);
        const baseKey = [text, Math.round(fontSize), color, centered].join('|');
        const occurrence = this.labelOccurrences.get(baseKey) ?? 0;
        this.labelOccurrences.set(baseKey, occurrence + 1);
        const key = baseKey + '|' + occurrence;
        let t = this.labelsCache.get(key);
        if (!t) {
            t = new Text({
                text,
                resolution: Math.min(devicePixelRatio, 2),
                style: {
                    fontFamily: 'system-ui',
                    fontSize: Math.round(fontSize),
                    fontWeight: '600',
                    fill: color,
                    stroke: { color: 0x18272c, width: 2 },
                    padding: 2,
                },
            });
            if (centered) t.anchor.set(0.5);
            this.labelsCache.set(key, t);
            this.labels.addChild(t);
        }
        t.visible = true;
        t.scale.set(1 / this.zoom, 1 / this.scaleY);
        t.position.set(x, y);
        return true;
    }
    private drawStrategicBorders() {
        this.borderLayer.visible = false;
        this.borderViewKey = '';
        this.strategicBorders.visible = true;
        this.provincePaths = 0;
        if (this.strategicReady) return;
        this.strategicReady = true;
        this.borderBuilds++;
        const layer = this.strategicBorders;
        layer.clear();
        const coast: BorderPath[] = [],
            national: BorderPath[] = [];
        for (const path of this.borders.paths) {
            const a = this.ps.get(path.a),
                b = this.ps.get(path.b);
            if (!a || !b) continue;
            if ((a.terrain === 'sea') !== (b.terrain === 'sea')) coast.push(path);
            else if (a.terrain !== 'sea' && a.controller !== b.controller) national.push(path);
        }
        // A global tabletop uses native one-pixel lines: triangulated round
        // joins over the entire world caused a 5x software-renderer regression.
        // Regional views retain the wider screen-space strokes.
        const stroke = (paths: BorderPath[], color: number, alpha: number) => {
            for (const path of paths) {
                const points = simplifyBorder(path.points, 0.65);
                layer.moveTo(points[0], points[1]);
                for (let i = 2; i < points.length; i += 2) layer.lineTo(points[i], points[i + 1]);
            }
            if (paths.length) layer.stroke({ color, alpha, pixelLine: true });
        };
        stroke(coast, 0x344c55, 0.68);
        stroke(national, 0x303b34, 1);
    }
    private drawBorderPath(graphics: Graphics, path: BorderPath) {
        const { points } = path;
        graphics.moveTo(points[0], this.projectedY(points[0], points[1]));
        for (let i = 2; i < points.length; i += 2) {
            const x = points[i - 2],
                y = points[i - 1],
                X = points[i],
                Y = points[i + 1];
            // Drape even long straight runs over the relief rather than cutting across it.
            const steps =
                this.zoom >= 3 ? Math.max(1, Math.ceil(Math.hypot(X - x, Y - y) / 0.55)) : 1;
            for (let j = 1; j <= steps; j++) {
                const a = x + ((X - x) * j) / steps,
                    b = y + ((Y - y) * j) / steps;
                graphics.lineTo(a, this.projectedY(a, b));
            }
        }
    }
    private drawBorders() {
        if (mapLod(this.zoom) === 'strategic') {
            this.drawStrategicBorders();
            return;
        }
        this.strategicBorders.visible = false;
        this.borderLayer.visible = true;
        const key = [
            this.zoom,
            this.ox,
            this.oy,
            this.app.screen.width,
            this.app.screen.height,
        ].join(':');
        if (key === this.borderViewKey) return;
        this.borderViewKey = key;
        this.borderBuilds++;
        const layer = this.borderLayer;
        layer.clear();
        const left = -this.ox / this.zoom - 2,
            right = (this.app.screen.width - this.ox) / this.zoom + 2;
        const top = -this.oy / this.scaleY - 3,
            bottom = (this.app.screen.height - this.oy) / this.scaleY + 9;
        const visible = this.borders.query(left, top, right, bottom);
        const countries: BorderPath[] = [],
            provinces: BorderPath[] = [],
            coast: BorderPath[] = [],
            sea: BorderPath[] = [];
        const opacity = provinceOpacity(this.zoom);
        for (const path of visible) {
            const a = this.ps.get(path.a),
                b = this.ps.get(path.b);
            if (!a || !b) continue; // Do not outline the artificial map rectangle.
            const aSea = a.terrain === 'sea',
                bSea = b.terrain === 'sea';
            if (aSea !== bSea) coast.push(path);
            else if (aSea) {
                if (opacity > 0) sea.push(path);
            } else if (a.controller !== b.controller) countries.push(path);
            else if (opacity > 0) provinces.push(path);
        }
        const stroke = (paths: BorderPath[], color: number, width: number, alpha: number) => {
            if (!paths.length || alpha <= 0) return;
            for (const path of paths) this.drawBorderPath(layer, path);
            layer.stroke({
                color,
                width: width / Math.sqrt(this.zoom * this.scaleY),
                alpha,
                cap: 'round',
                join: 'round',
            });
        };
        this.provincePaths = provinces.length + sea.length;
        stroke(sea, 0x344c55, 0.7, 0.2 * opacity);
        stroke(coast, 0x344c55, 1.0, 0.72);
        stroke(provinces, 0x344039, 1.0, 0.68 * opacity);
        stroke(countries, 0x30372e, 2.1, 0.95);
    }
    drawOverlay(worldChanged = true) {
        if (worldChanged) {
            this.visibleIds = this.fog
                ? visibleProvinceIds(this.world, this.world.player)
                : undefined;
            this.cities = this.world.provinces.filter((p) => p.vp > 0);
            this.occupied = this.world.provinces.filter(
                (p) =>
                    p.terrain !== 'sea' &&
                    p.owner !== p.controller &&
                    !!p.owner &&
                    !!p.controller &&
                    (!this.visibleIds || this.visibleIds.has(p.id)),
            );
        }
        this.overlayTilt = this.tilt;
        this.overlay.clear();
        const previous = new Map(this.modelCandidates.map((c) => [c.unitId, c.pose]));
        this.modelCandidates = [];
        this.counterHits = [];
        const miniatures = !!this.terrainScene && this.miniatureEnabled && this.zoom >= 8;
        // Only actual frontline participants animate combat; reserves do not fire.
        const engaged = new Map<number, number>();
        if (miniatures) {
            for (const [id, target] of operationCombatTargets(this.world)) engaged.set(id, target);
            const units = new Map(this.world.units.map((u) => [u.id, u]));
            for (const battle of battleDetails(this.world)) {
                const attackers = battle.kind === 'land' ? battle.attackerFront : battle.attackers;
                const defenders = battle.kind === 'land' ? battle.defenderFront : battle.defenders;
                for (const id of attackers) engaged.set(id, battle.target);
                const opponent = attackers
                    .map((id) => units.get(id))
                    .find((u) => u && u.province !== battle.target);
                for (const id of defenders) engaged.set(id, opponent?.province ?? battle.target);
            }
        }
        for (const counter of this.counters.values()) counter.graphic.visible = false;
        this.drawBorders();
        this.labelBoxes = [];
        this.labelOccurrences.clear();
        for (const label of this.labelsCache.values()) label.visible = false;
        const size = Math.min(1 / Math.sqrt(this.zoom), 24 / (7 * this.zoom));
        const viewport = (p: Province) => {
            const [x, y] = this.xy(p);
            return (
                x * this.zoom + this.ox > -40 &&
                x * this.zoom + this.ox < this.app.screen.width + 40 &&
                y * this.scaleY + this.oy > -40 &&
                y * this.scaleY + this.oy < this.app.screen.height + 40
            );
        };
        if (this.zoom < 2.8) {
            for (const label of this.countryLabels) {
                if (
                    !viewport(label.p) ||
                    (this.zoom < 0.9 && label.count < 90 && label.tag !== this.world.player)
                )
                    continue;
                const [x, y] = this.xy(label.p);
                const name = label.count >= 140 ? label.name.toUpperCase() : label.tag;
                this.label(
                    name,
                    x,
                    y,
                    (label.count >= 140 ? 14 : 11) / this.zoom,
                    0xeee1c4,
                    true,
                    true,
                );
            }
        }
        const visible = this.visibleIds;
        const groups = new Map<string, Unit[]>();
        const selectedProvince = this.world.units.find(
            (u) => u.id === this.unit || this.selectedUnits.has(u.id),
        )?.province;
        for (const u of this.world.units) {
            if (!visibleFormation(u, this.world.player, visible)) continue;
            const p = this.ps.get(u.province);
            if (!p || !viewport(p) || (this.zoom < 0.9 && u.id !== this.unit)) continue;
            const [x, y] = this.xy(p);
            const key =
                mapLod(this.zoom) === 'strategic'
                    ? u.province === selectedProvince
                        ? 'selected'
                        : u.tag +
                          ':' +
                          Math.floor((x * this.zoom) / 36) +
                          ':' +
                          Math.floor((y * this.scaleY) / 36)
                    : String(u.province);
            const list = groups.get(key) ?? [];
            list.push(u);
            groups.set(key, list);
        }
        const stackBadges: { x: number; y: number; pixels: number; count: number }[] = [];
        const stackedProvinces = new Set<number>();
        for (const list of groups.values()) {
            const u =
                (miniatures
                    ? representative(
                          list.some((u) => u.id === this.unit || this.selectedUnits.has(u.id))
                              ? list
                              : list.some((u) => engaged.has(u.id))
                                ? list.filter((u) => engaged.has(u.id))
                                : list,
                          this.unit,
                          this.world.player,
                      )
                    : undefined) ??
                list.find((u) => u.id === this.unit || this.selectedUnits.has(u.id)) ??
                list.find((u) => u.tag === this.world.player && u.kind !== 'hq') ??
                list[0];
            const p = this.ps.get(u.province);
            if (!p) continue;
            const candidate = miniatures
                ? this.miniature(u, p, engaged.get(u.id), missionOf(u)?.target, !!missionOf(u))
                : undefined;
            if (candidate) this.modelCandidates.push(candidate);
            const [x, y0] = this.xy(p),
                y = y0 + (candidate ? (this.zoom >= 20 ? 25 : 17) : -8) / this.scaleY;
            const color = this.world.nations[u.tag]?.color ?? 0x999999;
            const pixels = candidate ? 10 : Math.max(5, Math.round(7 * size * this.zoom));
            const style = [
                color,
                u.kind,
                u.id === this.unit || this.selectedUnits.has(u.id),
                pixels,
            ].join(':');
            let counter = this.counters.get(u.id);
            if (!counter) {
                counter = { graphic: new Graphics(), style: '' };
                this.counters.set(u.id, counter);
                this.unitsLayer.addChild(counter.graphic);
            }
            const g = counter.graphic;
            if (counter.style !== style) {
                counter.style = style;
                g.clear();
                g.rect(-pixels * 0.8, -pixels * 0.5, pixels * 1.6, pixels)
                    .fill(color)
                    .stroke({
                        color:
                            u.id === this.unit || this.selectedUnits.has(u.id)
                                ? 0xffdc86
                                : 0x1e2c32,
                        width: u.id === this.unit || this.selectedUnits.has(u.id) ? 2 : 1.1,
                    });
                if (u.kind === 'land') {
                    g.moveTo(-pixels * 0.6, -pixels * 0.35)
                        .lineTo(pixels * 0.6, pixels * 0.35)
                        .moveTo(pixels * 0.6, -pixels * 0.35)
                        .lineTo(-pixels * 0.6, pixels * 0.35)
                        .stroke({ color: 0x18272c, width: 1.1 });
                } else if (u.kind === 'hq') {
                    g.rect(-pixels * 0.4, -pixels * 0.25, pixels * 0.8, pixels * 0.5).stroke({
                        color: 0x18272c,
                        width: 1.1,
                    });
                } else if (u.kind === 'air') {
                    g.moveTo(0, -pixels * 0.37)
                        .lineTo(0, pixels * 0.37)
                        .moveTo(-pixels * 0.55, pixels * 0.06)
                        .lineTo(0, -pixels * 0.16)
                        .lineTo(pixels * 0.55, pixels * 0.06)
                        .stroke({ color: 0x18272c, width: 1.2 });
                } else {
                    g.moveTo(-pixels * 0.55, 0)
                        .lineTo(-pixels * 0.35, pixels * 0.25)
                        .lineTo(pixels * 0.35, pixels * 0.25)
                        .lineTo(pixels * 0.55, 0)
                        .lineTo(-pixels * 0.55, 0)
                        .moveTo(0, -pixels * 0.32)
                        .lineTo(0, 0)
                        .stroke({ color: 0x18272c, width: 1.2 });
                }
            }
            g.visible = true;
            if (u.id === this.unit || this.selectedUnits.has(u.id))
                this.unitsLayer.setChildIndex(g, this.unitsLayer.children.length - 1);
            g.position.set(x, y);
            if (miniatures)
                this.counterHits.push({
                    x,
                    y,
                    radius: Math.max(9, pixels),
                    province: p.id,
                    unit: u.id,
                });
            g.scale.set(1 / this.zoom, 1 / this.scaleY);
            this.labelBoxes.push({
                x: x * this.zoom + this.ox - pixels * 0.8 - 2,
                y: y * this.scaleY + this.oy - pixels * 0.5 - 2,
                w: pixels * 1.6 + 4,
                h: pixels + 4,
            });
            if (candidate)
                this.labelBoxes.push({
                    x: candidate.x * this.zoom + this.ox - 21,
                    y: this.projectedY(candidate.x, candidate.y) * this.scaleY + this.oy - 25,
                    w: 42,
                    h: 46,
                });
            stackedProvinces.add(p.id);
            if (list.length > 1 && this.zoom >= 0.9)
                stackBadges.push({ x, y, pixels, count: list.length });
        }
        // Formation totals are mandatory; try nonoverlapping positions after all
        // counter/model bounds are known, and never suppress a total.
        for (const { x, y, pixels, count } of stackBadges) {
            const offsets = [
                [pixels * 0.8 + 5, pixels * 0.5 + 4],
                [-pixels * 0.8 - 17, pixels * 0.5 + 4],
                [pixels * 0.8 + 24, 0],
            ];
            if (
                !offsets.some(([dx, dy]) =>
                    this.label(
                        String(count),
                        x + dx / this.zoom,
                        y + dy / this.scaleY,
                        6 * size,
                        0xffffff,
                        false,
                        true,
                    ),
                )
            ) {
                const [dx, dy] = offsets[0];
                this.label(
                    String(count),
                    x + dx / this.zoom,
                    y + dy / this.scaleY,
                    6 * size,
                    0xffffff,
                );
            }
        }
        this.app.canvas.dataset.stackCountLabels = String(stackBadges.length);
        const occupationCells = new Set<string>();
        if (this.mode === 'political')
            for (const p of this.occupied) {
                if (!viewport(p) || (this.countryFilter && !this.countryFilter.has(p.controller)))
                    continue;
                const [x, y] = this.xy(p);
                const key =
                    Math.floor((x * this.zoom + this.ox) / 18) +
                    ':' +
                    Math.floor((y * this.scaleY + this.oy) / 18);
                if (occupationCells.has(key)) continue;
                occupationCells.add(key);
                const stacked = stackedProvinces.has(p.id);
                const offsets = stacked
                    ? [
                          [-36, 12],
                          [-36, -10],
                          [24, -22],
                          [0, 38],
                      ]
                    : [
                          [-5, -6],
                          [-18, 9],
                          [12, -12],
                      ];
                const sx = x * this.zoom + this.ox,
                    sy = y * this.scaleY + this.oy;
                const [dx, dy] =
                    offsets.find(
                        ([dx, dy]) =>
                            !this.labelOverlaps({ x: sx + dx - 2, y: sy + dy - 2, w: 14, h: 9 }),
                    ) ?? offsets[0];
                const a = x + dx / this.zoom,
                    b = y + dy / this.scaleY;
                this.labelBoxes.push({ x: sx + dx - 2, y: sy + dy - 2, w: 14, h: 9 });
                if (stacked)
                    this.overlay
                        .rect(
                            a - 2 / this.zoom,
                            b - 2 / this.scaleY,
                            14 / this.zoom,
                            9 / this.scaleY,
                        )
                        .fill(0xe4d5ad);
                for (let i = 0; i < 3; i++)
                    this.overlay
                        .moveTo(a + (i * 3) / this.zoom, b + 4 / this.scaleY)
                        .lineTo(a + (i * 3 + 3) / this.zoom, b);
                this.overlay.stroke({
                    color: 0x30372e,
                    width: 1.4 / Math.sqrt(this.zoom * this.scaleY),
                    alpha: 0.9,
                });
            }
        if (this.occupationLegend) this.occupationLegend.hidden = occupationCells.size === 0;
        this.app.canvas.dataset.occupationMarkers = String(occupationCells.size);
        const drawCity = (p: Province) => {
            if (!viewport(p) || (this.zoom < 2.8 && p.vp < 10)) return;
            const [x, y] = this.xy(p);
            this.overlay.circle(x, y, 1.3 * size).fill(0xffe7ac);
            if (this.zoom <= 2.8) return;
            const preferred = miniatures ? 31 : 24;
            const place = (dx: number, dy: number, avoidOverlap = true) =>
                this.label(
                    p.name,
                    x + dx / this.zoom,
                    y + dy / this.scaleY,
                    7 * size,
                    0xffeac1,
                    false,
                    avoidOverlap,
                );
            if (place(preferred, 4)) return;
            // Give command-relevant city names alternatives outside the counter,
            // miniature and mandatory formation-count reservations.
            if (p.id === this.selected || stackedProvinces.has(p.id)) {
                const fontSize = Math.max(9, Math.min(19, 7 * size * this.zoom));
                const textWidth = p.name.length * fontSize * 0.63 + 4;
                const offsets = [
                    [44, -12],
                    [-textWidth - 36, 4],
                    [-textWidth / 2, -48],
                    [-textWidth / 2, 62],
                ];
                if (offsets.some(([dx, dy]) => place(dx, dy))) return;
                // The selected city must remain named even in a dense cluster.
                if (p.id === this.selected) place(44, -12, false);
            }
        };
        // Reserve the selected city's label before optional neighboring names.
        const selectedCity = this.cities.find((p) => p.id === this.selected);
        if (selectedCity) drawCity(selectedCity);
        for (const p of this.cities) if (p !== selectedCity) drawCity(p);
        const tick = worldChanged && this.modelWorldHour !== this.world.hour;
        if (tick) this.modelWorldHour = this.world.hour;
        if (miniatures && this.modelEffects) {
            let duration = 0;
            for (const c of this.modelCandidates) {
                const changed = previous.get(c.unitId) !== c.pose;
                if (c.pose !== 'idle' && (changed || tick))
                    duration = Math.max(
                        duration,
                        cycleSeconds(c.id, c.pose) + transitionDuration(c.id),
                    );
                else if (changed && previous.has(c.unitId))
                    duration = Math.max(duration, transitionDuration(c.id));
            }
            if (duration)
                this.modelAnimationEnd = Math.max(
                    this.modelAnimationEnd,
                    this.modelPhase + duration,
                );
        }
        const plans = [
            ...(this.world.plans?.plans ?? []),
            ...(this.draftPlan
                ? [{ ...this.draftPlan, tag: this.world.player, color: 0xf2d88c }]
                : []),
        ];
        for (const plan of plans) {
            if (plan.tag !== this.world.player) continue;
            const color =
                typeof plan.color === 'number' ? plan.color : parseInt(plan.color.slice(1), 16);
            for (const id of plan.front) {
                const p = this.ps.get(id);
                if (!p) continue;
                for (const path of this.borders.forProvince(id))
                    this.drawBorderPath(this.overlay, path);
                this.overlay.stroke({ color, width: 2 * size });
            }
            if (plan.stance === 'attack' && plan.front.length) {
                for (const id of plan.objectives) {
                    const dest = this.ps.get(id);
                    if (!dest) continue;
                    const origins = plan.front.flatMap((id) => {
                        const p = this.ps.get(id);
                        return p ? [p] : [];
                    });
                    const origin = origins.sort(
                        (a, b) =>
                            Math.hypot(a.x - dest.x, a.y - dest.y) -
                                Math.hypot(b.x - dest.x, b.y - dest.y) || a.id - b.id,
                    )[0];
                    if (!origin || Math.abs(mapX(dest.x) - mapX(origin.x)) > W / 2) continue;
                    const [x, y] = this.xy(origin),
                        [dx, dy] = this.xy(dest);
                    const angle = Math.atan2(dy - y, dx - x),
                        head = 7 * size;
                    this.overlay
                        .moveTo(x, y)
                        .lineTo(dx, dy)
                        .moveTo(
                            dx - head * Math.cos(angle - 0.45),
                            dy - head * Math.sin(angle - 0.45),
                        )
                        .lineTo(dx, dy)
                        .lineTo(
                            dx - head * Math.cos(angle + 0.45),
                            dy - head * Math.sin(angle + 0.45),
                        )
                        .stroke({ color, width: 2 * size, alpha: 0.9 });
                }
            }
            for (const id of plan.objectives) {
                const p = this.ps.get(id);
                if (!p) continue;
                const [x, y] = this.xy(p);
                this.overlay.circle(x, y, 5 * size).stroke({ color, width: 2 * size });
                if (viewport(p)) this.label(plan.name, x + 5 * size, y, 8 * size, color);
            }
        }
        const p = this.ps.get(this.selected);
        if (p) {
            const [x, y] = this.xy(p);
            for (const path of this.borders.forProvince(p.id))
                this.drawBorderPath(this.overlay, path);
            this.overlay.stroke({
                color: 0xffd68c,
                width: 2.5 / Math.sqrt(this.zoom * this.scaleY),
                cap: 'round',
                join: 'round',
            });
            this.overlay
                .circle(x, y, Math.max(2 / this.zoom, 2.5 * size))
                .stroke({ color: 0xffd68c, width: 1.5 / this.zoom });
        }
        const u = this.world.units.find((u) => u.id === this.unit || this.selectedUnits.has(u.id));
        if (u) {
            const p = this.ps.get(u.province);
            if (p) {
                const [x, y] = this.xy(p);
                this.overlay.moveTo(x, y);
                let prev = p;
                for (const id of u.order) {
                    const q = this.ps.get(id);
                    if (q) {
                        const [a, b] = this.xy(q);
                        if (Math.abs(mapX(q.x) - mapX(prev.x)) < W / 2) this.overlay.lineTo(a, b);
                        else this.overlay.moveTo(a, b);
                        prev = q;
                    }
                }
                this.overlay.stroke({ color: 0xf6d783, width: 1.8 / this.zoom });
            }
        }
        if (this.labelsCache.size > 384) {
            for (const [key, label] of this.labelsCache) {
                if (!label.visible) {
                    this.labelsCache.delete(key);
                    label.destroy();
                }
                if (this.labelsCache.size <= 384) break;
            }
        }
        if (this.counters.size > 512) {
            for (const [id, counter] of this.counters) {
                if (!counter.graphic.visible) {
                    this.counters.delete(id);
                    counter.graphic.destroy();
                }
                if (this.counters.size <= 512) break;
            }
        }
        this.requestFrame();
    }
}
