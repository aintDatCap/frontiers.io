import { ShaderMaterial, type Texture } from 'three';
import type { MapMode } from './map';

import { smoothstep } from './map-lod';
export { smoothstep } from './map-lod';

// Display-space colors shared by the 3D terrain and its flat-map fallback.
export const ATLAS_SEA_COLOR = 0x354a57;
export const ATLAS_BACKGROUND_COLOR = 0x222f38;

/** Mute territory paint without changing national identity or counter colors. */
export function atlasPoliticalColor(color: number): number {
    const r = (color >>> 16) & 255;
    const g = (color >>> 8) & 255;
    const b = color & 255;
    const luma = r * 0.299 + g * 0.587 + b * 0.114;
    const mute = (channel: number) => Math.round(channel * 0.8 + luma * 0.2);
    return (mute(r) << 16) | (mute(g) << 8) | mute(b);
}

/** Strategic political colors fade continuously to a physical atlas.
 * Explicit thematic modes retain their meaning regardless of zoom. */
export function politicalWeight(mode: MapMode, zoom: number): number {
    if (mode === 'terrain') return 0;
    if (mode !== 'political') return 0.88;
    return 0.97 * (1 - smoothstep(1.0, 10, zoom));
}

export function createTerrainMaterial(
    political: Texture,
    physical: Texture,
    biome: Texture,
    geographic: boolean,
) {
    return new ShaderMaterial({
        toneMapped: false,
        uniforms: {
            political: { value: political },
            physical: { value: physical },
            biome: { value: biome },
            geographic: { value: geographic ? 1 : 0 },
            politicalMix: { value: 1 },
            detail: { value: 0 },
            strategic: { value: 1 },
        },
        vertexShader: `
      varying vec2 vUv;
      varying vec3 vSurface;
      varying vec3 vNormal;
      void main() {
        vUv = uv;
        vSurface = position;
        vNormal = normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
        fragmentShader: `
      uniform sampler2D political;
      uniform sampler2D physical;
      uniform sampler2D biome;
      uniform float geographic;
      uniform float politicalMix;
      uniform float detail;
      uniform float strategic;
      varying vec2 vUv;
      varying vec3 vSurface;
      varying vec3 vNormal;

      // Continuous deterministic detail in map coordinates, not scattered props.
      float hash(vec2 p) {
        vec3 p3=fract(vec3(p.xyx)*0.1031);
        p3+=dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p) {
        vec2 i=floor(p), f=fract(p);
        vec2 s=f*f*(3.0-2.0*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),s.x),
                   mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),s.x),s.y);
      }
      float filteredNoise(vec2 p) {
        float footprint=max(length(dFdx(p)),length(dFdy(p)));
        return mix(noise(p),0.5,smoothstep(0.35,1.3,footprint));
      }
      // Keep baked relief and coastline detail while softening the atlas palette.
      vec3 strategicPhysical(vec3 natural) {
        vec3 base=natural*vec3(0.82,0.82,0.77);
        return mix(base,vec3(dot(base,vec3(0.299,0.587,0.114))),0.18);
      }
      void main() {
        vec3 nation=texture2D(political,vUv).rgb;
        // Cheap strategic path: two texture reads, no biome/noise/lighting work.
        if(strategic>=0.999) {
          vec3 physicalColor=strategicPhysical(texture2D(physical,vUv).rgb);
          gl_FragColor=vec4(mix(physicalColor,nation,politicalMix),1.0);
          return;
        }
        vec4 mask=texture2D(biome,vUv);
        vec3 natural=texture2D(physical,vUv).rgb;
        vec2 p=vec2(vSurface.x,-vSurface.y);
        vec3 n=normalize(vNormal);
        float relief=clamp(dot(n,normalize(vec3(-0.45,0.65,0.85))),0.0,1.0);
        float slope=1.0-clamp(n.z,0.0,1.0);
        vec4 regional=textureLod(biome,vUv,4.0);
        float forest=geographic>0.5 ? smoothstep(0.008,0.12,natural.g-natural.r) : regional.r;
        float desert=clamp(regional.g*0.88+smoothstep(0.025,0.11,natural.r-natural.g)*0.45,0.0,1.0);
        float rock=smoothstep(2.0,5.5,vSurface.z)*0.8+slope*0.25;
        float snow=smoothstep(0.81,0.97,min(natural.r,min(natural.g,natural.b)))
          *(1.0-smoothstep(0.02,0.12,max(natural.r,max(natural.g,natural.b))-min(natural.r,min(natural.g,natural.b))))
          *max(smoothstep(5.0,8.0,vSurface.z),smoothstep(60.0,74.0,84.0-p.y*0.25));
        float humid=smoothstep(0.0,0.09,natural.g-natural.r);
        vec3 grass=mix(vec3(0.52,0.53,0.32),vec3(0.38,0.47,0.27),humid);
        vec3 canopy=mix(vec3(0.32,0.39,0.22),vec3(0.20,0.32,0.19),humid);
        vec3 earth=mix(grass,canopy,forest*0.88);
        earth=mix(earth,vec3(0.72,0.60,0.41),desert*(1.0-forest*0.6));
        earth=mix(earth,vec3(0.52,0.49,0.43),clamp(rock,0.0,0.88));
        earth=mix(earth,vec3(0.79,0.80,0.76),snow*0.9);
        // Preserve the geographic land-cover pattern and baked shaded relief.
        float luma=dot(natural,vec3(0.299,0.587,0.114));
        earth*=clamp(0.64+luma*0.49,0.7,1.13);
        earth=mix(earth,natural*vec3(0.78,0.78,0.72),0.27);
        if(detail>0.001) {
          float macro=filteredNoise(p*0.55);
          float medium=filteredNoise(p*3.1);
          float fine=filteredNoise(p*13.0);
          float tiny=filteredNoise(p*31.0);
          float canopyNoise=(medium-0.5)*0.16+(fine-0.5)*0.34+(tiny-0.5)*0.16;
          float ripple=sin(p.x*3.4+p.y*7.0+noise(p*0.55)*7.0);
          ripple*=1.0-smoothstep(0.25,1.0,max(length(dFdx(p*7.0)),length(dFdy(p*7.0))));
          float grain=(macro-0.5)*0.12+(medium-0.5)*0.14+(fine-0.5)*0.10+(tiny-0.5)*0.07;
          earth*=1.0+detail*(grain+forest*canopyNoise+desert*ripple*0.075);
        }
        earth*=mix(0.90+0.12*relief,0.64+0.44*relief,detail);
        // Geographic source supplies actual shoreline; do not blur a categorical
        // province mask across the coastline at tactical zoom.
        float sourceWater=smoothstep(0.025,0.12,natural.b-natural.r)*smoothstep(0.015,0.09,natural.b-natural.g);
        float land=geographic>0.5 ? 1.0-sourceWater : smoothstep(0.25,0.75,mask.a);
        vec3 ocean=mix(vec3(0.17,0.25,0.30),vec3(0.32,0.40,0.43),clamp(natural.g,0.0,1.0));
        vec3 terrain=mix(ocean,earth,land);
        vec3 politicalColor=nation*mix(0.91,1.02,relief);
        vec3 color=mix(terrain,politicalColor,politicalMix);
        if(strategic>0.0)color=mix(color,mix(strategicPhysical(natural),nation,politicalMix),strategic);
        // Textures hold display-space colors; output them once, without a
        // second transfer or tone mapping pass.
        gl_FragColor=vec4(clamp(color,0.0,1.0),1.0);
      }
    `,
    });
}
