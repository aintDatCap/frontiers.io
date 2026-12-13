import {
    BufferGeometry,
    CanvasTexture,
    Color,
    DataTexture,
    Float32BufferAttribute,
    BufferAttribute,
    Group,
    LinearFilter,
    NearestFilter,
    Mesh,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    NoColorSpace,
    RedFormat,
    WebGLRenderer,
} from 'three';
import type { MapMode } from './map';
import { UnitModelLayer, type Miniature, type ModelView } from './unit-model-layer';
import {
    ATLAS_BACKGROUND_COLOR,
    createTerrainMaterial,
    createRiverMaterial,
    politicalWeight,
} from './terrain-material';
import { mapLod, smoothstep, terrainResolution, type MapLod } from './map-lod';
import type { World } from './types';
import type { MapRaster } from './game';
import { MAP_WIDTH as W, MAP_HEIGHT as H, mapX, mapY } from './map-raster';
import { loadAtlas, type AtlasAssets } from './atlas-assets';
import {
    ATLAS_TILE,
    ATLAS_COLS,
    ATLAS_ROWS,
    ATLAS_HEIGHT_LIMIT,
    levelCounts,
    type AtlasBounds,
    type AtlasStride,
} from './atlas-surface';

const DISTANCE = 1000;
const CACHE_COUNT = 72,
    CACHE_BYTES = 32 * 1024 * 1024;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function cameraTilt(zoom: number) {
    return (smoothstep(4, 12, zoom) * Math.PI) / 6;
}
export function projectSurfaceY(y: number, height: number, tilt: number) {
    return y - height * Math.tan(tilt);
}
interface RiverSegment {
    x: number;
    y: number;
    X: number;
    Y: number;
    major: boolean;
}
interface Resident {
    ground: Mesh<BufferGeometry, ShaderMaterial>;
    river?: Mesh<BufferGeometry, ShaderMaterial>;
    bytes: number;
    triangles: number;
    used: number;
}

/** Single opaque atlas material and bounded visible indexed mesh cache.
 * Asset validation is completed before allocating the optional GL context. */
export class TerrainScene {
    private readonly scene = new Scene();
    private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
    private readonly modelLayer: UnitModelLayer;
    private readonly texture: CanvasTexture;
    private readonly physical: DataTexture;
    private readonly lookup: DataTexture;
    private readonly patterns: DataTexture;
    private readonly ground: ShaderMaterial;
    private readonly riverMaterial: ShaderMaterial;
    private readonly groundGroup = new Group();
    private readonly riverGroup = new Group();
    private readonly riverSegments = new Map<number, RiverSegment[]>();
    private readonly cache = new Map<string, Resident>();
    private activeKeys = new Set<string>();
    private activeLod: MapLod = 'strategic';
    private pixelRatio = 1;
    private viewKey = '';
    private textureRevision = 0;
    private modelChanged = false;
    private width = 0;
    private height = 0;
    private disposed = false;
    private residentBytes = 0;
    private cacheHits = 0;
    private cacheMisses = 0;
    private cacheEvictions = 0;
    private submittedTriangles = 0;
    private submittedRiverTriangles = 0;
    private submittedTerrainDraws = 0;
    private frame = 0;
    renderCount = 0;

    static async create(
        host: HTMLElement,
        canvas: HTMLCanvasElement,
        world: World,
        raster: MapRaster,
        invalidate: () => void = () => {},
        signal?: AbortSignal,
    ) {
        const assets = await loadAtlas(world, raster, signal);
        signal?.throwIfAborted();
        const renderer = new WebGLRenderer({
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
        });
        try {
            const max = renderer.capabilities.maxTextureSize;
            if (
                canvas.width !== assets.manifest.raster.width ||
                canvas.height !== assets.manifest.raster.height ||
                max <
                    Math.max(
                        canvas.width,
                        canvas.height,
                        assets.manifest.patterns.width,
                        assets.manifest.patterns.height,
                        W,
                        H,
                    )
            )
                throw Error('Strategic Atlas texture capacity unavailable');
            return new TerrainScene(host, canvas, renderer, assets, invalidate);
        } catch (error) {
            renderer.dispose();
            renderer.forceContextLoss();
            renderer.domElement.remove();
            throw error;
        }
    }

