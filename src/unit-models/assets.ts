import {
    Box3,
    Matrix4,
    Mesh,
    Vector3,
    type BufferGeometry,
    type Material,
    type Object3D,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Archetype, ModelLod, TankPreset } from './registry';
export interface ModelEntry {
    key: string;
    id: Archetype;
    category: 'land' | 'air' | 'naval' | 'hq';
    lod: ModelLod;
    preset: TankPreset;
    palette: string;
    triangles: number;
    meshes: number;
    materials: number;
    bytes: number;
    bounds: { min: number[]; max: number[]; size: number[] };
    movingParts: string[];
    pivot: number[];
    seed: number;
    version: number;
    path: string;
}
export interface ModelManifest {
    version: number;
    entries: ModelEntry[];
    palettes: Record<string, number>;
}
export interface ModelPart {
    name: string;
    geometry: BufferGeometry;
    material: Material;
    matrix: Matrix4;
    center: Vector3;
}
export interface ModelAsset {
    entry: ModelEntry;
    scene: Object3D;
    parts: ModelPart[];
    extent: number;
}
export const manifestPath = (import.meta.env?.BASE_URL ?? '/') + 'models/units/manifest.json';
export async function fetchManifest(): Promise<ModelManifest> {
    const r = await fetch(manifestPath);
    if (!r.ok) throw Error('Model manifest: HTTP ' + r.status);
    const m = (await r.json()) as ModelManifest;
    if (m.version !== 1 || !Array.isArray(m.entries)) throw Error('Unsupported model manifest');
    return m;
}
function disposeScene(scene: Object3D) {
    const geometries = new Set<BufferGeometry>(),
        materials = new Set<Material>();
    scene.traverse((o) => {
        if (o instanceof Mesh) {
            geometries.add(o.geometry);
            for (const mat of Array.isArray(o.material) ? o.material : [o.material])
                materials.add(mat);
        }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
}
export class AssetCache {
    private manifest?: Promise<ModelManifest>;
    private pending = new Map<string, Promise<ModelAsset | undefined>>();
    private loaded = new Map<string, ModelAsset>();
    private failed = new Set<string>();
    private disposed = false;
    private loader = new GLTFLoader();
    requests = 0;
    get size() {
        return this.loaded.size;
    }
    get errors() {
        return this.failed.size;
    }
    get(key: string) {
        return this.loaded.get(key);
    }
    load(key: string): Promise<ModelAsset | undefined> {
        if (this.disposed) return Promise.resolve(undefined);
        const old = this.pending.get(key);
        if (old) return old;
        this.requests++;
        const promise = this.loadAsset(key).catch((error) => {
            if (!this.disposed) {
                this.failed.add(key);
                console.warn('Unit model unavailable', key, error);
            }
            return undefined;
        });
        this.pending.set(key, promise);
        return promise;
    }
    isRequested(key: string) {
        return this.pending.has(key);
    }
    private async loadAsset(key: string) {
        const manifest = await (this.manifest ??= fetchManifest());
        if (this.disposed) return;
        const entry = manifest.entries.find((e) => e.key === key);
        if (!entry || !/^\/models\/units\/[a-z0-9_-]+\.glb$/.test(entry.path))
            throw Error('Unknown asset ' + key);
        const { scene } = await this.loader.loadAsync(
            (import.meta.env?.BASE_URL ?? '/') + entry.path.slice(1),
        );
        if (this.disposed) {
            disposeScene(scene);
            return;
        }
        scene.updateMatrixWorld(true);
        const parts: ModelPart[] = [];
        scene.traverse((o) => {
            if (o instanceof Mesh && !Array.isArray(o.material)) {
                o.geometry.computeBoundingBox();
                const bounds = o.geometry.boundingBox!;
                const center = bounds.getCenter(new Vector3());
                if (o.name.startsWith('leg_')) {
                    // Legs articulate at the hip, not at the middle of the shin.
                    // Estimate the joint from the uppermost cross section of the baked mesh.
                    const positions = o.geometry.getAttribute('position');
                    const threshold = bounds.max.y - (bounds.max.y - bounds.min.y) * 0.13;
                    const hip = new Vector3();
                    let count = 0;
                    for (let i = 0; i < positions.count; i++) {
                        if (positions.getY(i) < threshold) continue;
                        hip.x += positions.getX(i);
                        hip.y += positions.getY(i);
                        hip.z += positions.getZ(i);
                        count++;
                    }
                    if (count) center.copy(hip.multiplyScalar(1 / count));
                }
                parts.push({
                    name: o.name,
                    geometry: o.geometry,
                    material: o.material,
                    matrix: o.matrixWorld.clone(),
                    center,
                });
            }
        });
        const extent = Math.max(
            ...new Box3().setFromObject(scene).getSize(new Vector3()).toArray(),
        );
        if (!parts.length || !Number.isFinite(extent) || extent <= 0) {
            disposeScene(scene);
            throw Error('Invalid asset ' + key);
        }
        const asset = { entry, scene, parts, extent };
        this.loaded.set(key, asset);
        return asset;
    }
    dispose() {
        this.disposed = true;
        for (const a of this.loaded.values()) disposeScene(a.scene);
        this.loaded.clear();
        this.pending.clear();
        this.failed.clear();
    }
}
