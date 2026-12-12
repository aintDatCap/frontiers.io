import * as T from 'three';
import { AssetCache, type ModelAsset } from './unit-models/assets';
import {
    limits,
    unitLod,
    modelKey,
    palettes,
    type Archetype,
    type ModelLod,
    type Palette,
    type TankPreset,
} from './unit-models/registry';
import {
    bodyPose,
    cycleSeconds,
    partPose,
    partOpacity,
    combatCues,
    cueMatrix,
    type Pose,
} from './unit-models/pose';
import { AnimatedBatch } from './unit-models/animated-batch';
import { AnimationTrack, transitionDuration } from './unit-models/animation-state';
import { effectGeometry, effectMaterial } from './unit-models/combat-effects';
export interface Miniature {
    unitId: number;
    provinceId: number;
    id: Archetype;
    kind: 'land' | 'air' | 'naval' | 'hq';
    x: number;
    y: number;
    heading: number;
    palette: Palette;
    preset: TankPreset;
    selected: boolean;
    organization: number;
    reserve: boolean;
    pose: Pose;
}
export interface ModelView {
    width: number;
    height: number;
    zoom: number;
    ox: number;
    oy: number;
    tilt: number;
    enabled: boolean;
    effects: boolean;
    phase: number;
    animating?: boolean;
    animationEnd?: number;
}
export interface ModelDiagnostics {
    lod: 0 | ModelLod;
    stacks: number;
    submitted: number;
    instances: number;
    triangles: number;
    drawCalls: number;
    cacheLoads: number;
    cached: number;
    fallbacks: number;
    overflow: number;
    errors: number;
    selectedModel?: string;
    selectedHit?: { x: number; y: number };
    combatCues: number;
    combatVisuals: number;
    domains: Record<Miniature['kind'], number>;
}
const empty = (): ModelDiagnostics => ({
    lod: 0,
    stacks: 0,
    submitted: 0,
    instances: 0,
    triangles: 0,
    drawCalls: 0,
    cacheLoads: 0,
    cached: 0,
    fallbacks: 0,
    overflow: 0,
    errors: 0,
    combatCues: 0,
    combatVisuals: 0,
    domains: { land: 0, air: 0, naval: 0, hq: 0 },
});
const mapRotation = new T.Matrix4().makeRotationX(Math.PI / 2);
type Hit = {
    unitId: number;
    provinceId: number;
    x: number;
    y: number;
    radius: number;
    selected: boolean;
};
const colors = {
    selected: 0xf2d88d,
    low: 0xb68b60,
    reserve: 0x9ca9a0,
    combat: 0xc39163,
    wake: 0xb1c3c1,
};
const temp = new T.Matrix4();
const tint = new T.Color();
export class UnitModelLayer {
    readonly root = new T.Group();

