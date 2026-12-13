import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { politicalWeight } from '../../src/terrain-material';
import { smoothstep } from '../../src/map-lod';

const query = new URLSearchParams(location.search);
const region = query.get('region') ?? 'alps';
const style = query.get('style') ?? 'sculpted';
const mode = query.get('mode') ?? 'political';
const zoom = Number(query.get('zoom') ?? 12);
const tilt = (Number(query.get('tilt') ?? 30) * Math.PI) / 180;
const dir = '/test-results/strategic-atlas/prototypes/';
const prefix = dir + region + '-' + style;
async function load(path, method) {
    const response = await fetch(path);
    if (!response.ok) throw new Error(path + ': ' + response.status);
    return response[method]();
}
const [gltf, maskInfo, bytes, surface] = await Promise.all([
    new GLTFLoader().loadAsync(prefix + '.glb'),
    load(dir + region + '-mask.json', 'json'),
    load(dir + region + '-mask.rgba', 'arrayBuffer'),
    load(prefix + '-surface.json', 'json'),
]);
const political = new THREE.DataTexture(new Uint8Array(bytes), maskInfo.width, maskInfo.height);
political.colorSpace = THREE.NoColorSpace;
political.magFilter = THREE.NearestFilter;
political.minFilter = THREE.NearestFilter;
political.generateMipmaps = false;
political.needsUpdate = true;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x222f38);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const bounds = new THREE.Box3().setFromObject(gltf.scene);
const center = bounds.getCenter(new THREE.Vector3());
const { cols, rows, step, heights } = surface;
const heightAt = (x, z) => {
    const u = Math.max(0, Math.min(cols, x / step)),
        v = Math.max(0, Math.min(rows, z / step));
    const i = Math.min(cols - 1, Math.floor(u)),
        j = Math.min(rows - 1, Math.floor(v));
    const a = heights[j * (cols + 1) + i],
        b = heights[j * (cols + 1) + i + 1],
        c = heights[(j + 1) * (cols + 1) + i],
        d = heights[(j + 1) * (cols + 1) + i + 1];
    const fx = u - i,
        fy = v - j;
    return fx + fy <= 1
        ? a + (b - a) * fx + (c - a) * fy
        : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
};
gltf.scene.traverse((obj) => {
    if (!obj.isMesh) return;
    const physical = obj.material.map;
    physical.colorSpace = THREE.NoColorSpace;
    physical.magFilter = THREE.LinearFilter;
    physical.minFilter = THREE.LinearFilter;
    physical.generateMipmaps = false;
    obj.material = new THREE.ShaderMaterial({
        uniforms: {
            physical: { value: physical },
            political: { value: political },
            weight: { value: politicalWeight(mode, zoom) },
        },
        vertexShader: `
          varying vec2 vUV; varying vec3 vNormal;
          void main(){vUV=uv; vNormal=normal; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
        `,
        fragmentShader: `
          uniform sampler2D physical,political; uniform float weight;
          varying vec2 vUV; varying vec3 vNormal;
          vec3 linearColor(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));}
          vec3 displayColor(vec3 c){return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));}
          void main(){
            vec3 base=linearColor(texture2D(physical,vUV).rgb);
            vec4 mask=texture2D(political,vUV);
            vec3 nation=linearColor(mask.rgb);
            vec3 n=normalize(vNormal);
            float light=dot(n,normalize(vec3(-.72,.66,-.48)));
            float tone=clamp(.95+.88*(light-.60),.60,1.28);
            vec3 color=mix(base*tone,nation*mix(1.,tone,.50),weight);
            gl_FragColor=vec4(displayColor(clamp(mix(linearColor(vec3(88.,121.,140.)/255.),color,mask.a),0.,1.)),1.);
          }
        `,
        toneMapped: false,
    });
});
scene.add(gltf.scene);
const lineData = { country: [], province: [], coast: [] };
for (const line of maskInfo.lines) {
    const p = line.points;
    for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2],
            az = p[i - 1],
            bx = p[i],
            bz = p[i + 1];
        if (
            Math.min(ax, bx) < 0 ||
            Math.max(ax, bx) > cols * step ||
            Math.min(az, bz) < 0 ||
            Math.max(az, bz) > rows * step
        )
            continue;
        const count = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.18));
        for (let j = 0; j < count; j++) {
            const t = j / count,
                u = (j + 1) / count;
            const x = ax + (bx - ax) * t,
                z = az + (bz - az) * t,
                X = ax + (bx - ax) * u,
                Z = az + (bz - az) * u;
            lineData[line.kind].push(x, heightAt(x, z) + 0.035, z, X, heightAt(X, Z) + 0.035, Z);
        }
    }
}
for (const [kind, color, width, opacity] of [
    ['coast', 0x344c55, 1.0, 0.8],
    ['province', 0x424e47, 0.85, 0.58 * smoothstep(8, 14, zoom)],
    ['country', 0x383c32, 2.1, 0.94],
]) {
    if (opacity === 0 || !lineData[kind].length) continue;
    const geom = new LineSegmentsGeometry();
    geom.setPositions(lineData[kind]);
    const mat = new LineMaterial({
        color,
        linewidth: width,
        transparent: true,
        opacity,
        depthWrite: false,
        alphaToCoverage: true,
    });
    mat.resolution.set(innerWidth, innerHeight);
    const line = new LineSegments2(geom, mat);
    line.renderOrder = kind === 'country' ? 3 : kind === 'coast' ? 2 : 1;
    scene.add(line);
}
const camera = new THREE.OrthographicCamera(
    -innerWidth / zoom / 2,
    innerWidth / zoom / 2,
    innerHeight / zoom / 2,
    -innerHeight / zoom / 2,
    0.1,
    1000,
);
const points = { alps: [40, 22], 'north-sea': [46, 30], mediterranean: [65, 23], desert: [44, 45] };
const focus = query.get('focus');
const point = focus === 'desert' ? points.desert : points[region];
const [x, z] = zoom >= 20 ? point : [center.x, center.z];
const target = new THREE.Vector3(x, heightAt(x, z), z);
camera.position.copy(target).add(new THREE.Vector3(0, 200 * Math.cos(tilt), 200 * Math.sin(tilt)));
camera.up.set(0, 0, -1);
camera.lookAt(target);
renderer.render(scene, camera);
document.getElementById('status').textContent =
    region +
    ' / ' +
    style +
    ' / ' +
    mode +
    ' / ' +
    zoom +
    '× / ' +
    Math.round((tilt * 180) / Math.PI) +
    '° · ' +
    cols * rows * 2 +
    ' terrain triangles' +
    (focus ? ' / ' + focus : '');
document.body.dataset.ready = 'true';