    private constructor(
        host: HTMLElement,
        canvas: HTMLCanvasElement,
        readonly renderer: WebGLRenderer,
        private readonly assets: AtlasAssets,
        invalidate: () => void,
    ) {
        this.scene.background = new Color(ATLAS_BACKGROUND_COLOR);
        this.texture = new CanvasTexture(canvas);
        this.texture.colorSpace = NoColorSpace;
        this.texture.flipY = false;
        this.texture.magFilter = NearestFilter;
        this.texture.minFilter = NearestFilter;
        this.texture.generateMipmaps = false;
        this.physical = new DataTexture(assets.paint, W, H);
        this.physical.colorSpace = NoColorSpace;
        this.physical.flipY = true;
        this.physical.magFilter = LinearFilter;
        this.physical.minFilter = LinearFilter;
        this.physical.needsUpdate = true;
        this.lookup = new DataTexture(
            assets.lookup,
            assets.manifest.raster.width,
            assets.manifest.raster.height,
        );
        this.lookup.needsUpdate = true;
        this.patterns = new DataTexture(
            assets.patterns,
            assets.manifest.patterns.width,
            assets.manifest.patterns.height,
            RedFormat,
        );
        this.patterns.needsUpdate = true;
        for (const t of [this.lookup, this.patterns]) {
            t.colorSpace = NoColorSpace;
            t.flipY = false;
            t.magFilter = NearestFilter;
            t.minFilter = NearestFilter;
            t.generateMipmaps = false;
            t.unpackAlignment = 1;
        }
        this.ground = createTerrainMaterial(
            this.texture,
            this.physical,
            this.lookup,
            this.patterns,
            assets.manifest.patterns.tilesPerRow,
        );
        this.riverMaterial = createRiverMaterial(
            this.lookup,
            this.patterns,
            assets.manifest.patterns.tilesPerRow,
        );
        this.scene.add(this.groundGroup, this.riverGroup);
        this.indexRivers();
        this.modelLayer = new UnitModelLayer(this.scene, invalidate, (x, y, zoom) =>
            this.heightAt(x, y, zoom),
        );
        renderer.domElement.className = 'terrain-canvas';
        renderer.domElement.setAttribute('aria-hidden', 'true');
        host.prepend(renderer.domElement);
    }

