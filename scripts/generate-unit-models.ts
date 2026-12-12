import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { format, resolveConfig } from 'prettier';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { generate, geometryStats } from '../src/unit-models/generate';
import {
    catalog,
    modelKey,
    tankPresets,
    palettes,
    type Archetype,
} from '../src/unit-models/registry';
// GLTFExporter uses the browser FileReader API even for binary-only exports.
class NodeFileReader {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    readAsArrayBuffer(blob: Blob) {
        void blob.arrayBuffer().then((b) => {
            this.result = b;
            this.onloadend?.();
        });
    }
    readAsDataURL(blob: Blob) {
        void blob.arrayBuffer().then((b) => {
            this.result = 'data:' + blob.type + ';base64,' + Buffer.from(b).toString('base64');
            this.onloadend?.();
        });
    }
}
Object.assign(globalThis, { FileReader: NodeFileReader });
const out = 'public/models/units';
await mkdir(out, { recursive: true });
const entries = [];
for (const id of Object.keys(catalog) as Archetype[]) {
    for (const preset of id === 'medium_armor' ? tankPresets : (['generic'] as const)) {
        for (const lod of [1, 2] as const) {
            const key = modelKey(id, lod, preset),
                model = generate(id, lod, preset),
                stats = geometryStats(model);
            const buffer = (await new GLTFExporter().parseAsync(model, {
                binary: true,
            })) as ArrayBuffer;
            const path = key + '.glb';
            await writeFile(out + '/' + path, Buffer.from(buffer));
            const read = await readFile(out + '/' + path);
            const loaded = await new GLTFLoader().parseAsync(
                read.buffer.slice(read.byteOffset, read.byteOffset + read.byteLength),
                '',
            );
            const actual = geometryStats(loaded.scene);
            if (actual.triangles !== stats.triangles) throw Error('export mismatch ' + key);
            entries.push({
                key,
                id,
                category: catalog[id],
                lod,
                preset,
                palette: 'generic',
                ...stats,
                combatAnchors: model.userData.combatAnchors,
                bytes: read.byteLength,
                pivot: [0, 0, 0],
                seed: 1,
                version: 1,
                path: '/models/units/' + path,
            });
        }
    }
}
await writeFile(
    out + '/manifest.json',
    await format(JSON.stringify({ version: 1, palettes, entries }), {
        ...(await resolveConfig(out + '/manifest.json')),
        parser: 'json',
    }),
);
console.log(
    entries.length +
        ' validated GLB assets; ' +
        entries.reduce((a, b) => a + b.bytes, 0) +
        ' bytes',
);
