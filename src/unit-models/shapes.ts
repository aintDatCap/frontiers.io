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
export class Sculpt {
    private parts = new Map<string, T.BufferGeometry[]>();
    constructor(readonly detail: boolean) {}
    get segments() {
        return this.detail ? 12 : 6;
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
        part = 'body',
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
            c = new T.Color(color),
            values = new Float32Array(p.count * 3);
        for (let i = 0; i < p.count; i++) {
            const shade =
                0.9 + 0.1 * Math.sin(p.getX(i) * 13 + p.getY(i) * 7 + p.getZ(i) * 11) ** 2;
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
        part = 'body',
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
        part = 'body',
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
        part = 'body',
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
        part = 'body',
        flat = false,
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
        for (let i = 1; i < n - 1; i++) {
            indices.push(0, i + 1, i);
            const k = (rings.length - 1) * n;
            indices.push(k, k + i, k + i + 1);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
        g.setIndex(indices);
        g.computeVertexNormals();
        if (flat) {
            const f = g.toNonIndexed();
            g.dispose();
            f.computeVertexNormals();
            this.add(f, c, 0, 0, 0, 0, 0, 0, part);
        } else this.add(g, c, 0, 0, 0, 0, 0, 0, part);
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
            const mesh = new T.Mesh(indexed, material);
            mesh.name = name;
            group.add(mesh);
        }
        return group;
    }
}
