import {
    BufferGeometry,
    CanvasTexture,
    Color,
    DataTexture,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    MeshBasicMaterial,
    OrthographicCamera,
    PlaneGeometry,
    Scene,
    ShaderMaterial,
    NoColorSpace,
    TextureLoader,
    WebGLRenderer,
    type Texture,
} from 'three';
import type { MapMode } from './map';
import { UnitModelLayer, type Miniature, type ModelView } from './unit-model-layer';
import { ATLAS_BACKGROUND_COLOR, createTerrainMaterial, politicalWeight } from './terrain-material';
import { mapLod, smoothstep, terrainResolution, type MapLod } from './map-lod';
import type { Province, World } from './types';
import type { MapRaster } from './game';
import { MAP_WIDTH as W, MAP_HEIGHT as H, mapX, mapY, rasterColumn } from './map-raster';

const NX = 720,
    NY = 300;
const DEM_WIDTH = 1440,
    DEM_HEIGHT = 600;
const MAX_HEIGHT = 12;
const DISTANCE = 1000;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Orthographic at strategic zoom, progressively inclined at tactical zoom. */
export function cameraTilt(zoom: number): number {
    const t = smoothstep(4, 12, zoom);
    return t * (Math.PI / 6);
}

export function projectSurfaceY(y: number, height: number, tilt: number): number {
    return y - height * Math.tan(tilt);
}

/** Intersect the north/south orthographic camera ray with the heightfield.
 * Scan towards the camera first to resolve occluding slopes consistently. */
export function unprojectSurfaceY(
    x: number,
    y: number,
    tilt: number,
    heightAt: (x: number, y: number) => number,
): number {
    const span = MAX_HEIGHT * Math.tan(tilt);
    if (span < 0.001) return y;
    let upper = y + span;
    for (let i = 1; i <= 16; i++) {
        const lower = y + span * (1 - i / 16);
        if (projectSurfaceY(lower, heightAt(x, lower), tilt) <= y) {
            let a = lower,
                b = upper;
            for (let j = 0; j < 10; j++) {
                const mid = (a + b) / 2;
                if (projectSurfaceY(mid, heightAt(x, mid), tilt) > y) b = mid;
                else a = mid;
            }
            return (a + b) / 2;
        }
        upper = lower;
    }
    return y;
}

type RiverLines = number[][][];
interface TerrainAssets {
    elevation?: Uint16Array;
    rivers: RiverLines;
}
let assetsPromise: Promise<TerrainAssets> | undefined;
function loadAssets(): Promise<TerrainAssets> {
    return (assetsPromise ??= Promise.all([
        fetch('/elevation.bin')
            .then(async (response) => {
                if (!response.ok) return undefined;
                const buffer = await response.arrayBuffer();
                if (buffer.byteLength !== DEM_WIDTH * DEM_HEIGHT * 2) return undefined;
                // The serialized DEM is explicitly little endian.
                const source = new DataView(buffer);
                const values = new Uint16Array(DEM_WIDTH * DEM_HEIGHT);
                for (let i = 0; i < values.length; i++) values[i] = source.getUint16(i * 2, true);
                return values;
            })
            .catch(() => undefined),
        fetch('/rivers.json')
            .then(async (response) => (response.ok ? ((await response.json()) as RiverLines) : []))
            .catch(() => [] as RiverLines),
    ]).then(([elevation, rivers]) => ({ elevation, rivers })));
}

const naturalColors: Record<Province['terrain'], number> = {
    plains: 0x89966b,
    forest: 0x435f40,
    mountain: 0xa39b88,
    urban: 0x9c9885,
    desert: 0xc3aa77,
    jungle: 0x395e42,
    marsh: 0x71866c,
    sea: 0x405966,
};

/** Continuous physical terrain, with a separate political texture and heightfield. */
export class TerrainScene {
    readonly renderer: WebGLRenderer;
    private readonly scene = new Scene();
    private readonly modelLayer: UnitModelLayer;
    private modelChanged = false;
    private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
    private readonly heights = new Float32Array((NX + 1) * (NY + 1));
    private readonly groundLods: Record<MapLod, Group> = {
        strategic: new Group(),
        operational: new Group(),
        tactical: new Group(),
    };
    private readonly rivers = new Group();
    private readonly majorRivers = new Group();
    private activeLod: MapLod = 'strategic';
    private pixelRatio = 1;
    private viewKey = '';
    private textureRevision = 0;
    renderCount = 0;
    private readonly texture: CanvasTexture;
    private readonly geometries: BufferGeometry[] = [];
    private readonly materials: (MeshBasicMaterial | ShaderMaterial)[] = [];
    private readonly ground: ShaderMaterial;
    private readonly physical: Texture;
    private readonly biome: DataTexture;
    private riverMaterial?: MeshBasicMaterial;
    private width = 0;
    private height = 0;
    private disposed = false;

