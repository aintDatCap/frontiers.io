import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { AssetCache, fetchManifest, type ModelAsset, type ModelEntry } from './assets';
import {
    catalog,
    modelKey,
    palettes,
    tankPresets,
    type Archetype,
    type ModelLod,
    type Palette,
    type TankPreset,
} from './registry';
import {
    bodyPose,
    partPose,
    hasPartOpacity,
    partOpacity,
    combatCues,
    cueMatrix,
    cycleSeconds,
    type Pose,
} from './pose';
import {
    AnimationTrack,
    loopSample,
    transitionDuration,
    type AnimationSample,
} from './animation-state';
import { effectGeometry, effectMaterial } from './combat-effects';
import { AnimatedBatch } from './animated-batch';
import { blendTargets, hasJointBlend, studioJointBlend } from './infantry-blend';
const by = <E extends HTMLElement>(id: string) => document.getElementById(id) as E;
const select = (id: string) => by<HTMLSelectElement>(id);
const input = (id: string) => by<HTMLInputElement>(id);
const button = (id: string) => by<HTMLButtonElement>(id);
const viewport = by('viewport'),
    status = by('status'),
    stats = by('stats');
const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
viewport.prepend(renderer.domElement);
const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-2, 2, 2, -2, 0.01, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;
const light = new T.HemisphereLight(0xfff4df, 0x68706b, 2.1),
    sun = new T.DirectionalLight(0xffecd4, 2.6);
