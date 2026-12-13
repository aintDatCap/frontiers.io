import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { hasPartOpacity } from './pose';
import type { ModelAsset } from './assets';
import { blendTargets, hasJointBlend } from './infantry-blend';

// Rigid part matrices are stored in a texture indexed by instance and part.
// A single instanced draw per archetype replaces one draw per moving limb.
export class AnimatedBatch {
    readonly mesh: T.InstancedMesh;
    private readonly matrices: Float32Array;
    private readonly texture: T.DataTexture;
    private readonly stride: number;
    count = 0;
    constructor(
        readonly asset: ModelAsset,
        capacity: number,
    ) {
        this.stride = asset.parts.length * 16;
        this.matrices = new Float32Array(this.stride * capacity);
        this.texture = new T.DataTexture(
            this.matrices,
            asset.parts.length * 4,
            capacity,
            T.RGBAFormat,
            T.FloatType,
        );
        this.texture.magFilter = this.texture.minFilter = T.NearestFilter;
        this.texture.needsUpdate = true;
        const blend = hasJointBlend(asset);
        const geometries = asset.parts.map((part, i) => {
            const geometry = part.geometry.clone();
            geometry.setAttribute(
                'rigidPart',
                new T.BufferAttribute(
                    new Float32Array(geometry.getAttribute('position').count).fill(i),
                    1,
                ),
            );
            if (blend) {
                const [a, b] = blendTargets(asset, i);
                const count = geometry.getAttribute('position').count;
                geometry.setAttribute(
                    'jointIndexA',
                    new T.BufferAttribute(new Float32Array(count).fill(a), 1),
                );
                geometry.setAttribute(
                    'jointIndexB',
                    new T.BufferAttribute(new Float32Array(count).fill(b), 1),
                );
            }
            return geometry;
        });
        const geometry = mergeGeometries(geometries);
        geometries.forEach((g) => g.dispose());
        if (!geometry) throw Error('Incompatible rigid geometry: ' + asset.entry.key);
        const material = asset.parts[0].material.clone();
        material.alphaHash = asset.parts.some((p) => hasPartOpacity(p.name));
        material.onBeforeCompile = (shader) => {
            shader.uniforms.rigidMatrices = { value: this.texture };
            shader.vertexShader = shader.vertexShader.replace(
                '#include <common>',
                `#include <common>
                uniform highp sampler2D rigidMatrices;
                attribute float rigidPart;
                varying float rigidAlpha;
                ${blend ? 'attribute float _blend_a; attribute float _blend_b; attribute float jointIndexA; attribute float jointIndexB;' : ''}
                mat4 rigidTransform(float part) {
                    int x = int(part) * 4;
                    int y = gl_InstanceID;
                    return mat4(texelFetch(rigidMatrices, ivec2(x,y), 0),
                                texelFetch(rigidMatrices, ivec2(x+1,y), 0),
                                texelFetch(rigidMatrices, ivec2(x+2,y), 0),
                                texelFetch(rigidMatrices, ivec2(x+3,y), 0));
                }`,
            );
            shader.vertexShader = shader.vertexShader
                .replace(
                    '#include <beginnormal_vertex>',
                    `#include <beginnormal_vertex>
                    mat4 rigid = rigidTransform(rigidPart);
                    rigidAlpha = rigid[3][3]; rigid[3][3] = 1.0;
                    ${blend ? 'mat4 a = rigidTransform(jointIndexA); mat4 b = rigidTransform(jointIndexB); a[3][3] = 1.0; b[3][3] = 1.0; rigid = rigid*(1.0-_blend_a-_blend_b)+a*_blend_a+b*_blend_b;' : ''}
                    objectNormal = normalize(mat3(rigid)*objectNormal);`,
                )
                .replace(
                    '#include <begin_vertex>',
                    '#include <begin_vertex>\n transformed = (rigid * vec4(transformed,1.0)).xyz;',
                );
            shader.fragmentShader = shader.fragmentShader
                .replace('#include <common>', '#include <common>\n varying float rigidAlpha;')
                .replace(
                    '#include <alphahash_fragment>',
                    'diffuseColor.a *= rigidAlpha;\n #include <alphahash_fragment>',
                );
        };
        material.customProgramCacheKey = () =>
            blend ? 'rigid-miniature-blend-v1' : 'rigid-miniature-v1';
        this.mesh = new T.InstancedMesh(geometry, material, capacity);
        this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        this.mesh.count = 0;
        this.mesh.visible = false;
        // The layer culls each candidate against the viewport before submission;
        // static GLB bounds do not contain a launched aircraft/torpedo.
        this.mesh.frustumCulled = false;
    }
    reset() {
        this.count = 0;
        this.mesh.count = 0;
        this.mesh.visible = false;
    }
    part(instance: number, part: number, matrix: T.Matrix4, opacity = 1) {
        const offset = instance * this.stride + part * 16;
        matrix.toArray(this.matrices, offset);
        this.matrices[offset + 15] = opacity;
    }
    finish() {
        this.mesh.count = this.count;
        this.mesh.visible = this.count > 0;
        if (!this.count) return;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        this.texture.needsUpdate = true;
    }
    dispose() {
        this.mesh.dispose();
        this.mesh.geometry.dispose();
        (this.mesh.material as T.Material).dispose();
        this.texture.dispose();
    }
}
