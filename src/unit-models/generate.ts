import { Box3, Vector3, type Mesh, type BufferGeometry } from 'three';
import { Sculpt } from './shapes';
import { land } from './land';
import { aircraft, ship } from './air-sea';
import { catalog, modelKey, type Archetype, type ModelLod, type TankPreset } from './registry';
export function generate(id: Archetype, lod: ModelLod, preset: TankPreset = 'generic') {
    const s = new Sculpt(lod === 2);
    if (catalog[id] === 'air') aircraft(s, id);
    else if (catalog[id] === 'naval') ship(s, id);
    else land(s, id, preset);
    const group = s.finish();
    group.name = modelKey(id, lod, preset);
    return group;
}
export function geometryStats(group: import('three').Object3D) {
    let triangles = 0,
        meshes = 0;
    const mats = new Set<unknown>(),
        parts: string[] = [];
    group.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const g = mesh.geometry as BufferGeometry;
        const pos = g.getAttribute('position'),
            norm = g.getAttribute('normal');
        if (
            !pos ||
            !norm ||
            !Array.from(pos.array).every(Number.isFinite) ||
            !Array.from(norm.array).every(Number.isFinite)
        )
            throw Error('invalid vertex data: ' + o.name);
        if (g.index && Array.from(g.index.array).some((i) => i < 0 || i >= pos.count))
            throw Error('invalid indices');
        triangles += (g.index?.count ?? pos.count) / 3;
        meshes++;
        (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) =>
            mats.add(m),
        );
        if (o.name !== 'body') parts.push(o.name);
    });
    const b = new Box3().setFromObject(group),
        size = b.getSize(new Vector3()).toArray();
    if (!meshes || !Number.isInteger(triangles) || !size.every((v) => Number.isFinite(v) && v > 0))
        throw Error('invalid bounds');
    return {
        triangles,
        meshes,
        materials: mats.size,
        bounds: { min: b.min.toArray(), max: b.max.toArray(), size },
        movingParts: parts,
    };
}