    static async create(
        host: HTMLElement,
        canvas: HTMLCanvasElement,
        world: World,
        raster: MapRaster,
        invalidate: () => void = () => {},
    ) {
        const [assets, imagery] = await Promise.all([
            loadAssets(),
            world.mapSource === 'local-hoi3'
                ? Promise.resolve(undefined)
                : new TextureLoader().loadAsync('/terrain.webp').catch(() => undefined),
        ]);
        return new TerrainScene(host, canvas, world, raster, assets, imagery, invalidate);
    }

    private constructor(
        host: HTMLElement,
        canvas: HTMLCanvasElement,
        world: World,
        raster: MapRaster,
        assets: TerrainAssets,
        imagery?: Texture,
        invalidate: () => void = () => {},
    ) {
        this.modelLayer = new UnitModelLayer(this.scene, invalidate, (x, y, zoom) =>
            this.heightAt(x, y, zoom),
        );
        this.renderer = new WebGLRenderer({
            antialias: true,
            alpha: false,
            powerPreference: 'high-performance',
        });

        this.renderer.domElement.className = 'terrain-canvas';
        this.renderer.domElement.setAttribute('aria-hidden', 'true');
        host.prepend(this.renderer.domElement);
        this.scene.background = new Color(ATLAS_BACKGROUND_COLOR);
        const provinces = new Map(world.provinces.map((p) => [p.id, p]));
        const at = (x: number, y: number): Province | undefined => {
            if (x < 0 || x > W || y < 0 || y > H) return undefined;
            const row = clamp(Math.floor((y / H) * raster.height), 0, raster.height - 1);
            return provinces.get(raster.ids[row * raster.width + rasterColumn(x, raster.width)]);
        };
        const dem = world.mapSource === 'local-hoi3' ? undefined : assets.elevation;

        for (let row = 0; row <= NY; row++)
            for (let col = 0; col <= NX; col++) {
                const x = (col / NX) * W,
                    y = (row / NY) * H,
                    p = at(x, y);
                let h = 0;
                if (p && p.terrain !== 'sea') {
                    if (dem) {
                        const sy = clamp(Math.floor((y / H) * DEM_HEIGHT), 0, DEM_HEIGHT - 1);
                        const meters = dem[sy * DEM_WIDTH + rasterColumn(x, DEM_WIDTH)];
                        h = MAX_HEIGHT * Math.pow(clamp(meters / 9000, 0, 1), 0.85);
                    } else {
                        const noise =
                            0.5 +
                            0.5 * Math.sin(x * 0.31 + y * 0.12) * Math.sin(y * 0.44 - x * 0.17);
                        h =
                            (p.terrain === 'mountain' ? 5.8 : p.terrain === 'desert' ? 1.1 : 0.35) *
                            noise;
                    }
                }
                const i = row * (NX + 1) + col;
                this.heights[i] = h;
            }

        this.texture = new CanvasTexture(canvas);
        this.texture.colorSpace = NoColorSpace;
        this.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        const maskWidth = Math.min(3600, raster.width),
            maskHeight = Math.min(1500, raster.height);
        const maskBytes = new Uint8Array(maskWidth * maskHeight * 4);
        const fallback = document.createElement('canvas');
        fallback.width = maskWidth;
        fallback.height = maskHeight;
        const context = fallback.getContext('2d')!;
        const image = context.createImageData(maskWidth, maskHeight);
        for (let y = 0; y < maskHeight; y++)
            for (let x = 0; x < maskWidth; x++) {
                const p = at(((x + 0.5) / maskWidth) * W, ((y + 0.5) / maskHeight) * H);
                const kind = p?.terrain ?? 'sea',
                    i = (y * maskWidth + x) * 4;
                maskBytes[i] = kind === 'forest' || kind === 'jungle' ? 255 : 0;
                maskBytes[i + 1] = kind === 'desert' ? 255 : 0;
                maskBytes[i + 2] = kind === 'mountain' ? 255 : 0;
                maskBytes[i + 3] = kind === 'sea' ? 0 : 255;
                const color = naturalColors[kind];
                image.data[i] = color >>> 16;
                image.data[i + 1] = (color >>> 8) & 255;
                image.data[i + 2] = color & 255;
                image.data[i + 3] = 255;
            }
        context.putImageData(image, 0, 0);
        this.biome = new DataTexture(maskBytes, maskWidth, maskHeight);
        this.biome.flipY = true;
        this.biome.magFilter = LinearFilter;
        this.biome.minFilter = LinearMipmapLinearFilter;
        this.biome.generateMipmaps = true;
        this.biome.needsUpdate = true;
        const maxTexture = this.renderer.capabilities.maxTextureSize;
        if (
            imagery &&
            (!(imagery.image instanceof HTMLImageElement) ||
                imagery.image.width > maxTexture ||
                imagery.image.height > maxTexture)
        ) {
            imagery.dispose();
            imagery = undefined;
        }
        this.physical = imagery ?? new CanvasTexture(fallback);
        this.physical.colorSpace = NoColorSpace;
        this.physical.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
        this.ground = createTerrainMaterial(this.texture, this.physical, this.biome, !!imagery);
        this.materials.push(this.ground);
        this.buildGround();
        this.scene.add(this.rivers, this.majorRivers);
        if (world.mapSource !== 'local-hoi3') this.buildRivers(assets.rivers, at);
    }

