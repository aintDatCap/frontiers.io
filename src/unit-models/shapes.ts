import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
export const paint = {
    olive: 0x6c755d,
    steel: 0x696e70,
    sand: 0xb5a17c,
    cloth: 0x797b69,
    dark: 0x393f45,
    earth: 0x836b50,
    skin: 0xb89c7e,
    glass: 0x52636c,
    rubber: 0x333632,
    deck: 0x92816a,
    white: 0xbec1b4,
};
export type CombatAnchor = {
    part: string;
    position: [number, number, number];
    direction: [number, number, number];
};
export class Sculpt {
    readonly anchors: CombatAnchor[] = [];
    anchor(
        position: CombatAnchor['position'],
        direction: CombatAnchor['direction'],
        part = this.defaultPart,
    ) {
        this.anchors.push({ part, position, direction });
    }

    private parts = new Map<string, T.BufferGeometry[]>();
    defaultPart = 'body';
    constructor(readonly detail: boolean) {}
    get segments() {
        return this.detail ? 10 : 6;
    }
    add(
        g: T.BufferGeometry,
        color: number,
        x = 0,
        y = 0,
        z = 0,
        rx = 0,
        ry = 0,
        rz = 0,
        part = this.defaultPart,
    ) {
        const geo = g.index ? g.toNonIndexed() : g.clone();
        g.dispose();
        geo.deleteAttribute('uv');
        geo.deleteAttribute('uv1');
        geo.applyMatrix4(
            new T.Matrix4().compose(
                new T.Vector3(x, y, z),
                new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)),
                new T.Vector3(1, 1, 1),
            ),
        );
        const p = geo.getAttribute('position'),
            normals = geo.getAttribute('normal'),
            c = new T.Color(color),
            values = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            // Restrained, deterministic painted highlights; no texture or per-instance material.
            const up = Math.max(0, Math.min(1, normals.getY(i) * 0.5 + 0.5));
            const variation = Math.sin(p.getX(i) * 13 + p.getY(i) * 7 + p.getZ(i) * 11) ** 2;
            const shade = 0.85 + 0.16 * up + 0.035 * variation;
            values.set([c.r * shade, c.g * shade, c.b * shade], i * 3);
        }
        geo.setAttribute('color', new T.BufferAttribute(values, 3));
        const list = this.parts.get(part) ?? [];
        list.push(geo);
        this.parts.set(part, list);
    }
    box(
        w: number,
        h: number,
        l: number,
        c: number,
        x = 0,
        y = 0,
        z = 0,
        rx = 0,
        ry = 0,
        rz = 0,
        part = this.defaultPart,
    ) {
        this.add(new T.BoxGeometry(w, h, l), c, x, y, z, rx, ry, rz, part);
    }
    oval(
        w: number,
        h: number,
        l: number,
        c: number,
        x = 0,
        y = 0,
        z = 0,
        rx = 0,
        ry = 0,
        rz = 0,
        part = this.defaultPart,
    ) {
        const g = new T.SphereGeometry(1, this.detail ? 10 : 6, this.detail ? 6 : 3);
        g.scale(w / 2, h / 2, l / 2);
        this.add(g, c, x, y, z, rx, ry, rz, part);
    }
    tube(
        a: [number, number, number],
        b: [number, number, number],
        r1: number,
        r2: number,
        c: number,
        part = this.defaultPart,
    ) {
        const start = new T.Vector3(...a),
            end = new T.Vector3(...b),
            dir = end.clone().sub(start),
            mid = start.clone().add(end).multiplyScalar(0.5);
        const g = new T.CylinderGeometry(r2, r1, dir.length(), this.segments);
        g.applyQuaternion(
            new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir.normalize()),
        );
        this.add(g, c, mid.x, mid.y, mid.z, 0, 0, 0, part);
    }
    // Closed polygon loft along +Z; rings are CCW in XY, viewed from the nose.
    loft(
        rings: { z: number; points: [number, number][] }[],
        c: number,
        part = this.defaultPart,
        flat = false,
        axis: 'z' | 'y' = 'z',
    ) {
        const n = rings[0].points.length,
            positions = rings.flatMap((r) => r.points.flatMap(([x, y]) => [x, y, r.z])),
            indices: number[] = [];
        for (let j = 0; j < rings.length - 1; j++)
            for (let i = 0; i < n; i++) {
                const a = j * n + i,
                    b = j * n + ((i + 1) % n);
                indices.push(a, b, b + n, a, b + n, a + n);
            }
        // Ear clipping also handles concave profiles, unlike a fan from vertex zero.
        // Duplicate cap vertices so end-face normals cannot distort the side shading.
        for (const [ringIndex, direction] of [
            [0, -1],
            [rings.length - 1, 1],
        ]) {
            const ring = rings[ringIndex];
            const base = positions.length / 3;
            positions.push(...ring.points.flatMap(([x, y]) => [x, y, ring.z]));
            const contour = ring.points.map(([x, y]) => new T.Vector2(x, y));
            for (const [a, b, d] of T.ShapeUtils.triangulateShape(contour, [])) {
                const cross = contour[b]
                    .clone()
                    .sub(contour[a])
                    .cross(contour[d].clone().sub(contour[a]));
                if (cross * direction > 0) indices.push(base + a, base + b, base + d);
                else indices.push(base + a, base + d, base + b);
            }
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        if (flat) {
            const f = g.toNonIndexed();
            g.dispose();
            f.computeVertexNormals();
            this.add(f, c, 0, 0, 0, axis === 'y' ? -Math.PI / 2 : 0, 0, 0, part);
        } else this.add(g, c, 0, 0, 0, axis === 'y' ? -Math.PI / 2 : 0, 0, 0, part);
    }
    // Elliptical sections from bottom to top: height, center X/Z, radii X/Z.
    vertical(
        sections: [number, number, number, number, number][],
        c: number,
        part = this.defaultPart,
    ) {
        this.loft(
            sections.map(([y, x, z, rx, rz]) => ({
                z: y,
                points: Array.from({ length: this.segments }, (_, i): [number, number] => {
                    const a = (i * 2 * Math.PI) / this.segments;
                    return [x + Math.cos(a) * rx, -z + Math.sin(a) * rz];
                }),
            })),
            c,
            part,
            false,
            'y',
        );
    }
    // Small chamfer on a rectangular volume; unlike armor(), keeps a nearly full-height end face.
    block(
        w: number,
        h: number,
        l: number,
        c: number,
        x: number,
        y: number,
        z: number,
        bevel = 0.035,
        part = this.defaultPart,
    ) {
        if (!this.detail && Math.min(w, h, l) < 0.085) {
            this.box(w, h, l, c, x, y, z, 0, 0, 0, part);
            return;
        }
        const b = Math.min(bevel, w * 0.2, h * 0.24, l * 0.2);
        const ring = (edge: boolean): [number, number][] => {
            const a = w / 2 - (edge ? b * 0.5 : 0),
                v = h / 2 - (edge ? b * 0.5 : 0),
                d = b * (edge ? 0.5 : 1);
            return [
                [-a + d, -v],
                [a - d, -v],
                [a, -v + d],
                [a, v - d],
                [a - d, v],
                [-a + d, v],
                [-a, v - d],
                [-a, -v + d],
            ].map(([px, py]) => [x + px, y + py]);
        };
        this.loft(
            this.detail
                ? [
                      { z: z - l / 2, points: ring(true) },
                      { z: z - l / 2 + b, points: ring(false) },
                      { z: z + l / 2 - b, points: ring(false) },
                      { z: z + l / 2, points: ring(true) },
                  ]
                : [
                      { z: z - l / 2, points: ring(false) },
                      { z: z + l / 2, points: ring(false) },
                  ],
            c,
            part,
            true,
        );
    }
    // Continuous swept volume for bent limbs, with no overlapping cylinder end caps.
    limb(sections: [number, number, number, number, number][], c: number, part = this.defaultPart) {
        const centers = sections.map(([x, y, z]) => new T.Vector3(x, y, z));
        const count = this.segments;
        const positions: number[] = [],
            indices: number[] = [];
        for (let j = 0; j < sections.length; j++) {
            const tangent = centers[Math.min(j + 1, centers.length - 1)]
                .clone()
                .sub(centers[Math.max(j - 1, 0)])
                .normalize();
            const axis =
                Math.abs(tangent.x) < 0.85 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1);
            const u = axis
                .clone()
                .sub(tangent.clone().multiplyScalar(axis.dot(tangent)))
                .normalize();
            const v = tangent.clone().cross(u);
            for (let i = 0; i < count; i++) {
                const a = (i * 2 * Math.PI) / count;
                positions.push(
                    ...centers[j]
                        .clone()
                        .addScaledVector(u, Math.cos(a) * sections[j][3])
                        .addScaledVector(v, Math.sin(a) * sections[j][4])
                        .toArray(),
                );
            }
        }
        for (let j = 0; j < sections.length - 1; j++)
            for (let i = 0; i < count; i++) {
                const a = j * count + i,
                    b = j * count + ((i + 1) % count);
                indices.push(a, b, b + count, a, b + count, a + count);
            }
        for (let i = 1; i < count - 1; i++) {
            indices.push(0, i + 1, i);
            const k = (sections.length - 1) * count;
            indices.push(k, k + i, k + i + 1);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        this.add(g, c, 0, 0, 0, 0, 0, 0, part);
    }
    armor(w: number, h: number, l: number, y: number, z: number, c: number, bevel = 0.12) {
        const ring = (width: number, height: number) => {
            const a = width / 2,
                b = Math.min(bevel, a / 2, height / 3);
            return [
                [-a, y + b],
                [-a + b, y],
                [a - b, y],
                [a, y + b],
                [a, y + height - b],
                [a - b, y + height],
                [-a + b, y + height],
                [-a, y + height - b],
            ] as [number, number][];
        };
        this.loft(
            [
                { z: z - l / 2, points: ring(w * 0.72, h * 0.72) },
                { z: z - l * 0.32, points: ring(w, h) },
                { z: z + l * 0.28, points: ring(w, h) },
                { z: z + l / 2, points: ring(w * 0.78, h * 0.65) },
            ],
            c,
            'body',
            true,
        );
    }
    finish() {
        const group = new T.Group(),
            material = new T.MeshStandardMaterial({
                vertexColors: true,
                roughness: 0.92,
                metalness: 0.04,
            });
        for (const [name, list] of this.parts) {
            const geo = mergeGeometries(list);
            list.forEach((g) => g.dispose());
            if (!geo) throw Error('geometry merge failed');
            // Reuse vertices only when position, normal and paint all agree.
            // This preserves deliberately hard edges and reduces GLB/GPU vertex storage.
            const indexed = mergeVertices(geo, 1e-6);
            geo.dispose();
            // Primitive poles and nearly coincident bevel points can create zero-area triangles.
            const position = indexed.getAttribute('position');
            const a = new T.Vector3(),
                b = new T.Vector3(),
                c = new T.Vector3();
            const ab = new T.Vector3(),
                ac = new T.Vector3(),
                keep: number[] = [];
            const index = indexed.index!;
            for (let i = 0; i < index.count; i += 3) {
                const ia = index.getX(i),
                    ib = index.getX(i + 1),
                    ic = index.getX(i + 2);
                a.fromBufferAttribute(position, ia);
                b.fromBufferAttribute(position, ib);
                c.fromBufferAttribute(position, ic);
                if (ab.subVectors(b, a).cross(ac.subVectors(c, a)).lengthSq() > 1e-16)
                    keep.push(ia, ib, ic);
            }
            indexed.setIndex(keep);
            const mesh = new T.Mesh(indexed, material);
            mesh.name = name;
            group.add(mesh);
        }
        group.userData.combatAnchors = this.anchors;
        return group;
    }
}
