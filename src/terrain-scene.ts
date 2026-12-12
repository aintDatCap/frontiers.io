import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
} from 'three';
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

const random = (seed: number) => {
  let n = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};

/** Real GPU heightfield with shared political texture, low-poly instanced
 * vegetation and dunes, and geographic river ribbons. Rendering is on-demand;
 * the independent Pixi tactical overlay is aligned to the same projection. */
export class TerrainScene {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  private readonly heights = new Float32Array((NX + 1) * (NY + 1));
  private readonly details = new Group();
  private readonly rivers = new Group();
  private readonly texture: CanvasTexture;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: (MeshBasicMaterial | MeshLambertMaterial)[] = [];
  private readonly instances: InstancedMesh[] = [];
  private width = 0;
  private height = 0;
  private disposed = false;

  static async create(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    world: World,
    raster: MapRaster,
  ) {
    const assets = await loadAssets();
    return new TerrainScene(host, canvas, world, raster, assets);
  }

  private constructor(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    world: World,
    raster: MapRaster,
    assets: TerrainAssets,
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
    this.scene.add(new AmbientLight(0xfff3dc, 1.05));
    const sun = new DirectionalLight(0xfff5e2, 1.45);
    sun.position.set(-450, 650, 950);
    this.scene.add(sun);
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
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const ground = new MeshLambertMaterial({ map: this.texture });
    this.scene.add(new Mesh(geometry, ground));
    this.geometries.push(geometry);
    this.materials.push(ground);
    this.scene.add(this.details, this.rivers);
    this.buildDetails(world.provinces, at);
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

  private buildDetails(provinces: Province[], at: (x: number, y: number) => Province | undefined) {
    const forests: { x: number; y: number; s: number; seed: number }[] = [];
    const deserts: { x: number; y: number; s: number; seed: number }[] = [];
    for (const p of provinces) {
      const target =
        p.terrain === 'forest' || p.terrain === 'jungle'
          ? forests
          : p.terrain === 'desert'
            ? deserts
            : null;
      if (!target) continue;
      for (let k = 0; k < 2; k++) {
        const seed = p.id * 13 + k * 97;
        const x = mapX(p.x) + (random(seed + 4) - 0.5) * 2.1,
          y = mapY(p.y) + (random(seed + 9) - 0.5) * 2.1;
        if (at(x, y)?.id !== p.id) continue;
        target.push({ x, y, s: 0.65 + random(seed + 23) * 0.65, seed });
      }
    }
    const dummy = new Object3D();
    const add = (
      geometry: BufferGeometry,
      material: MeshLambertMaterial,
      points: typeof forests,
      colors: number[],
      dune = false,
    ) => {
      if (!points.length) {
        geometry.dispose();
        material.dispose();
        return;
      }
      const mesh = new InstancedMesh(geometry, material, points.length);
      points.forEach((p, i) => {
        dummy.position.set(p.x, -p.y, this.heightAt(p.x, p.y) + (dune ? 0.03 : 0));
        dummy.scale.setScalar(p.s);
        dummy.rotation.set(0, 0, random(p.seed + 7) * Math.PI * 2);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        mesh.setColorAt(i, new Color(colors[Math.floor(random(p.seed + 19) * colors.length)]));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.details.add(mesh);
      this.geometries.push(geometry);
      this.materials.push(material);
      this.instances.push(mesh);
    };
    const crown = new ConeGeometry(0.37, 1.25, 5);
    crown.rotateX(Math.PI / 2);
    crown.translate(0, 0, 0.92);
    add(
      crown,
      new MeshLambertMaterial({ color: 0xffffff }),
      forests,
      [0x31543d, 0x44664a, 0x56794e],
    );
    const trunk = new CylinderGeometry(0.07, 0.1, 0.65, 5);
    trunk.rotateX(Math.PI / 2);
    trunk.translate(0, 0, 0.32);
    add(trunk, new MeshLambertMaterial({ color: 0xffffff }), forests, [0x766143, 0x665238]);
    const dune = new SphereGeometry(1, 8, 5);
    dune.scale(1.05, 0.48, 0.21);
    add(
      dune,
      new MeshLambertMaterial({ color: 0xffffff }),
      deserts,
      [0xd5b77c, 0xc1a16c, 0xdac28b],
      true,
    );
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
          halfWidth = 0.12;
        const nx = (-(by - ay) / distance) * halfWidth,
          ny = ((bx - ax) / distance) * halfWidth;
        const point = (x: number, y: number) => [x, -y, this.heightAt(x, y) + 0.12];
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
    const material = new MeshBasicMaterial({ color: 0x538da5, side: DoubleSide });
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
    showTerrain: boolean,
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
    this.details.visible = showTerrain && zoom >= 2.8;
    this.rivers.visible = showTerrain && zoom >= 1.5;
    this.renderer.render(this.scene, this.camera);
  }

  updateTexture() {
    this.texture.needsUpdate = true;
  }

  destroy() {
    if (this.disposed) return;
    this.disposed = true;
    for (const instance of this.instances) instance.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.texture.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