    private buildGround() {
        // At strategic scale the baked atlas already contains shaded relief.
        const flat = new PlaneGeometry(W, H, 120, 50);
        flat.translate(W / 2, -H / 2, 0);
        this.groundLods.strategic.add(new Mesh(flat, this.ground));
        this.geometries.push(flat);
        // All chunks share global UVs and height samples. Normals are calculated
        // using neighbors in the global grid, so lighting has no tile seams.
        for (const lod of ['operational', 'tactical'] as const) {
            const stride = lod === 'operational' ? 2 : 1,
                tile = 30;
            for (let y = 0; y < NY; y += tile)
                for (let x = 0; x < NX; x += tile) {
                    const sx = Math.min(tile, NX - x),
                        sy = Math.min(tile, NY - y);
                    const cols = sx / stride,
                        rows = sy / stride;
                    const geometry = new PlaneGeometry((sx * W) / NX, (sy * H) / NY, cols, rows);
                    const pos = geometry.attributes.position,
                        uv = geometry.attributes.uv,
                        normal = geometry.attributes.normal;
                    const sample = (a: number, b: number) =>
                        this.heights[clamp(b, 0, NY) * (NX + 1) + clamp(a, 0, NX)];
                    for (let r = 0; r <= rows; r++)
                        for (let c = 0; c <= cols; c++) {
                            const gx = x + c * stride,
                                gy = y + r * stride,
                                i = r * (cols + 1) + c;
                            pos.setXYZ(i, (gx * W) / NX, (-gy * H) / NY, sample(gx, gy));
                            uv.setXY(i, gx / NX, 1 - gy / NY);
                            const dx =
                                (sample(gx + stride, gy) - sample(gx - stride, gy)) /
                                ((2 * stride * W) / NX);
                            const dy =
                                (sample(gx, gy + stride) - sample(gx, gy - stride)) /
                                ((2 * stride * H) / NY);
                            const norm = Math.hypot(dx, dy, 1);
                            normal.setXYZ(i, -dx / norm, dy / norm, 1 / norm);
                        }
                    geometry.computeBoundingSphere();
                    this.groundLods[lod].add(new Mesh(geometry, this.ground));
                    this.geometries.push(geometry);
                }
        }
        for (const group of Object.values(this.groundLods)) this.scene.add(group);
    }

    heightAt(x: number, y: number, zoom = 48): number {
        if (x < 0 || x > W || y < 0 || y > H || mapLod(zoom) === 'strategic') return 0;
        const stride = mapLod(zoom) === 'operational' ? 2 : 1;
        const gx = ((x / W) * NX) / stride,
            gy = ((y / H) * NY) / stride;
        const ix = Math.min(NX / stride - 1, Math.floor(gx)),
            iy = Math.min(NY / stride - 1, Math.floor(gy));
        const fx = gx - ix,
            fy = gy - iy,
            i = iy * stride * (NX + 1) + ix * stride;
        const a = this.heights[i],
            b = this.heights[i + stride],
            c = this.heights[i + stride * (NX + 1)],
            d = this.heights[i + stride * (NX + 2)];
        return fx + fy <= 1
            ? a + (b - a) * fx + (c - a) * fy
            : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
    }

