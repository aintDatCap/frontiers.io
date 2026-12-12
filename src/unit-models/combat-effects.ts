import { Color, PlaneGeometry, ShaderMaterial, DoubleSide, NormalBlending } from 'three';
import type { CombatCue } from './pose';

// Shared camera-facing soft effects. Instanced on the map, ordinary meshes in
// the studio. Geometry is one quad, never an opaque polygonal smoke blob.
export function effectGeometry() {
    return new PlaneGeometry(2, 2);
}
export function effectMaterial(kind: CombatCue['kind']) {
    return new ShaderMaterial({
        uniforms: {
            cueColor: { value: new Color(0xffffff) },
            flash: { value: kind === 'flash' ? 1 : 0 },
        },
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        forceSinglePass: true,
        blending: NormalBlending,
        vertexShader: `
            varying vec2 vCueUv;
            varying vec3 vCueColor;
            uniform vec3 cueColor;
            uniform float flash;
            void main(){
                mat4 transform=modelViewMatrix;
                #ifdef USE_INSTANCING
                    transform=modelViewMatrix*instanceMatrix;
                #endif
                vec4 center=transform*vec4(0.,0.,0.,1.);
                float sx=length(transform[0].xyz);
                float sy=length(transform[1].xyz);
                vec2 forward=transform[2].xy;
                float projected=length(forward);
                vec2 dir=projected>.00001?forward/projected:vec2(1.,0.);
                vec2 perp=vec2(-dir.y,dir.x);
                vec2 offset=flash>.5?dir*position.x*max(sx,projected)+perp*position.y*sy:
                    vec2(position.x*sx,position.y*sy);
                gl_Position=projectionMatrix*(center+vec4(offset,0.,0.));
                vCueUv=uv*2.-1.;
                vCueColor=cueColor;
                #ifdef USE_INSTANCING_COLOR
                    vCueColor*=instanceColor;
                #endif
            }
        `,
        fragmentShader: `
            varying vec2 vCueUv;
            varying vec3 vCueColor;
            uniform float flash;
            float puff(vec2 p,vec2 c,float r){
                return exp(-dot(p-c,p-c)/(r*r));
            }
            void main(){
                vec2 p=vCueUv;
                float edge=1.-smoothstep(.72,1.,length(p));
                if(flash>.5){
                    float core=exp(-13.*dot(p,p));
                    float flare=exp(-3.2*p.x*p.x-22.*p.y*p.y);
                    float cross=exp(-20.*p.x*p.x-4.*p.y*p.y)*.65;
                    float a=clamp(core+flare+cross,0.,1.)*edge;
                    gl_FragColor=vec4(mix(vCueColor,vec3(1.,.96,.79),core),a);
                }else{
                    float density=max(puff(p,vec2(-.26,-.12),.52),max(puff(p,vec2(.24,.18),.46),puff(p,vec2(.12,-.36),.38)));
                    float a=smoothstep(.04,.72,density)*edge*.52;
                    gl_FragColor=vec4(vCueColor,a);
                }
                #include <tonemapping_fragment>
                #include <colorspace_fragment>
            }
        `,
    });
}