sun.position.set(-3, 6, 4);
scene.add(light, sun);
const floor = new T.Mesh(
    new T.PlaneGeometry(200, 200),
    new T.MeshStandardMaterial({ color: 0x39464a, roughness: 1 }),
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.12;
scene.add(floor);
async function studioManifest() {
    const original = await fetchManifest();
    const prototypes = await Promise.all(
        ['infantry', 'light-tank', 'cavalry'].map(async (name) => {
            try {
                const response = await fetch(
                    (import.meta.env.BASE_URL ?? '/') +
                        'models/units/' +
                        name +
                        '-blender-manifest.json',
                );
                if (!response.ok) return [];
                const prototype = (await response.json()) as typeof original;
                return prototype.version === 1 && Array.isArray(prototype.entries)
                    ? prototype.entries
                    : [];
            } catch {
                return [];
            }
        }),
    );
    return { ...original, entries: [...original.entries, ...prototypes.flat()] };
}
const manifest = studioManifest();
const cache = new AssetCache(() => manifest);
let entries: ModelEntry[] = [];
let current: T.Group | undefined,
    assets: ModelAsset[] = [],
    helpers: T.Object3D[] = [];
const cueGeometries = { flash: effectGeometry(), smoke: effectGeometry() };
let studioTime = 0,
    lastPlayFrame = 0;
let studioTrack: AnimationTrack | undefined, studioSample: AnimationSample | undefined;
function resetPlayback() {
    studioTime = phase() * cycleSeconds(select('model').value, pose());
    studioTrack = new AnimationTrack(0, studioTime, transitionDuration(select('model').value), 0, {
        pose: pose(),
        phase: studioTime,
    });
    studioSample = studioTrack.sample(pose(), studioTime);
    lastPlayFrame = 0;
}
let revision = 0,
    playing = false,
    frame = 0,
    compare = false,
    sheetBusy = false;
const phase = () => Number(input('phase').value);
const palette = () => palettes[select('palette').value as Palette] ?? palettes.generic;
const pose = () => select('animation').value as Pose;
const lod = () => Number(select('lod').value) as 0 | ModelLod;
const render = () => renderer.render(scene, camera);
controls.addEventListener('change', () => {
    if (!sheetBusy) render();
});
function setSize(w: number, h: number, extent = 3.0) {
    const a = w / h;
    camera.left = (-extent * a) / 2;
    camera.right = (extent * a) / 2;
    camera.top = extent / 2;
    camera.bottom = -extent / 2;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
}
function resize() {
    if (sheetBusy) return;
    const w = Math.max(1, viewport.clientWidth),
        h = Math.max(1, viewport.clientHeight);
    setSize(w, h);
    render();
}
const observer = new ResizeObserver(resize);
observer.observe(viewport);
function background(name = select('background').value) {
    const color = name === 'terrain' ? 0x777e60 : name === 'water' ? 0x416578 : 0x39464a;
    scene.background = new T.Color(color);
    floor.material.color.setHex(color);
    floor.position.y = name === 'water' ? 0 : -0.02;
}
function lighting() {
    const value = select('lighting').value;
    light.intensity = value === 'studio' ? 3.1 : value === 'side' ? 1.0 : 2.1;
    sun.intensity = value === 'studio' ? 1.5 : 2.6;
    sun.position.set(value === 'side' ? 5 : -3, value === 'side' ? 2 : 6, 4);
}
function clear() {
    for (const h of helpers) {
        scene.remove(h);
        if (h instanceof T.Box3Helper || h instanceof T.AxesHelper) {
            h.geometry.dispose();
            (h.material as T.Material).dispose();
        }
    }
    helpers = [];
    if (current) {
        current.traverse((o) => {
            if (o instanceof T.Mesh) (o.material as T.Material).dispose();
        });
        scene.remove(current);
    }
    current = undefined;
    assets = [];
}
// A single tiny repeatable texture; phase follows the same accumulated
// wheel time as the existing rigid wheels. No per-frame texture allocation.
const treadPattern = (() => {
    const width = 64,
        height = 8;
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const edge = y === 0 || y === height - 1;
            const value = x < 5 ? 105 : x < 9 ? 235 : edge ? 187 : 215;
            pixels.set([value, value, value, 255], (y * width + x) * 4);
        }
    }
    const texture = new T.DataTexture(pixels, width, height);
    texture.wrapS = T.RepeatWrapping;
    texture.repeat.set(30, 1);
    texture.magFilter = T.LinearFilter;
    texture.minFilter = T.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
})();
const isBlenderTank = (asset: ModelAsset) => asset.entry.key.startsWith('light-tank-blender-');
function makeModel(asset: ModelAsset, color: number, wire = false, unlit = false) {
    const model = new T.Group();
    const blend = hasJointBlend(asset);
    for (const [i, part] of asset.parts.entries()) {
        const material = unlit
            ? new T.MeshBasicMaterial({ vertexColors: true, wireframe: wire, color })
            : new T.MeshStandardMaterial({
                  vertexColors: true,
                  wireframe: wire,
                  color,
                  roughness: 0.92,
                  metalness: 0.04,
              });
        if (
            isBlenderTank(asset) &&
            part.name.startsWith('track_') &&
            part.geometry.hasAttribute('uv')
        )
            material.map = treadPattern;
        material.alphaHash = hasPartOpacity(part.name);
        const mesh = new T.Mesh(part.geometry, material);
        mesh.name = part.name;
        if (blend) {
            mesh.userData.jointBlend = studioJointBlend(material);
            mesh.userData.jointTargets = blendTargets(asset, i);
            mesh.frustumCulled = false;
        }
        mesh.matrixAutoUpdate = false;
        mesh.matrix.copy(part.matrix);
        model.add(mesh);
    }
    for (const kind of ['flash', 'smoke'] as const) {
        for (let i = 0; i < 2; i++) {
            const mesh = new T.Mesh(cueGeometries[kind], effectMaterial(kind));
            mesh.name = 'cue_' + kind;
            mesh.matrixAutoUpdate = false;
            mesh.matrix.makeScale(0, 0, 0);
            mesh.visible = false;
            model.add(mesh);
        }
    }
    return model;
}
function poseModel(
    model: T.Object3D,
    asset: ModelAsset,
    normalized: number,
    animation: Pose,
    sample?: AnimationSample,
) {
    const seconds = normalized * cycleSeconds(asset.entry.id, animation);
    const state = sample ?? loopSample(seconds, animation);
    if (isBlenderTank(asset))
        treadPattern.offset.x = (state.wheelPhase / cycleSeconds(asset.entry.id, 'move')) * 8;
    const body = bodyPose(asset.entry.category, seconds, animation, true, asset.entry.id, state);
    const matrices = asset.parts.map((part) =>
        body.clone().multiply(partPose(part, seconds, animation, true, asset.entry.id, state)),
    );
    for (const [j, part] of asset.parts.entries()) {
        const mesh = model.children[j];
        mesh.matrix.copy(matrices[j]);
        const blend = mesh.userData.jointBlend;
        if (blend) {
            const [a, b] = mesh.userData.jointTargets as [number, number];
            const inverse = matrices[j].clone().invert();
            blend.a.value.copy(inverse).multiply(matrices[a]);
            blend.b.value.copy(inverse).multiply(matrices[b]);
        }
        mesh.matrixWorldNeedsUpdate = true;
        if (mesh instanceof T.Mesh) {
            const opacity = partOpacity(part, state, true);
            mesh.visible = opacity > 0;
            mesh.material.opacity = opacity;
        }
    }
    const cues = animation === 'combat' ? combatCues(asset, seconds, state) : [];
    for (const kind of ['flash', 'smoke'] as const) {
        const list = cues.filter((c) => c.kind === kind);
        const meshes = model.children.filter((m) => m.name === 'cue_' + kind);
        for (const [i, mesh] of meshes.entries()) {
            const cue = list[i];
            mesh.visible = !!cue;
            if (!cue) {
                mesh.matrix.makeScale(0, 0, 0);
                mesh.matrixWorldNeedsUpdate = true;
            }
            if (cue && mesh instanceof T.Mesh && mesh.material instanceof T.ShaderMaterial) {
                mesh.matrix.copy(body).multiply(cueMatrix(cue));
                mesh.matrixWorldNeedsUpdate = true;
                mesh.material.uniforms.cueColor.value.setHex(cue.color);
            }
        }
    }
}
function applyPose() {
    current?.children.forEach((g, i) => {
        const asset = assets[i];
        if (asset) poseModel(g, asset, phase(), pose(), studioSample);
    });
}
function cameraView(angle: 'front' | 'rear' | 'side' | 'map' = 'front', mapSize = false) {
    const center = current
        ? new T.Box3().setFromObject(current).getCenter(new T.Vector3())
        : new T.Vector3();
    controls.target.copy(center);
    const points = {
        front: [3, 2.15, 4],
        rear: [-3, 2.1, -4],
        side: [4, 0.8, 0],
        map: [0, 5, 2.887],
    } as const;
    camera.position.set(points[angle][0], points[angle][1], points[angle][2]).add(center);
    camera.zoom = mapSize
        ? Math.min(
              0.85,
              ((lod() === 1 ? 32 : 56) * 3) /
                  Math.max(1, viewport.clientHeight) /
                  (current?.children.length === 2 ? 1.12 : 2.15),
          )
        : 1;
    camera.updateProjectionMatrix();
    controls.update();
    render();
}
function updateStats() {
    stats.textContent = assets
        .map((a) => {
            const e = a.entry;
            return [
                e.key,
                'Triangles  ' + e.triangles.toLocaleString(),
                'Meshes     ' + e.meshes,
                'Materials  ' + e.materials,
                'Size       ' + e.bounds.size.map((n) => n.toFixed(2)).join(' × '),
                'Pivot      ' + e.pivot.join(', '),
                'GLB        ' + (e.bytes / 1024).toFixed(1) + ' KiB',
                'Moving     ' + (e.movingParts.join(', ') || '—'),
            ].join('\n');
        })
        .join('\n\n');
}
function modelOptions() {
    const domain = select('domain').value,
        old = select('model').value;
    select('model').replaceChildren(
        ...(Object.keys(catalog) as Archetype[])
            .filter((id) => domain === 'all' || catalog[id] === domain)
            .map((id) => new Option(id.replaceAll('_', ' '), id)),
    );
    if (Array.from(select('model').options).some((o) => o.value === old))
        select('model').value = old;
    else select('model').selectedIndex = 0;
}
function presetOptions() {
    const old = select('preset').value;
    const source = select('infantry-source');
    source.disabled = !['infantry', 'light_armor', 'cavalry'].includes(select('model').value);
    if (source.disabled) source.value = 'procedural';
    select('preset').replaceChildren(
        ...(select('model').value === 'medium_armor' ? tankPresets : ['generic']).map(
            (p) => new Option(p, p),
        ),
    );
    if (Array.from(select('preset').options).some((o) => o.value === old))
        select('preset').value = old;
}
async function refresh(reset = false) {
    const rev = ++revision,
        id = select('model').value as Archetype,
        preset = select('preset').value as TankPreset;
    const prototype =
        id === 'infantry'
            ? 'infantry'
            : id === 'light_armor'
              ? 'light-tank'
              : id === 'cavalry'
                ? 'cavalry'
                : undefined;
    const source = prototype ? select('infantry-source').value : 'procedural';
    const ab = source === 'ab' && lod() !== 0;
    const paired = compare || ab;
    select('palette').disabled = source !== 'procedural';
    clear();
    by('counter').hidden = lod() !== 0;
    by('title').textContent =
        id.replaceAll('_', ' ') +
        ' / ' +
        (ab ? 'Original / Blender · LOD ' + lod() : compare ? 'LOD 1 + 2' : 'LOD ' + lod());
    if (lod() === 0 && !compare) {
        status.textContent = 'Strategic representation';
        stats.textContent = 'Counter only';
        render();
        return;
    }
    by('counter').hidden = true;
    status.textContent = 'Loading exported GLB…';
    const levels = compare && !ab ? ([1, 2] as const) : [lod() || 2];
    const keys = ab
        ? [modelKey(id, lod() || 2, preset), prototype + '-blender-lod' + lod()]
        : levels.map((l) =>
              source === 'blender' ? prototype + '-blender-lod' + l : modelKey(id, l, preset),
          );
    const models = await Promise.all(keys.map((key) => cache.load(key)));
    if (rev !== revision) return;
    if (models.some((a) => !a)) {
        status.textContent = 'Asset unavailable — counter fallback';
        by('counter').hidden = false;
        render();
        return;
    }
    assets = models as ModelAsset[];
    current = new T.Group();
    for (const [i, a] of assets.entries()) {
        const m = makeModel(
            a,
            source === 'procedural' ? palette() : palettes.generic,
            input('wire').checked,
            input('unlit').checked,
        );
        m.scale.setScalar((paired ? 1.12 : 2.15) / a.extent);
        m.position.x = paired ? (i === 0 ? -0.75 : 0.75) : 0;
        current.add(m);
    }
    scene.add(current);
    current.updateMatrixWorld(true);
    if (input('bounds').checked) {
        for (const model of current.children) {
            const helper = new T.Box3Helper(new T.Box3().setFromObject(model), 0xe0c08e);
            scene.add(helper);
            helpers.push(helper);
            const axes = new T.AxesHelper(0.4);
            axes.position.copy(model.position);
            scene.add(axes);
            helpers.push(axes);
        }
    }
    applyPose();
    updateStats();
    status.textContent =
        'Loaded · ' + assets.length + ' exported model' + (assets.length === 1 ? '' : 's');
    if (reset) cameraView();
    else render();
}
function download(canvas: HTMLCanvasElement, name: string) {
    canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob),
            a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    }, 'image/png');
}
async function sheet() {
    if (sheetBusy) return;
    sheetBusy = true;
    button('sheet').disabled = true;
    playing = false;
    cancelAnimationFrame(frame);
    const domain = select('domain').value,
        list = entries.filter((e) => domain === 'all' || e.category === domain);
    const cellW = 210,
        cellH = 150,
        cols = 8,
        output = document.createElement('canvas');
    output.width = cellW * cols;
    output.height = cellH * Math.ceil((list.length * 4) / cols);
    const ctx = output.getContext('2d')!;
    ctx.fillStyle = '#192628';
    ctx.fillRect(0, 0, output.width, output.height);
    const previous = current;
    const oldZoom = camera.zoom,
        oldPosition = camera.position.clone(),
        oldTarget = controls.target.clone();
    if (previous) previous.visible = false;
    for (const h of helpers) h.visible = false;
    by('counter').hidden = true;
    try {
        setSize(cellW, cellH - 32, 3.0);
        for (const [i, e] of list.entries()) {
            status.textContent = 'Contact sheet ' + (i + 1) + ' / ' + list.length;
            const a = await cache.load(e.key);
            if (!a) throw Error('Missing ' + e.key);
            const model = makeModel(a, palette());
            model.scale.setScalar(2.15 / a.extent);
            scene.add(model);
            for (const [j, angle] of (['front', 'side', 'rear', 'map'] as const).entries()) {
                background(j === 3 ? (e.category === 'naval' ? 'water' : 'terrain') : 'neutral');
                const points = {
                    front: [3, 2.15, 4],
                    rear: [-3, 2.1, -4],
                    side: [4, 0.8, 0],
                    map: [0, 5, 2.887],
                } as const;
                const center = new T.Box3().setFromObject(model).getCenter(new T.Vector3());
                camera.position
                    .set(points[angle][0], points[angle][1], points[angle][2])
                    .add(center);
                camera.lookAt(center);
                camera.zoom = j === 3 ? ((e.lod === 1 ? 32 : 56) * 3) / (cellH - 32) / 2.15 : 1;
                camera.updateProjectionMatrix();
                render();
                const k = i * 4 + j,
                    x = (k % cols) * cellW,
                    y = Math.floor(k / cols) * cellH;
                ctx.drawImage(renderer.domElement, x, y, cellW, cellH - 32);
                ctx.fillStyle = '#e2e4d7';
                ctx.font = '11px monospace';
                ctx.fillText(e.key, x + 5, y + cellH - 19, cellW - 10);
                ctx.fillStyle = '#a5b8af';
                ctx.fillText(angle + ' · ' + e.triangles + ' tri', x + 5, y + cellH - 6);
            }
            scene.remove(model);
            model.traverse((o) => {
                if (o instanceof T.Mesh) (o.material as T.Material).dispose();
            });
            if (i % 4 === 0) await new Promise<void>((r) => requestAnimationFrame(() => r()));
        }
        download(output, 'military-miniatures-' + domain + '-contact-sheet.png');
        status.textContent =
            'Contact sheet generated · ' + list.length + ' GLBs / ' + list.length * 4 + ' views';
    } catch (e) {
        status.textContent = String(e);
    } finally {
        sheetBusy = false;
        button('sheet').disabled = false;
        if (previous) previous.visible = true;
        for (const h of helpers) h.visible = true;
        by('counter').hidden = lod() !== 0 || compare;
        camera.zoom = oldZoom;
        camera.position.copy(oldPosition);
        controls.target.copy(oldTarget);
        background();
        resize();
        controls.update();
        render();
    }
}
// Diagnostic exports use the same GLB loader and renderer as the studio.
async function captureReview(
    key: string,
    animation: Pose = 'idle',
    normalized = 0,
    fullViews = false,
) {
    if (sheetBusy) throw Error('A capture is already in progress');
    const asset = await cache.load(key);
    if (!asset) throw Error('Missing ' + key);
    sheetBusy = true;
    const previous = current;
    const oldPosition = camera.position.clone();
    const oldQuaternion = camera.quaternion.clone();
    const oldZoom = camera.zoom;
    const oldBackground = scene.background;
    const oldFloorColor = floor.material.color.clone();
    const oldFloorY = floor.position.y;
    const oldFloorVisible = floor.visible;
    const model = makeModel(asset, palettes.generic);
    model.scale.setScalar(2.15 / asset.extent);
    const images: Record<string, string> = {};
    if (previous) previous.visible = false;
    for (const helper of helpers) helper.visible = false;
    scene.add(model);
    try {
        poseModel(model, asset, normalized, animation);
        model.updateMatrixWorld(true);
        setSize(1024, 1024, 3.4);
        const center = new T.Box3().setFromObject(model).getCenter(new T.Vector3());
        const views = [
            ['front', fullViews ? new T.Vector3(0, 0, 5) : new T.Vector3(3, 2.15, 4)],
            ['rear', fullViews ? new T.Vector3(0, 0, -5) : new T.Vector3(-3, 2.1, -4)],
            ...(fullViews ? [['threeQuarter', new T.Vector3(3, 2.15, 4)] as const] : []),
            ['side', new T.Vector3(4, 0, 0)],
            ...(fullViews && ['light_armor', 'cavalry'].includes(asset.entry.id)
                ? [['oppositeSide', new T.Vector3(-4, 0, 0)] as const]
                : []),
            ['top', new T.Vector3(0, 5, 0.0001)],
            ['map', new T.Vector3(0, 5, 2.887)],
        ] as const;
        for (const [name, offset] of views) {
            const map = name === 'map';
            background(map ? (asset.entry.category === 'naval' ? 'water' : 'terrain') : 'neutral');
            floor.visible = false;
            camera.position.copy(center).add(offset);
            camera.lookAt(center);
            camera.zoom = map ? ((asset.entry.lod === 1 ? 32 : 54) * 3.4) / (1024 * 2.15) : 1;
            camera.updateProjectionMatrix();
            render();
            images[name] = renderer.domElement.toDataURL('image/png').split(',')[1];
        }
        return images;
    } finally {
        scene.remove(model);
        model.traverse((o) => {
            if (o instanceof T.Mesh) (o.material as T.Material).dispose();
        });
        if (previous) previous.visible = true;
        for (const helper of helpers) helper.visible = true;
        scene.background = oldBackground;
        floor.material.color.copy(oldFloorColor);
        floor.position.y = oldFloorY;
        floor.visible = oldFloorVisible;
        camera.position.copy(oldPosition);
        camera.quaternion.copy(oldQuaternion);
        camera.zoom = oldZoom;
        sheetBusy = false;
        resize();
    }
}
// Fixed camera and normalized phases make loop seams directly comparable.
async function captureAnimation(
    key: string,
    animation: Pose,
    phases: number[],
    view: 'side' | 'front' | 'threeQuarter' | 'map' | 'oppositeSide' | 'top',
    transition?: { from: Pose; to: Pose },
) {
    if (sheetBusy) throw Error('A capture is already in progress');
    const asset = await cache.load(key);
    if (!asset) throw Error('Missing ' + key);
    sheetBusy = true;
    const previous = current,
        oldPosition = camera.position.clone(),
        oldQuaternion = camera.quaternion.clone(),
        oldZoom = camera.zoom,
        oldBackground = scene.background,
        oldFloorVisible = floor.visible,
        oldFloorColor = floor.material.color.clone(),
        oldFloorY = floor.position.y;
    if (previous) previous.visible = false;
    for (const helper of helpers) helper.visible = false;
    const model = makeModel(asset, palettes.generic);
    model.scale.setScalar(2.15 / asset.extent);
    scene.add(model);
    try {
        poseModel(model, asset, 0, 'idle');
        model.updateMatrixWorld(true);
        const center = new T.Box3().setFromObject(model).getCenter(new T.Vector3());
        const extent =
            animation === 'combat' &&
            ['carrier', 'submarine'].includes(asset.entry.id) &&
            view !== 'map'
                ? asset.entry.id === 'submarine'
                    ? 4.5
                    : 3.7
                : 3.05;
        setSize(384, 384, extent);
        background(
            view === 'map' ? (asset.entry.category === 'naval' ? 'water' : 'terrain') : 'neutral',
        );
        floor.visible = false;
        const offset =
            view === 'side'
                ? new T.Vector3(4, 0.6, 1.15)
                : view === 'oppositeSide'
                  ? new T.Vector3(-4, 0.6, 1.15)
                  : view === 'top'
                    ? new T.Vector3(0, 5, 0.0001)
                    : view === 'map'
                      ? new T.Vector3(0, 5, 2.887)
                      : view === 'front'
                        ? new T.Vector3(0, 0.6, 5)
                        : new T.Vector3(3, 2.15, 4);
        camera.position.copy(center).add(offset);
        camera.lookAt(center);
        camera.zoom =
            view === 'map' ? ((asset.entry.lod === 1 ? 32 : 54) * 3.05) / (384 * 2.15) : 1;
        camera.updateProjectionMatrix();
        const duration = transitionDuration(asset.entry.id);
        const track = new AnimationTrack(0, 0, duration);
        if (transition) {
            track.sample(transition.from, 0);
            track.sample(transition.from, duration);
            track.sample(transition.to, duration);
        }
        return phases.map((p) => {
            poseModel(
                model,
                asset,
                p,
                animation,
                transition
                    ? track.sample(transition.to, duration + p * (duration + 0.38))
                    : undefined,
            );
            render();
            return renderer.domElement.toDataURL('image/png').split(',')[1];
        });
    } finally {
        scene.remove(model);
        model.traverse((o) => {
            if (o instanceof T.Mesh) (o.material as T.Material).dispose();
        });
        if (previous) previous.visible = true;
        for (const helper of helpers) helper.visible = true;
        scene.background = oldBackground;
        floor.visible = oldFloorVisible;
        floor.material.color.copy(oldFloorColor);
        floor.position.y = oldFloorY;
        camera.position.copy(oldPosition);
        camera.quaternion.copy(oldQuaternion);
        camera.zoom = oldZoom;
        sheetBusy = false;
        resize();
    }
}
// Isolated real map batching path: no terrain, simulation or GPU timing claims.
async function benchmarkInfantry(key: string, count = 16) {
    const asset = await cache.load(key);
    if (!asset || count < 1 || count > 32) throw Error('Invalid benchmark');
    const batch = new AnimatedBatch(asset, count);
    const testScene = new T.Scene();
    testScene.add(light.clone(), sun.clone(), batch.mesh);
    const cam = new T.OrthographicCamera(-4, 4, 4, -4, 0.1, 100);
    cam.position.set(0, 10, 6);
    cam.lookAt(0, 0, 0);
    const instance = new T.Matrix4();
    const samples: number[] = [];
    let calls = 0,
        triangles = 0;
    try {
        for (let f = 0; f < 90; f++) {
            const start = performance.now();
            batch.reset();
            for (let i = 0; i < count; i++) {
                const t = f / 60 + i * 0.037;
                const sample = loopSample(t, 'move');
                const body = bodyPose(
                    asset.entry.category,
                    t,
                    'move',
                    true,
                    asset.entry.id,
                    sample,
                );
                batch.mesh.setMatrixAt(
                    i,
                    instance.makeTranslation((i % 8) * 0.85 - 3, 0, Math.floor(i / 8) * 1.1 - 1),
                );
                for (const [j, part] of asset.parts.entries())
                    batch.part(
                        i,
                        j,
                        body
                            .clone()
                            .multiply(partPose(part, t, 'move', true, asset.entry.id, sample)),
                        partOpacity(part, sample, true),
                    );
                batch.count++;
            }
            batch.finish();
            renderer.render(testScene, cam);
            if (f >= 15) samples.push(performance.now() - start);
            calls = renderer.info.render.calls;
            triangles = renderer.info.render.triangles;
        }
        samples.sort((a, b) => a - b);
        const geometry = batch.mesh.geometry;
        const bufferBytes = Object.values(geometry.attributes).reduce(
            (sum, a) => sum + a.array.byteLength,
            geometry.index?.array.byteLength ?? 0,
        );
        return {
            key,
            count,
            calls,
            triangles,
            bufferBytes,
            partMatrixBytes: count * asset.parts.length * 64,
            medianCpuMs: samples[Math.floor(samples.length / 2)],
            p95CpuMs: samples[Math.floor(samples.length * 0.95)],
        };
    } finally {
        batch.dispose();
        render();
    }
}
if (new URLSearchParams(location.search).has('review'))
    Object.assign(window, {
        captureMiniatureReview: captureReview,
        captureMiniatureAnimation: captureAnimation,
        benchmarkInfantry,
    });

