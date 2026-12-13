import * as T from 'three';
import type { ModelAsset } from './assets';

/** The two scalar weights are authored on the Blender mesh's vertices.
 * Each surface has at most three influences, including its original rigid part.
 */
export function blendTargets(asset: ModelAsset, i: number): [number, number] {
    const name = asset.parts[i].name;
    const find = (n: string) => {
        const index = asset.parts.findIndex((p) => p.name === n);
        if (index < 0) throw Error('Missing prototype blend target ' + n);
        return index;
    };
    if (name.startsWith('cavb_')) {
        if (name === 'cavb_rider') return [find('cavb_body'), i];
        if (name === 'cavb_arm' || name === 'cavb_reins') return [find('cavb_rider'), i];
        const joint = /^(cavb_(?:front|rear)_[lr])_(upper|lower|foot)$/.exec(name);
        if (!joint) return [i, i];
        const prefix = joint[1];
        if (joint[2] === 'upper') return [find(prefix + '_lower'), find('cavb_body')];
        if (joint[2] === 'lower') return [find(prefix + '_upper'), find(prefix + '_foot')];
        return [find(prefix + '_lower'), i];
    }
    if (!name.endsWith('_blender')) return [i, i];
    if (/upper[LR]_blender$/.test(name))
        return [
            find(name.replace('upper', 'lower')),
            find(name.replace(/upper[LR]_blender$/, 'body_blender')),
        ];
    if (name.endsWith('thigh_blender'))
        return [
            find(name.replace('thigh_blender', 'shin_blender')),
            find(name.replace(/^leg_-?1_/, '').replace('thigh_blender', 'body_blender')),
        ];
    if (name.endsWith('shin_blender'))
        return [find(name.replace('shin_blender', 'foot_blender')), i];
    return [i, i];
}
export function hasJointBlend(asset: ModelAsset) {
    return asset.parts.every(
        (p) => p.geometry.hasAttribute('_blend_a') && p.geometry.hasAttribute('_blend_b'),
    );
}

/** Studio path uses identical blend weights and transforms as the map batch.
 * The mesh remains rigidly transformed by its own matrix; the other two
 * influences are supplied relative to that matrix.
 */
export function studioJointBlend(material: T.Material) {
    const a = { value: new T.Matrix4() };
    const b = { value: new T.Matrix4() };
    material.onBeforeCompile = (shader) => {
        shader.uniforms.jointA = a;
        shader.uniforms.jointB = b;
        shader.vertexShader = shader.vertexShader
            .replace(
                '#include <common>',
                `#include <common>
            attribute float _blend_a;
            attribute float _blend_b;
            uniform mat4 jointA;
            uniform mat4 jointB;
            mat4 jointMatrix() {
                return mat4(1.0) * (1.0 - _blend_a - _blend_b)
                    + jointA * _blend_a + jointB * _blend_b;
            }`,
            )
            .replace(
                '#include <beginnormal_vertex>',
                '#include <beginnormal_vertex>\n objectNormal = normalize(mat3(jointMatrix()) * objectNormal);',
            )
            .replace(
                '#include <begin_vertex>',
                '#include <begin_vertex>\n transformed = (jointMatrix() * vec4(transformed, 1.0)).xyz;',
            );
    };
    material.customProgramCacheKey = () => 'infantry-joint-blend-v1';
    return { a, b };
}
