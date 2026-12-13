import { ShaderMaterial, DoubleSide, type Texture } from 'three';
import type { MapMode } from './map';
import { smoothstep } from './map-lod';
export { smoothstep } from './map-lod';

export const ATLAS_SEA_COLOR = 0x58798c;
export const ATLAS_BACKGROUND_COLOR = 0x222f38;

/** Mute territory paint without changing national identity or counter colors. */
export function atlasPoliticalColor(color: number): number {
    const r = (color >>> 16) & 255,
        g = (color >>> 8) & 255,
        b = color & 255;
    const luma = r * 0.299 + g * 0.587 + b * 0.114;
    const mute = (channel: number) => Math.round(channel * 0.8 + luma * 0.2);
    return (mute(r) << 16) | (mute(g) << 8) | mute(b);
}

/** Political ownership stays dominant, even at the tactical maximum.
 * Explicit thematic modes display their semantic color unmodified. */
export function politicalWeight(mode: MapMode, zoom: number) {
    if (mode === 'terrain') return 0;
    if (mode !== 'political') return 1;
    return 0.9 - 0.15 * smoothstep(1, 4, zoom) - 0.1 * smoothstep(4, 12, zoom);
}

const categoricalLookup = `
    vec4 categoryAt(vec2 point,out ivec2 cell){
                ivec2 size=textureSize(lookup,0);
                vec2 raster=clamp(vec2(point.x,1.-point.y)*vec2(size),vec2(0.),vec2(size)-.001);
                cell=ivec2(floor(raster));
                vec4 categorical=texelFetch(lookup,cell,0);
                // Only the sub-cell position is interpolated; the ID/owner sample is exact.
                // Relative neighbor patches reproduce the authoritative shared-edge picker.
                if(refine>.5){
                    ivec3 encoded=ivec3(floor(categorical.rgb*255.+.5));
                    int patternIndex=encoded.r+encoded.g*256+encoded.b*65536;
                    if(patternIndex>0){
                        ivec2 subcell=ivec2(floor(fract(raster)*8.));
                        ivec2 offset=ivec2(patternIndex%tilesPerRow,patternIndex/tilesPerRow)*8+subcell;
                        int slot=int(floor(texelFetch(patterns,offset,0).r*255.+.5));
                        cell=clamp(cell+ivec2(slot%3-1,slot/3-1),ivec2(0),size-1);
                        categorical=texelFetch(lookup,cell,0);
                    }
                }
        return categorical;
    }
`;
export function createRiverMaterial(lookup: Texture, patterns: Texture, tilesPerRow: number) {
    return new ShaderMaterial({
        toneMapped: false,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        forceSinglePass: true,
        uniforms: {
            lookup: { value: lookup },
            patterns: { value: patterns },
            tilesPerRow: { value: tilesPerRow },
            refine: { value: 1 },
            alpha: { value: 0 },
        },
        vertexShader: `
            varying vec2 vUv;
            void main(){vUv=vec2(position.x/1440.,1.+position.y/600.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
        `,
        fragmentShader: `
            uniform sampler2D lookup,patterns;
            uniform int tilesPerRow;
            uniform float refine,alpha;
            varying vec2 vUv;
            ${categoricalLookup}
            void main(){
                ivec2 cell;
                if(categoryAt(vUv,cell).a<.5)discard;
                gl_FragColor=vec4(vec3(82.,127.,137.)/255.,alpha);
            }
        `,
    });
}
export function createTerrainMaterial(
    political: Texture,
    physical: Texture,
    lookup: Texture,
    patterns: Texture,
    tilesPerRow: number,
) {
    return new ShaderMaterial({
        toneMapped: false,
        uniforms: {
            political: { value: political },
            physical: { value: physical },
            lookup: { value: lookup },
            patterns: { value: patterns },
            tilesPerRow: { value: tilesPerRow },
            politicalMix: { value: 1 },
            thematic: { value: 0 },
            refine: { value: 0 },
        },
        vertexShader: `
            varying vec2 vUv;
            varying vec3 vNormal;
            void main(){
                vUv=uv;vNormal=normal;
                gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            }
        `,
        fragmentShader: `
            uniform sampler2D political,physical,lookup,patterns;
            uniform int tilesPerRow;
            uniform float politicalMix,thematic,refine;
            varying vec2 vUv;
            varying vec3 vNormal;
            vec3 linearColor(vec3 c){
                return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
            }
            vec3 displayColor(vec3 c){
                return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(vec3(.0031308),c));
            }
            ${categoricalLookup}
            void main(){
                ivec2 cell;
                vec4 categorical=categoryAt(vUv,cell);
                vec3 nation=texelFetch(political,cell,0).rgb;
                if(thematic>.5){gl_FragColor=vec4(nation,1.);return;}
                if(categorical.a<.5){gl_FragColor=vec4(vec3(88.,121.,140.)/255.,1.);return;}
                vec3 base=linearColor(texture2D(physical,vUv).rgb);
                vec3 n=normalize(vNormal);
                float light=dot(n,normalize(vec3(-.72,.48,.66)));
                float tone=clamp(.95+.88*(light-.60),.60,1.28);
                vec3 color=mix(base*tone,linearColor(nation)*mix(1.,tone,.50),politicalMix);
                gl_FragColor=vec4(displayColor(clamp(color,0.,1.)),1.);
            }
        `,
    });
}