function animate(t: number) {
    if (!playing) return;
    if (!studioTrack) resetPlayback();
    if (lastPlayFrame) studioTime += Math.min(0.25, Math.max(0, (t - lastPlayFrame) / 1000));
    lastPlayFrame = t;
    studioSample = studioTrack!.sample(pose(), studioTime);
    const seconds = pose() === 'combat' ? studioSample.combatPhase : studioSample.motionPhase;
    const duration = cycleSeconds(select('model').value, pose());
    input('phase').value = String((seconds / duration) % 1);
    applyPose();
    render();
    frame = requestAnimationFrame(animate);
}
async function init() {
    try {
        entries = (await manifest).entries;
        select('palette').replaceChildren(...Object.keys(palettes).map((p) => new Option(p, p)));
        modelOptions();
        presetOptions();
        background();
        lighting();
        resize();
        await refresh(true);
    } catch (e) {
        status.textContent = String(e);
    }
}
select('domain').onchange = () => {
    modelOptions();
    presetOptions();
    resetPlayback();
    void refresh(true);
};
select('model').onchange = () => {
    presetOptions();
    resetPlayback();
    void refresh(true);
};
for (const id of ['palette', 'preset', 'lod', 'infantry-source'])
    select(id).onchange = () => {
        if (id === 'lod' || id === 'infantry-source') compare = false;
        void refresh(id === 'lod' || id === 'infantry-source');
    };