    heightAt(x: number, y: number, zoom = 48) {
        return this.assets.surface.heightAt(x, y, zoom);
    }
    unprojectY(x: number, y: number, tilt: number, zoom: number) {
        return this.assets.surface.unprojectY(x, y, tilt, zoom);
    }
    private isLand(x: number, y: number) {
        if (x < 0 || x >= W || y < 0 || y >= H) return false;
        const { raster, patterns } = this.assets.manifest;
        const fx = (x / W) * raster.width,
            fy = (y / H) * raster.height;
        let col = Math.floor(fx),
            row = Math.floor(fy);
        const offset = (row * raster.width + col) * 4,
            b = this.assets.lookup;
        const patch = b[offset] + b[offset + 1] * 256 + b[offset + 2] * 65536;
        if (patch) {
            const px = (patch % patterns.tilesPerRow) * 8 + Math.floor((fx - col) * 8);
            const py = Math.floor(patch / patterns.tilesPerRow) * 8 + Math.floor((fy - row) * 8);
            const slot = this.assets.patterns[py * patterns.width + px];
            col = clamp(col + (slot % 3) - 1, 0, raster.width - 1);
            row = clamp(row + Math.floor(slot / 3) - 1, 0, raster.height - 1);
        }
        return b[(row * raster.width + col) * 4 + 3] === 255;
    }
    private indexRivers() {
        for (const line of this.assets.rivers) {
            let length = 0;
            for (let i = 1; i < line.length; i++) {
                const dx = mapX(line[i][0]) - mapX(line[i - 1][0]);
                if (Math.abs(dx) < W / 2)
                    length += Math.hypot(dx, mapY(line[i][1]) - mapY(line[i - 1][1]));
            }
            const major = length >= 16;
            for (let i = 1; i < line.length; i++) {
                const ax = mapX(line[i - 1][0]),
                    ay = mapY(line[i - 1][1]),
                    bx = mapX(line[i][0]),
                    by = mapY(line[i][1]);
                if (Math.abs(bx - ax) > W / 2) continue;
                const distance = Math.hypot(bx - ax, by - ay);
                if (distance < 0.001) continue;
                const count = Math.ceil(distance / 0.35);
                for (let j = 0; j < count; j++) {
                    const a = j / count,
                        b = (j + 1) / count;
                    const x = ax + (bx - ax) * a,
                        y = ay + (by - ay) * a,
                        X = ax + (bx - ax) * b,
                        Y = ay + (by - ay) * b;
                    const mx = (x + X) / 2,
                        my = (y + Y) / 2;
                    if (
                        ![
                            [x, y],
                            [mx, my],
                            [X, Y],
                        ].some(([a, b]) => this.isLand(a, b))
                    )
                        continue;
                    const key =
                        Math.floor(my / ATLAS_TILE) * ATLAS_COLS + Math.floor(mx / ATLAS_TILE);
                    let segments = this.riverSegments.get(key);
                    if (!segments) {
                        segments = [];
                        this.riverSegments.set(key, segments);
                    }
                    segments.push({ x, y, X, Y, major });
                }
            }
        }
    }
    private riverMesh(index: number, lod: MapLod) {
        if (lod === 'strategic') return;
        const segments = this.riverSegments.get(index);
        if (!segments?.length) return;
        const vertices: number[] = [];
        for (const { x, y, X, Y, major } of segments) {
            if (lod === 'operational' && !major) continue;
            const distance = Math.hypot(X - x, Y - y),
                nx = (-(Y - y) / distance) * 0.035,
                ny = ((X - x) / distance) * 0.035;
            const ribbon = this.assets.surface.drapePolygon(
                [
                    [x + nx, y + ny],
                    [x - nx, y - ny],
                    [X - nx, Y - ny],
                    [X + nx, Y + ny],
                ],
                lod,
                0.028,
            );
            for (let i = 0; i < ribbon.length; i += 9) {
                // Clip at the categorical shoreline in the fragment shader below.
                vertices.push(...ribbon.slice(i, i + 9));
            }
        }
        if (!vertices.length) return;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
        geometry.computeBoundingSphere();
        const mesh = new Mesh(geometry, this.riverMaterial);
        mesh.onBeforeRender = () => {
            this.submittedRiverTriangles += vertices.length / 9;
        };
        return mesh;
    }
    private acquire(
        key: string,
        bounds: AtlasBounds,
        lod: MapLod,
        stride: AtlasStride,
        index = -1,
    ) {
        const cached = this.cache.get(key);
        if (cached) {
            cached.used = this.frame;
            this.cacheHits++;
            return cached;
        }
        this.cacheMisses++;
        const { positions, normals, uv, indices } = this.assets.surface.buffers(
            bounds,
            lod,
            stride,
        );
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(positions, 3));
        geometry.setAttribute('normal', new BufferAttribute(normals, 3));
        geometry.setAttribute('uv', new BufferAttribute(uv, 2));
        geometry.setIndex(new BufferAttribute(indices, 1));
        geometry.computeBoundingSphere();
        const ground = new Mesh(geometry, this.ground);
        const triangles = indices.length / 3;
        ground.onBeforeRender = () => {
            this.submittedTriangles += triangles;
            this.submittedTerrainDraws++;
        };
        const river = this.riverMesh(index, lod);
        const bytes =
            levelCounts(bounds, stride).bytes +
            (river?.geometry.attributes.position.array.byteLength ?? 0);
        const entry = { ground, river, triangles, bytes, used: this.frame };
        this.groundGroup.add(ground);
        if (river) this.riverGroup.add(river);
        this.cache.set(key, entry);
        this.residentBytes += bytes;
        return entry;
    }
    private evict(key: string, entry: Resident) {
        this.groundGroup.remove(entry.ground);
        entry.ground.geometry.dispose();
        if (entry.river) {
            this.riverGroup.remove(entry.river);
            entry.river.geometry.dispose();
        }
        this.cache.delete(key);
        this.residentBytes -= entry.bytes;
        this.cacheEvictions++;
    }
    private updateVisible(
        width: number,
        height: number,
        zoom: number,
        ox: number,
        oy: number,
        tilt: number,
    ) {
        const lod = mapLod(zoom);
        const needed = new Set<string>();
        const add = (key: string, bounds: AtlasBounds, stride: AtlasStride, index?: number) => {
            needed.add(key);
            const entry = this.acquire(key, bounds, lod, stride, index);
            entry.ground.visible = true;
            if (entry.river) entry.river.visible = true;
        };
        if (lod === 'strategic') add('strategic', [0, 0, W, H], 12);
        else {
            const sy = zoom * Math.cos(tilt),
                margin = ATLAS_HEIGHT_LIMIT * Math.tan(tilt) + 2;
            const left = clamp(Math.floor((-ox / zoom - 1) / ATLAS_TILE), 0, ATLAS_COLS - 1);
            const right = clamp(
                Math.floor(((width - ox) / zoom + 1) / ATLAS_TILE),
                0,
                ATLAS_COLS - 1,
            );
            const top = clamp(Math.floor((-oy / sy - margin) / ATLAS_TILE), 0, ATLAS_ROWS - 1);
            const bottom = clamp(
                Math.floor(((height - oy) / sy + margin) / ATLAS_TILE),
                0,
                ATLAS_ROWS - 1,
            );
            for (let y = top; y <= bottom; y++)
                for (let x = left; x <= right; x++) {
                    const index = y * ATLAS_COLS + x,
                        c = this.assets.manifest.chunks[index];
                    add(lod + ':' + index, c.bounds, c.levels[lod].stride, index);
                }
        }
        for (const key of this.activeKeys)
            if (!needed.has(key)) {
                const entry = this.cache.get(key);
                if (entry) {
                    entry.ground.visible = false;
                    if (entry.river) entry.river.visible = false;
                }
            }
        this.activeKeys = needed;
        this.activeLod = lod;
        if (this.cache.size > CACHE_COUNT || this.residentBytes > CACHE_BYTES) {
            const old = [...this.cache]
                .filter(([key]) => !needed.has(key))
                .sort((a, b) => a[1].used - b[1].used);
            for (const [key, entry] of old) {
                if (this.cache.size <= CACHE_COUNT && this.residentBytes <= CACHE_BYTES) break;
                this.evict(key, entry);
            }
        }
    }
    setModels(candidates: readonly Miniature[], view: ModelView) {
        this.modelChanged = this.modelLayer.update(candidates, view) || this.modelChanged;
    }
    modelHit(x: number, y: number) {
        return this.modelLayer.hit(x, y);
    }
    setView(
        width: number,
        height: number,
        zoom: number,
        ox: number,
        oy: number,
        tilt: number,
        mode: MapMode,
        moving = false,
    ) {
        if (this.disposed || width <= 0 || height <= 0) return;
        const ratio = terrainResolution(zoom, moving, window.devicePixelRatio);
        const key = [width, height, zoom, ox, oy, tilt, mode, ratio, this.textureRevision].join(
            ':',
        );
        if (key === this.viewKey && !this.modelChanged) return;
        this.modelChanged = false;
        this.viewKey = key;
        this.frame++;
        if (ratio !== this.pixelRatio) {
            this.pixelRatio = ratio;
            this.renderer.setPixelRatio(ratio);
        }
        if (width !== this.width || height !== this.height) {
            this.width = width;
            this.height = height;
            this.renderer.setSize(width, height, false);
        }
        const cx = (width / 2 - ox) / zoom,
            cy = (height / 2 - oy) / (zoom * Math.cos(tilt));
        this.camera.left = -width / zoom / 2;
        this.camera.right = width / zoom / 2;
        this.camera.top = height / zoom / 2;
        this.camera.bottom = -height / zoom / 2;
        this.camera.position.set(cx, -cy - DISTANCE * Math.sin(tilt), DISTANCE * Math.cos(tilt));
        this.camera.lookAt(cx, -cy, 0);
        this.camera.updateProjectionMatrix();
        this.updateVisible(width, height, zoom, ox, oy, tilt);
        this.ground.uniforms.politicalMix.value = politicalWeight(mode, zoom);
        this.ground.uniforms.thematic.value = mode === 'political' || mode === 'terrain' ? 0 : 1;
        this.ground.uniforms.refine.value = zoom >= 4 ? 1 : 0;
        this.riverGroup.visible = (mode === 'political' || mode === 'terrain') && zoom >= 6;
        this.riverMaterial.uniforms.alpha.value = smoothstep(6, 12, zoom) * 0.82;
        this.submittedTriangles = 0;
        this.submittedRiverTriangles = 0;
        this.submittedTerrainDraws = 0;
        this.renderer.render(this.scene, this.camera);
        this.renderCount++;
    }
    diagnostics() {
        return {
            lod: this.activeLod,
            resolution: this.pixelRatio,
            triangles: this.submittedTriangles,
            totalTriangles: this.assets.manifest.totals[this.activeLod],
            riverTriangles: this.submittedRiverTriangles,
            terrainDraws: this.submittedTerrainDraws,
            drawCalls: this.renderer.info.render.calls,
            renders: this.renderCount,
            residentChunks: this.cache.size,
            residentBytes: this.residentBytes,
            activeChunks: this.activeKeys.size,
            cacheHits: this.cacheHits,
            cacheMisses: this.cacheMisses,
            cacheEvictions: this.cacheEvictions,
            geometries: this.renderer.info.memory.geometries,
            textures: this.renderer.info.memory.textures,
            models: this.modelLayer.diagnostics(),
        };
    }
    updateTexture() {
        this.texture.needsUpdate = true;
        this.textureRevision++;
    }
    destroy() {
        if (this.disposed) return;
        this.disposed = true;
        this.modelLayer.dispose();
        for (const [key, entry] of this.cache) this.evict(key, entry);
        this.ground.dispose();
        this.riverMaterial.dispose();
        for (const texture of [this.texture, this.physical, this.lookup, this.patterns])
            texture.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        this.renderer.domElement.remove();
    }
}