    private buildRivers(lines: RiverLines, at: (x: number, y: number) => Province | undefined) {
        const tiles = new Map<string, number[]>(),
            majorTiles = new Map<string, number[]>();
        const append = (target: Map<string, number[]>, x: number, y: number, points: number[]) => {
            const key = Math.floor(x / 60) + ':' + Math.floor(y / 60);
            let vertices = target.get(key);
            if (!vertices) {
                vertices = [];
                target.set(key, vertices);
            }
            vertices.push(...points);
        };
        for (const line of lines) {
            let totalLength = 0;
            for (let i = 1; i < line.length; i++) {
                const dx = mapX(line[i][0]) - mapX(line[i - 1][0]);
                if (Math.abs(dx) < W / 2)
                    totalLength += Math.hypot(dx, mapY(line[i][1]) - mapY(line[i - 1][1]));
            }
            const major = totalLength >= 16;
            for (let i = 1; i < line.length; i++) {
                const [lonA, latA] = line[i - 1],
                    [lonB, latB] = line[i];
                const ax = mapX(lonA),
                    ay = mapY(latA),
                    bx = mapX(lonB),
                    by = mapY(latB);
                if (Math.abs(bx - ax) > W / 2) continue;
                const distance = Math.hypot(bx - ax, by - ay);
                if (distance < 0.001) continue;
                const steps = Math.ceil(distance / 0.75),
                    halfWidth = 0.035;
                const nx = (-(by - ay) / distance) * halfWidth,
                    ny = ((bx - ax) / distance) * halfWidth;

                for (let j = 0; j < steps; j++) {
                    const a = j / steps,
                        b = (j + 1) / steps;
                    const x = ax + (bx - ax) * a,
                        y = ay + (by - ay) * a,
                        X = ax + (bx - ax) * b,
                        Y = ay + (by - ay) * b;
                    if (
                        at((x + X) / 2, (y + Y) / 2)?.terrain === 'sea' ||
                        !at((x + X) / 2, (y + Y) / 2)
                    )
                        continue;
                    const ribbon = (zoom: number) => {
                        const point = (a: number, b: number) => [
                            a,
                            -b,
                            this.heightAt(a, b, zoom) + 0.035,
                        ];
                        const p = point(x + nx, y + ny),
                            q = point(x - nx, y - ny),
                            r = point(X + nx, Y + ny),
                            s = point(X - nx, Y - ny);
                        return [...p, ...q, ...r, ...q, ...s, ...r];
                    };
                    append(tiles, x, y, ribbon(48));
                    if (major) append(majorTiles, x, y, ribbon(8));
                }
            }
        }
        const material = new MeshBasicMaterial({
            color: 0x527f89,
            side: DoubleSide,
            transparent: true,
            depthWrite: false,
            forceSinglePass: true,
        });
        this.riverMaterial = material;
        for (const [chunks, group] of [
            [tiles, this.rivers],
            [majorTiles, this.majorRivers],
        ] as const) {
            for (const vertices of chunks.values()) {
                const geometry = new BufferGeometry();
                geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
                geometry.computeBoundingSphere();
                group.add(new Mesh(geometry, material));
                this.geometries.push(geometry);
            }
        }
        this.materials.push(material);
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
        this.activeLod = mapLod(zoom);
        for (const [lod, group] of Object.entries(this.groundLods))
            group.visible = lod === this.activeLod;
        this.ground.uniforms.strategic.value = 1 - smoothstep(3.2, 4, zoom);
        this.ground.uniforms.politicalMix.value = politicalWeight(mode, zoom);
        this.ground.uniforms.detail.value = smoothstep(4, 18, zoom);
        const showTerrain = mode === 'political' || mode === 'terrain';
        this.rivers.visible = showTerrain && this.activeLod === 'tactical';
        this.majorRivers.visible = showTerrain && this.activeLod === 'operational' && zoom >= 6;
        if (this.riverMaterial) this.riverMaterial.opacity = smoothstep(6, 12, zoom) * 0.82;
        this.renderer.render(this.scene, this.camera);
        this.renderCount++;
    }

    diagnostics() {
        return {
            lod: this.activeLod,
            resolution: this.pixelRatio,
            triangles: this.renderer.info.render.triangles,
            drawCalls: this.renderer.info.render.calls,
            renders: this.renderCount,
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
        for (const geometry of this.geometries) geometry.dispose();
        for (const material of this.materials) material.dispose();
        this.texture.dispose();
        this.physical.dispose();
        this.biome.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        this.renderer.domElement.remove();
    }
}
