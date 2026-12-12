import { Sculpt, paint as p } from './shapes';
import type { Archetype } from './registry';
type XY=[number,number];
const ellipse=(w:number,h:number,y:number,n:number):XY[]=>Array.from({length:n},(_,i)=>{const a=i*2*Math.PI/n;return [Math.cos(a)*w/2,y+Math.sin(a)*h/2];});
function fuselage(s:Sculpt,x:number,y:number,l:number,w:number,h:number,c:number,z=0){
 s.loft([[-.5,.15],[-.39,.7],[-.12,1],[.22,.92],[.43,.73],[.5,.25]].map(([k,r])=>({z:z+k*l,points:ellipse(w*r,h*r,y,s.segments).map(([a,b])=>[a+x,b])})),c);
}
function wing(s:Sculpt,span:number,root:number,tip:number,y:number,z:number,sweep:number,dihedral:number,c:number){
 // Airfoil with thickness along each half-span; triangulated closed loft after rotating.
 for(const side of [-1,1]){
 const sections=[{x:0,c:root,z},{x:span*.55,c:root*.68,z:z-sweep*.45},{x:span,c:tip,z:z-sweep}];
 const vertices:number[]=[],idx:number[]=[];
 for(const a of sections){const x=side*a.x;const yy=y+a.x*dihedral;vertices.push(x,yy,a.z+a.c*.48,x,yy+a.c*.075,a.z+a.c*.15,x,yy,a.z-a.c*.52,x,yy-a.c*.04,a.z+a.c*.10);}
 for(let j=0;j<2;j++)for(let i=0;i<4;i++){const a=j*4+i,b=j*4+(i+1)%4;idx.push(a,b,b+4,a,b+4,a+4);}
 idx.push(0,2,1,0,3,2,8,9,10,8,10,11);
 // Ensure outward normals on both mirrored panels.
 if(side===1)for(let i=0;i<idx.length;i+=3)[idx[i+1],idx[i+2]]=[idx[i+2],idx[i+1]];
 // Thin wing is deliberately double sided only if topology's winding is flipped; use geometry normals.
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.setIndex(idx);g.computeVertexNormals();s.add(g,c);
 }
}
import * as T from 'three';
export function aircraft(s:Sculpt,id:Archetype){
 const config={
 fighter:[1.85,1.04,.25,1,.45,.17,.22],cas:[1.90,1.22,.30,1,.56,.27,.12],tactical_bomber:[2.15,1.42,.39,2,.61,.25,.27],strategic_bomber:[2.65,1.95,.47,4,.72,.28,.35],naval_bomber:[2.20,1.66,.35,2,.48,.19,.12],transport_plane:[2.42,1.55,.50,2,.65,.31,.16]
 } as const;
 const [l,span,w,engines,root,tip,sweep]=config[id as keyof typeof config];
 const y=.32,h=w*.82;
 fuselage(s,0,y,l,w,h,p.olive);
 wing(s,span,root,tip,y-.04,.08,sweep,id==='cas'?-.025:.05,p.olive);
 wing(s,span*.33,.36,.15,y+.03,-l*.38,.10,.045,p.olive);
 // Vertical tail shaped as a tapered fin.
 const tail=new T.Shape();tail.moveTo(-l*.47,y);tail.lineTo(-l*.32,y);tail.lineTo(-l*.46,y+.25);tail.lineTo(-l*.50,y+.25);tail.closePath();
 const g=new T.ExtrudeGeometry(tail,{depth:.045,bevelEnabled:false});g.rotateY(-Math.PI/2);g.translate(.022,0,0);s.add(g,p.olive);
 s.oval(w*.70,h*.65,l*.22,p.glass,0,y+h*.34,l*.18);
 if(engines===1){s.tube([0,y,l*.48],[0,y,l*.56],w*.26,w*.15,p.steel);s.box(.52,.038,.033,p.dark,0,y,l*.55,0,0,.33,'prop_0');if(s.detail)s.box(.52,.038,.033,p.dark,0,y,l*.55,0,0,Math.PI/2+.33,'prop_0');}
 else for(let i=0;i<engines;i++){
 const x=(i-(engines-1)/2)*(engines===4?span*.41:span*.76),z=.16-Math.abs(x)*.10;
 fuselage(s,x,y-.05,.65,.21,.23,p.steel,z);
 s.tube([x,y-.05,z+.30],[x,y-.05,z+.39],.085,.045,p.steel);
 s.box(.44,.035,.025,p.dark,x,y-.05,z+.39,0,0,.3,'prop_'+i);
 if(s.detail)s.box(.44,.035,.025,p.dark,x,y-.05,z+.39,0,0,Math.PI/2+.3,'prop_'+i);
 }
 if(s.detail){
  for(const x of [-span*.66,span*.66])s.box(.22,.012,.12,0x8c9680,x,y-.04+Math.abs(x)*.05,.03);
  if(id==='transport_plane')for(let i=0;i<5;i++)for(const x of [-w*.49,w*.49])s.box(.015,.07,.07,p.glass,x,y+.05,-.45+i*.17);
  if(id==='strategic_bomber'||id==='tactical_bomber')s.oval(.17,.13,.20,p.glass,0,y+h*.45,-.29);
  if(id==='cas')for(const x of [-.40,.40])s.oval(.12,.10,.36,p.steel,x,y-.11,.07);
 }
}
function hull(s:Sculpt,l:number,w:number,h:number,c:number){
 const sections=[[-.5,.32],[-.41,.84],[-.17,1],[.22,1],[.39,.70],[.5,.035]];
 s.loft(sections.map(([z,r])=>({z:z*l,points:[[-w*r*.34,-h*.23],[w*r*.34,-h*.23],[w*r*.5,h*.25],[w*r*.43,h],[-w*r*.43,h],[-w*r*.5,h*.25]]})),c);
 s.loft(sections.map(([z,r])=>({z:z*l,points:[[-w*r*.43,h],[w*r*.43,h],[w*r*.42,h+.025],[-w*r*.42,h+.025]]})),p.deck);
}
function turret(s:Sculpt,w:number,y:number,z:number,barrels:number,heading=1){
 s.armor(w,.14,w*.82,y,z,p.steel,.045);
 for(let i=0;i<barrels;i++){const x=(i-(barrels-1)/2)*w*.22;s.tube([x,y+.10,z+heading*w*.26],[x,y+.115,z+heading*w*.95],w*.055,w*.027,p.dark);}
}
export function ship(s:Sculpt,id:Archetype){
 const config={destroyer:[2.1,.38,.16,2,1],light_cruiser:[2.45,.49,.18,3,2],heavy_cruiser:[2.65,.58,.21,3,2],battleship:[3.05,.75,.25,4,2],carrier:[3.15,.84,.24,0,1],transport_ship:[2.55,.65,.24,0,1],submarine:[2.25,.36,.13,0,0]} as const;
 const [l,w,h,guns,stacks]=config[id as keyof typeof config];
 if(id==='submarine'){
  fuselage(s,0,.035,l,w,.25,p.dark);s.armor(.20,.24,.46,.12,-.03,p.steel,.04);
  wing(s,.28,.34,.15,.035,-l*.39,.04,0,p.dark);
  s.tube([.04,.34,.03],[.04,.48,.03],.019,.014,p.dark);
  if(s.detail){s.tube([-.05,.33,-.1],[-.05,.44,-.1],.017,.012,p.steel);s.box(.12,.03,.62,p.steel,0,.16,.39);}
  return;
 }
 hull(s,l,w,h,p.steel);
 if(id==='carrier'){
  s.armor(w*1.08,.055,l*.94,h+.025,0,p.deck,.08);
  s.box(.025,.008,l*.78,p.white,0,h+.086,0);
  for(const x of [-w*.36,w*.36])s.box(.014,.008,l*.82,p.white,x,h+.086,0);
  s.armor(w*.26,.24,l*.23,h+.07,-.12,p.steel,.05);
  s.box(w*.18,.12,.28,p.glass,w*.25,h+.22,-.03);
  if(s.detail)for(let i=0;i<3;i++){const z=-l*.27+i*.32;s.box(.045,.045,.24,p.olive,-w*.22,h+.11,z);s.box(.24,.025,.08,p.olive,-w*.22,h+.12,z);}
 } else if(id==='transport_ship'){
  for(const z of [-.48,.38]){s.armor(w*.66,.075,.49,h+.025,z,p.earth,.035);if(s.detail)s.tube([w*.29,h+.03,z],[w*.29,h+.40,z-.08],.018,.012,p.steel);}
  s.armor(w*.78,.31,.45,h+.025,-.18,p.white,.04);
  s.box(w*.62,.09,.024,p.glass,0,h+.26,.035);
 } else {
  const bh=id==='battleship'?.40:id==='heavy_cruiser'?.32:.25;
  s.armor(w*.76,bh*.65,l*.32,h+.025,-.04,p.steel,.05);
  s.armor(w*.51,bh*.75,l*.16,h+bh*.66,l*.12,p.steel,.05);
  s.box(w*.40,.07,.022,p.glass,0,h+bh*1.23,l*.17);
  if(s.detail){s.armor(w*.41,.08,l*.10,h+bh*1.40,l*.10,p.steel,.025);for(const x of [-w*.23,w*.23])s.box(.02,.07,.17,p.glass,x,h+bh*1.06,l*.12);s.tube([0,h+bh*1.48,l*.10],[0,h+bh*1.90,l*.10],.013,.009,p.dark);}
  for(let i=0;i<guns;i++){const z=guns===2?(i===0?l*.34:-l*.36):guns===3?(i===0?l*.34:i===1?l*.21:-l*.35):(i<2?l*(.36-i*.15):l*(-.19-(i-2)*.16));turret(s,w*(id==='battleship'?.65:.56),h+.025+(i===1&&guns>2?.10:0),z,id==='battleship'?3:2,z>0?1:-1);}
  if(s.detail)for(const x of [-w*.36,w*.36])for(const z of [-.45,.18])s.oval(.09,.08,.13,p.steel,x,h+.07,z);
 }
 for(let i=0;i<stacks;i++){const z=-l*.08-i*l*.14,x=id==='carrier'?w*.28:0,base=h+(id==='carrier'?.21:.14);s.tube([x,base,z],[x,base+.24,z-.025],w*.115,w*.095,p.steel);s.tube([x,base+.22,z-.025],[x,base+.25,z-.025],w*.10,w*.10,p.dark);}
 const mastX=id==='carrier'?w*.28:0;
 s.tube([mastX,h+.15,l*.10],[mastX,h+.65,l*.10],.018,.009,p.steel);
 if(s.detail){s.tube([mastX-w*.16,h+.51,l*.10],[mastX+w*.16,h+.51,l*.10],.009,.009,p.dark);for(const z of [-l*.42,l*.42])s.tube([0,h+.025,z],[0,h+.15,z],.014,.009,p.steel);}
}