    private tracks = new Map<number, AnimationTrack>();
    private batches = new Map<string, AnimatedBatch>();
    private shadow?: T.InstancedMesh;
    private markers?: T.InstancedMesh;
    private wake?: T.InstancedMesh;
    private combatEffects?: T.InstancedMesh;
    private combatSmoke?: T.InstancedMesh;
    private shadowTexture?: T.DataTexture;
    private hits: Hit[] = [];
    private prevCandidates?: readonly Miniature[];
    private key = '';
    private revision = 0;
    private disposed = false;
    private lod: 0 | ModelLod = 0;
    private stats = empty();
    constructor(
        scene: T.Scene,
        private invalidate: () => void,
        private heightAt: (x: number, y: number, zoom: number) => number,
        private cache: Pick<
            AssetCache,
            'requests' | 'size' | 'errors' | 'get' | 'load' | 'isRequested' | 'dispose'
        > = new AssetCache(),
    ) {
        scene.add(this.root);
        this.root.visible = false;
        const hemi = new T.HemisphereLight(0xfff4df, 0x68706b, 2.1);
        // Model assets use Y-up, the map is Z-up. Lighting matches the studio.
        hemi.position.set(0, 0, 1);
        const sun = new T.DirectionalLight(0xffecd4, 2.6);
        sun.position.set(-3, -4, 6);
        this.root.add(hemi, sun);
    }
    diagnostics() {
        return {
            ...this.stats,
            cacheLoads: this.cache.requests,
            cached: this.cache.size,
            errors: this.cache.errors,
        };
    }
    hit(x: number, y: number) {
        return this.hits
            .filter((h) => Math.hypot(x - h.x, y - h.y) <= h.radius)
            .sort(
                (a, b) =>
                    Number(b.selected) - Number(a.selected) ||
                    Math.hypot(x - a.x, y - a.y) - Math.hypot(x - b.x, y - b.y),
            )[0];
    }
    private request(key: string) {
        if (this.cache.isRequested(key)) return;
        void this.cache.load(key).then(() => {
            if (!this.disposed) {
                this.revision++;
                this.invalidate();
            }
        });
    }
    private getBatch(asset: ModelAsset) {
        const key = asset.entry.key;
        let batch = this.batches.get(key);
        if (!batch) {
            batch = new AnimatedBatch(asset, limits.stacks);
            this.root.add(batch.mesh);
            this.batches.set(key, batch);
        }
        return batch;
    }
    private effects() {
        if (!this.shadow) {
            const side = 32,
                data = new Uint8Array(side * side * 4);
            for (let y = 0; y < side; y++)
                for (let x = 0; x < side; x++) {
                    const i = (y * side + x) * 4,
                        d = Math.hypot(((x + 0.5) / side) * 2 - 1, ((y + 0.5) / side) * 2 - 1);
                    data.set([22, 27, 19, Math.round(140 * Math.max(0, 1 - d) ** 1.5)], i);
                }
            this.shadowTexture = new T.DataTexture(data, side, side);
            this.shadowTexture.needsUpdate = true;
            this.shadowTexture.magFilter = T.LinearFilter;
            this.shadow = new T.InstancedMesh(
                new T.PlaneGeometry(2, 2),
                new T.MeshBasicMaterial({
                    map: this.shadowTexture,
                    transparent: true,
                    depthWrite: false,
                    polygonOffset: true,
                    polygonOffsetFactor: -1,
                }),
                limits.stacks,
            );
            this.markers = new T.InstancedMesh(
                new T.RingGeometry(0.87, 1, 24),
                new T.MeshBasicMaterial({
                    transparent: true,
                    opacity: 0.83,
                    depthWrite: false,
                    side: T.DoubleSide,
                }),
                limits.stacks,
            );
            this.wake = new T.InstancedMesh(
                new T.CircleGeometry(1, 12),
                new T.MeshBasicMaterial({
                    transparent: true,
                    opacity: 0.26,
                    depthWrite: false,
                    side: T.DoubleSide,
                }),
                limits.stacks,
            );
            this.combatEffects = new T.InstancedMesh(
                effectGeometry(),
                effectMaterial('flash'),
                limits.stacks * 2,
            );
            this.combatSmoke = new T.InstancedMesh(
                effectGeometry(),
                effectMaterial('smoke'),
                limits.stacks * 2,
            );
            for (const mesh of [
                this.shadow,
                this.markers,
                this.wake,
                this.combatEffects,
                this.combatSmoke,
            ]) {
                mesh.count = 0;
                mesh.visible = false;
                mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
                this.root.add(mesh);
            }
        }
    }
    update(candidates: readonly Miniature[], v: ModelView) {
        if (this.disposed) return false;
        const lod = v.enabled ? unitLod(v.zoom, this.lod) : 0;
        // No model requests, selection processing, or animation calculations at strategic zoom.
        if (lod === 0) {
            if (this.lod === 0) return false;
            this.lod = 0;
            this.root.visible = false;
            this.hits = [];
            this.stats = empty();
            this.key = '';
            return true;
        }
        this.lod = lod;
        const key = [
            v.width,
            v.height,
            v.zoom,
            v.ox,
            v.oy,
            v.tilt,
            lod,
            v.effects,
            v.phase,
            v.animating,
            v.animationEnd,
            this.revision,
        ].join(':');
        if (key === this.key && candidates === this.prevCandidates) return false;
        this.key = key;
        this.prevCandidates = candidates;
        this.root.visible = true;
        this.effects();
        for (const b of this.batches.values()) b.reset();
        for (const m of [
            this.shadow!,
            this.markers!,
            this.wake!,
            this.combatEffects!,
            this.combatSmoke!,
        ]) {
            m.count = 0;
            m.visible = false;
        }
        this.hits = [];
        this.stats = { ...empty(), lod };
        const cos = Math.cos(v.tilt),
            sin = Math.sin(v.tilt),
            pixels = lod === 1 ? 32 : 54;
        const visible = candidates
            .map((c) => {
                const ground = c.kind === 'naval' ? 0 : this.heightAt(c.x, c.y, v.zoom);
                const screenX = c.x * v.zoom + v.ox,
                    screenY = c.y * v.zoom * cos - ground * v.zoom * sin + v.oy;
                return {
                    c,
                    ground,
                    screenX,
                    screenY,
                    dist: Math.hypot(screenX - v.width / 2, screenY - v.height / 2),
                };
            })
            .filter(
                (a) =>
                    a.screenX >= -pixels &&
                    a.screenX <= v.width + pixels &&
                    a.screenY >= -pixels &&
                    a.screenY <= v.height + pixels,
            )
            .sort(
                (a, b) =>
                    Number(b.c.selected) - Number(a.c.selected) ||
                    a.dist - b.dist ||
                    a.c.unitId - b.c.unitId,
            );
        this.stats.stacks = visible.length;
        const samples = new Map(
            visible.map(({ c }) => {
                let track = this.tracks.get(c.unitId);
                if (!track) {
                    track = new AnimationTrack(
                        c.unitId,
                        v.phase,
                        transitionDuration(c.id),
                        c.id === 'carrier' || c.id === 'submarine'
                            ? cycleSeconds(c.id, 'combat')
                            : 0,
                    );
                    this.tracks.set(c.unitId, track);
                }
                return [c.unitId, track.sample(c.pose, v.phase, v.animationEnd)] as const;
            }),
        );
        const present = new Set(candidates.map((c) => c.unitId));
        for (const id of this.tracks.keys()) if (!present.has(id)) this.tracks.delete(id);
        let active = 0,
            shadowCount = 0,
            markerCount = 0,
            wakeCount = 0,
            combatCount = 0,
            combatVisuals = 0,
            smokeCount = 0,
            drawCalls = 0,
            triangles = 0,
            instances = 0;
        const usedKeys = new Set<string>();
        for (const { c, ground, screenX, screenY } of visible) {
            if (active >= limits.stacks) {
                this.stats.overflow++;
                continue;
            }
            const k = modelKey(c.id, lod, c.preset);
            let asset = this.cache.get(k);
            if (!asset) this.request(k);
            const fits = (a: ModelAsset) =>
                triangles + a.entry.triangles <= limits.triangles - 5000 &&
                drawCalls + (usedKeys.has(a.entry.key) ? 0 : 1) <= limits.batches - 5;
            if (!asset || !fits(asset)) {
                if (lod === 2) {
                    const cheap = modelKey(c.id, 1, c.preset),
                        fallback = this.cache.get(cheap);
                    if (fallback && fits(fallback)) asset = fallback;
                    else {
                        this.request(cheap);
                        if (asset) this.stats.overflow++;
                        else this.stats.fallbacks++;
                        continue;
                    }
                } else {
                    if (asset) this.stats.overflow++;
                    else this.stats.fallbacks++;
                    continue;
                }
            }
            const batch = this.getBatch(asset),
                index = batch.count++;
            if (!usedKeys.has(asset.entry.key)) {
                usedKeys.add(asset.entry.key);
                drawCalls++;
            }
            const scale = pixels / v.zoom / asset.extent;
            const altitude = c.kind === 'air' ? (pixels / v.zoom) * 0.33 : 0;
            const base =
                ground +
                0.035 +
                altitude -
                (c.kind === 'naval' ? 0 : asset.entry.bounds.min[1] * scale);
            const phase = v.phase,
                pose = c.pose,
                sample = samples.get(c.unitId)!;
            const worldMatrix = new T.Matrix4()
                .makeTranslation(c.x, -c.y, base)
                .multiply(new T.Matrix4().makeRotationZ(c.heading))
                .multiply(mapRotation)
                .multiply(new T.Matrix4().makeScale(scale, scale, scale))
                .multiply(bodyPose(c.kind, phase, pose, v.effects, c.id, sample));
            tint.setHex(palettes[c.palette]);
            if (v.effects && c.organization < 25) tint.multiplyScalar(0.72);
            batch.mesh.setMatrixAt(index, worldMatrix);
            batch.mesh.setColorAt(index, tint);
            for (const [i, part] of asset.parts.entries()) {
                const opacity = partOpacity(part, sample, v.effects);
                batch.part(index, i, partPose(part, phase, pose, v.effects, c.id, sample), opacity);
                if (
                    opacity > 0.15 &&
                    (part.name.includes('fig_dismount_') ||
                        (part.name.startsWith('naval_') && !part.name.includes('_ready')))
                )
                    combatVisuals++;
            }
            if (v.effects && v.animating !== false && pose === 'combat') {
                for (const cue of combatCues(asset, phase, sample)) {
                    const flash = cue.kind === 'flash';
                    const mesh = flash ? this.combatEffects! : this.combatSmoke!;
                    const slot = flash ? combatCount++ : smokeCount++;
                    mesh.setMatrixAt(slot, temp.copy(worldMatrix).multiply(cueMatrix(cue)));
                    mesh.setColorAt(slot, tint.setHex(cue.color));
                }
            }
            const sx = (pixels / v.zoom) * 0.36,
                sy = (pixels / v.zoom) * 0.3;
            this.shadow!.setMatrixAt(
                shadowCount++,
                new T.Matrix4()
                    .makeTranslation(c.x, -c.y, ground + 0.025)
                    .multiply(new T.Matrix4().makeScale(sx, sy, 1)),
            );
            if (
                c.selected ||
                (v.effects && (c.organization < 25 || c.reserve || pose === 'combat'))
            ) {
                const color = c.selected
                    ? colors.selected
                    : pose === 'combat'
                      ? colors.combat
                      : c.organization < 25
                        ? colors.low
                        : colors.reserve;
                this.markers!.setMatrixAt(
                    markerCount,
                    new T.Matrix4()
                        .makeTranslation(c.x, -c.y, ground + 0.045)
                        .multiply(new T.Matrix4().makeScale(sx * 1.1, sx * 1.1, 1)),
                );
                this.markers!.setColorAt(markerCount++, tint.setHex(color));
            }
            if (v.effects && pose === 'move' && c.kind === 'naval') {
                const trail = (pixels / v.zoom) * 0.46;
                this.wake!.setMatrixAt(
                    wakeCount,
                    new T.Matrix4()
                        .makeTranslation(c.x, -c.y, ground + 0.04)
                        .multiply(new T.Matrix4().makeRotationZ(c.heading))
                        .multiply(new T.Matrix4().makeTranslation(0, trail, 0))
                        .multiply(new T.Matrix4().makeScale(sx * 0.36, trail * 0.76, 1)),
                );
                this.wake!.setColorAt(wakeCount++, tint.setHex(colors.wake));
            }
            const visualY =
                screenY -
                (altitude + Math.max(0, asset.entry.bounds.max[1] * scale * 0.35)) * v.zoom * sin;
            this.hits.push({
                unitId: c.unitId,
                provinceId: c.provinceId,
                x: screenX,
                y: visualY,
                radius: pixels * 0.52,
                selected: c.selected,
            });
            if (c.selected) {
                this.stats.selectedModel = asset.entry.key;
                this.stats.selectedHit = { x: screenX, y: visualY };
            }
            this.stats.domains[c.kind]++;
            active++;
            triangles += asset.entry.triangles;
            instances++;
        }
        const finalize = (mesh: T.InstancedMesh, count: number) => {
            mesh.count = count;
            mesh.visible = count > 0;
            if (!count) return;
            mesh.instanceMatrix.needsUpdate = true;
            if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            mesh.computeBoundingSphere();
        };
        for (const batch of this.batches.values()) batch.finish();
        for (const [mesh, count] of [
            [this.shadow!, shadowCount],
            [this.markers!, markerCount],
            [this.wake!, wakeCount],
            [this.combatEffects!, combatCount],
            [this.combatSmoke!, smokeCount],
        ] as const) {
            finalize(mesh, count);
            if (count) {
                drawCalls++;
                triangles +=
                    ((mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) *
                        count) /
                    3;
                instances += count;
            }
        }
        this.stats = {
            ...this.stats,
            submitted: active,
            combatCues: combatCount + smokeCount,
            combatVisuals,
            instances,
            triangles,
            drawCalls,
            cacheLoads: this.cache.requests,
            cached: this.cache.size,
        };
        return true;
    }
    dispose() {
        this.disposed = true;
        this.root.removeFromParent();
        for (const b of this.batches.values()) b.dispose();
        for (const m of [
            this.shadow,
            this.markers,
            this.wake,
            this.combatEffects,
            this.combatSmoke,
        ])
            if (m) {
                m.dispose();
                m.geometry.dispose();
                (m.material as T.Material).dispose();
            }
        this.shadowTexture?.dispose();
        this.cache.dispose();
        this.batches.clear();
        this.tracks.clear();
        this.root.clear();
        this.hits = [];
        this.stats = empty();
    }
}