for (const id of ['wire', 'bounds', 'unlit']) input(id).onchange = () => void refresh();
select('background').onchange = () => {
    background();
    render();
};
select('lighting').onchange = () => {
    lighting();
    render();
};
select('animation').onchange = () => {
    if (playing && studioTrack) studioSample = studioTrack.sample(pose(), studioTime);
    else resetPlayback();
    applyPose();
    render();
};
input('phase').oninput = () => {
    resetPlayback();
    applyPose();
    render();
};
button('compare').onclick = () => {
    if (select('infantry-source').value === 'ab') select('infantry-source').value = 'blender';
    compare = !compare;
    void refresh(true);
};
button('reset').onclick = () => cameraView();
button('map-angle').onclick = () => cameraView('map');
button('map-size').onclick = () => cameraView('map', true);
button('shot').onclick = () => {
    render();
    download(renderer.domElement, 'miniature-' + select('model').value + '-lod' + lod() + '.png');
};
button('sheet').onclick = () => void sheet();
button('play').onclick = () => {
    playing = !playing;
    button('play').textContent = playing ? 'Pause' : 'Play';
    if (playing) {
        if (!studioTrack) resetPlayback();
        lastPlayFrame = 0;
        frame = requestAnimationFrame(animate);
    } else cancelAnimationFrame(frame);
};
button('restart').onclick = () => {
    input('phase').value = '0';
    resetPlayback();
    applyPose();
    render();
};
window.addEventListener(
    'pagehide',
    () => {
        playing = false;
        cancelAnimationFrame(frame);
        observer.disconnect();
        controls.dispose();
        clear();
        cache.dispose();
        Object.values(cueGeometries).forEach((g) => g.dispose());
        floor.geometry.dispose();
        floor.material.dispose();
        renderer.dispose();
    },
    { once: true },
);
void init();
