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
import { createTerrainMaterial, politicalWeight, smoothstep } from './terrain-material';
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
  const t = clamp((zoom - 0.9) / 5.1, 0, 1);
  return t * t * (3 - 2 * t) * (Math.PI / 6);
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
  sea: 0x31576a,
};

/** Continuous physical terrain, with a separate political texture and heightfield. */
export class TerrainScene {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  private readonly heights = new Float32Array((NX + 1) * (NY + 1));
  private readonly rivers = new Group();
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
  ) {
    const [assets, imagery] = await Promise.all([
      loadAssets(),
      world.mapSource === 'local-hoi3'
        ? Promise.resolve(undefined)
        : new TextureLoader().loadAsync('/terrain.webp').catch(() => undefined),
    ]);
    return new TerrainScene(host, canvas, world, raster, assets, imagery);
  }

  private constructor(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    world: World,
    raster: MapRaster,
    assets: TerrainAssets,
    imagery?: Texture,
  ) {
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.domElement.className = 'terrain-canvas';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    host.prepend(this.renderer.domElement);
    this.scene.background = new Color(0x172b3a);
    const provinces = new Map(world.provinces.map((p) => [p.id, p]));
    const at = (x: number, y: number): Province | undefined => {
      if (x < 0 || x > W || y < 0 || y > H) return undefined;
      const row = clamp(Math.floor((y / H) * raster.height), 0, raster.height - 1);
      return provinces.get(raster.ids[row * raster.width + rasterColumn(x, raster.width)]);
    };
    const dem = world.mapSource === 'local-hoi3' ? undefined : assets.elevation;
    const geometry = new PlaneGeometry(W, H, NX, NY);
    geometry.translate(W / 2, -H / 2, 0);
    const positions = geometry.attributes.position;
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
            const noise = 0.5 + 0.5 * Math.sin(x * 0.31 + y * 0.12) * Math.sin(y * 0.44 - x * 0.17);
            h = (p.terrain === 'mountain' ? 5.8 : p.terrain === 'desert' ? 1.1 : 0.35) * noise;
          }
        }
        const i = row * (NX + 1) + col;
        this.heights[i] = h;
        positions.setZ(i, h);
      }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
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
    this.scene.add(new Mesh(geometry, this.ground));
    this.geometries.push(geometry);
    this.materials.push(this.ground);
    this.scene.add(this.rivers);
    if (world.mapSource !== 'local-hoi3') this.buildRivers(assets.rivers, at);
  }

  heightAt(x: number, y: number): number {
    if (x < 0 || x > W || y < 0 || y > H) return 0;
    const gx = (x / W) * NX,
      gy = (y / H) * NY;
    const ix = Math.min(NX - 1, Math.floor(gx)),
      iy = Math.min(NY - 1, Math.floor(gy));
    const fx = gx - ix,
      fy = gy - iy,
      i = iy * (NX + 1) + ix;
    const a = this.heights[i],
      b = this.heights[i + 1],
      c = this.heights[i + NX + 1],
      d = this.heights[i + NX + 2];
    // Same diagonal as Three's PlaneGeometry triangles.
    return fx + fy <= 1
      ? a + (b - a) * fx + (c - a) * fy
      : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
  }

  private buildRivers(lines: RiverLines, at: (x: number, y: number) => Province | undefined) {
    const vertices: number[] = [];
    for (const line of lines) {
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
        const point = (x: number, y: number) => [x, -y, this.heightAt(x, y) + 0.035];
        for (let j = 0; j < steps; j++) {
          const a = j / steps,
            b = (j + 1) / steps;
          const x = ax + (bx - ax) * a,
            y = ay + (by - ay) * a,
            X = ax + (bx - ax) * b,
            Y = ay + (by - ay) * b;
          if (at((x + X) / 2, (y + Y) / 2)?.terrain === 'sea' || !at((x + X) / 2, (y + Y) / 2))
            continue;
          const p = point(x + nx, y + ny),
            q = point(x - nx, y - ny),
            r = point(X + nx, Y + ny),
            s = point(X - nx, Y - ny);
          vertices.push(...p, ...q, ...r, ...q, ...s, ...r);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    const material = new MeshBasicMaterial({
      color: 0x527f89,
      side: DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    this.riverMaterial = material;
    this.rivers.add(new Mesh(geometry, material));
    this.geometries.push(geometry);
    this.materials.push(material);
  }

  setView(
    width: number,
    height: number,
    zoom: number,
    ox: number,
    oy: number,
    tilt: number,
    mode: MapMode,
  ) {
    if (this.disposed || width <= 0 || height <= 0) return;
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
    this.ground.uniforms.politicalMix.value = politicalWeight(mode, zoom);
    this.ground.uniforms.detail.value = smoothstep(2, 18, zoom);
    const showTerrain = mode === 'political' || mode === 'terrain';
    this.rivers.visible = showTerrain && zoom >= 3;
    if (this.riverMaterial) this.riverMaterial.opacity = smoothstep(3, 10, zoom) * 0.82;
    this.renderer.render(this.scene, this.camera);
  }

  updateTexture() {
    this.texture.needsUpdate = true;
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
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
