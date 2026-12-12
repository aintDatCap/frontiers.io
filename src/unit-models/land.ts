import { Sculpt, paint as p } from './shapes';
import type { Archetype, TankPreset } from './registry';
type V = [number,number,number];
function figure(s:Sculpt,id:Archetype,x:number,z:number,n:number){
 const at=(a:number,b:number,c:number):V=>[x+a,b,z+c];
 const uniform=id==='marine'?0x58695a:id==='mountain'?p.cloth:id==='militia'?p.earth:p.olive;
 const pack=id==='mountain'?.32:id==='paratrooper'?.29:.20;
 const leg=(side:number,offset:number)=>{
  const a=side*.09, part='leg_'+n+'_'+side;
  s.tube(at(a,.46,0),at(a,.23,offset),.077,.065,uniform,part);
  s.tube(at(a,.23,offset),at(a,.075,offset-.015),.064,.05,uniform,part);
  s.oval(.14,.11,.25,p.rubber,x+a,.062,z+offset+.04,0,0,0,part);
 };
 leg(-1,-.07);leg(1,.08);
 s.tube(at(0,.47,0),at(0,.78,0),.132,.167,uniform);
 s.oval(.34,.16,.22,uniform,x,.77,z);
 s.tube(at(0,.82,0),at(0,.89,0),.067,.065,p.skin);
 s.oval(.17,.21,.18,p.skin,x,.93,z+.02);
 if(s.detail)s.oval(.055,.058,.065,p.skin,x,.922,z+.111);
 s.oval(.225,id==='paratrooper'?.17:.15,.235,id==='militia'?p.cloth:p.steel,x,1.015,z);
 if(s.detail) s.oval(.25,.035,.25,p.steel,x,.96,z);
 s.oval(.26,.32,pack,p.earth,x,.69,z-.15);
 s.tube(at(-.15,.77,0),at(-.21,.57,.10),.063,.052,uniform);
 s.tube(at(-.21,.57,.10),at(-.07,.56,.19),.052,.043,uniform);
 s.tube(at(.15,.77,0),at(.19,.63,.1),.065,.05,uniform);
 s.tube(at(.19,.63,.1),at(.04,.66,.2),.052,.043,uniform);
 s.oval(.085,.075,.09,p.skin,x-.07,.56,z+.19);
 s.oval(.08,.075,.09,p.skin,x+.04,.66,z+.2);
 // Decorative silhouette only, carried across the chest.
 s.box(.055,.06,.33,p.earth,x-.052,.62,z+.21,0,Math.PI/2,-.44);
 s.tube(at(-.11,.58,.21),at(.24,.76,.24),.025,.016,p.earth);
 s.tube(at(.19,.74,.24),at(.32,.81,.26),.018,.012,p.dark);
 if(id==='engineer')s.box(.11,.38,.07,p.steel,x+.19,.68,z-.17,0,0,.2);
 if(id==='garrison')s.box(.16,.10,.10,p.earth,x-.14,.51,z-.06);
 if(id==='marine')s.oval(.18,.12,.17,p.earth,x,.49,z-.12);
 if(id==='paratrooper')s.box(.17,.24,.055,p.sand,x,.69,z+.12);
 if(s.detail){
  s.box(.27,.035,.225,p.earth,x,.52,z);
  for(const a of [-.10,.10])s.box(.075,.085,.055,p.earth,x+a,.59,z+.12);
  s.oval(.11,.16,.09,p.cloth,x+.16,.5,z-.11);
 }
}
function tank(s:Sculpt,id:Archetype,preset:TankPreset){
 const w=id==='light_armor'?.75:id==='heavy_armor'?1.18:preset==='soviet'?.93:preset==='american'?1.03:1;
 const l=id==='light_armor'?1.45:id==='heavy_armor'?1.93:preset==='german'?1.85:preset==='soviet'?1.65:1.75;
 const h=id==='heavy_armor'?.55:.40;
 for(const side of [-1,1]){
  const x=side*w*.43;
  // Tracks are built as elongated lofts at the sides.
  const rings=[-l/2,-l*.38,l*.38,l/2].map((z,i)=>({z,points:[[-.12,.10],[.12,.10],[.12,.30],[-.12,.30]].map(([a,b])=>[a+x,b+(i===0||i===3?.04:0)] as [number,number])}));
  s.loft(rings,p.rubber);
  const count=s.detail?6:3;
  for(let i=0;i<count;i++){const z=-l*.35+i*l*.70/(count-1);s.tube([x+side*.09,.18,z],[x+side*.125,.18,z],.114,.114,p.steel);
   if(s.detail)s.tube([x+side*.125,.18,z],[x+side*.135,.18,z],.047,.047,p.olive);
  }
  if(s.detail)for(let i=0;i<9;i++)s.box(.24,.018,.022,p.steel,x,.34,-l*.4+i*l*.1);
 }
 s.armor(w*.85,h,l*.94,.27,0,p.olive);
 const turretY=.27+h;
 if(id==='tank_destroyer'){
  s.armor(w*.78,.29,l*.51,turretY,-.12,p.olive);
  s.tube([0,turretY+.16,.22],[0,turretY+.16,l*.83],.062,.026,p.steel);
 }else{
  const tw=w*(preset==='soviet'?.68:preset==='american'?.78:.72),tl=l*(preset==='german'?.48:.40),th=id==='heavy_armor'?.36:preset==='american'?.34:.27;
  if(preset==='soviet'||preset==='american')s.oval(tw,th*1.35,tl,p.olive,0,turretY+th*.42,-.07);
  else s.armor(tw,th,tl,turretY,-.06,p.olive,.11);
  s.tube([0,turretY+th*.52,tl*.35],[0,turretY+th*.52,l*.83],.052,.027,p.steel);
  if(s.detail){s.tube([.13,turretY+th,.0],[.13,turretY+th+.06,0],.10,.09,p.steel);s.box(.20,.04,.16,p.olive,-.13,turretY+th,.03);}
 }
 if(s.detail){s.box(.48,.04,.20,p.dark,0,turretY+.015,-l*.34);for(const x of [-.28,.28])s.oval(.10,.09,.09,p.sand,x,.48,l*.45);}
}
function truck(s:Sculpt,id:Archetype){
 const half=id==='mechanized',hq=id==='hq';
 s.armor(.73,.18,1.64,.2,0,p.dark);
 for(const side of [-1,1]){
  for(const z of [.54,-.48]){if(half&&z<0)continue;s.tube([side*.34,.20,z],[side*.48,.20,z],.19,.19,p.rubber);if(s.detail)s.tube([side*.48,.2,z],[side*.50,.2,z],.095,.095,p.steel);}
  if(half){s.box(.21,.30,.83,p.rubber,side*.38,.19,-.37);for(let i=0;i<(s.detail?5:3);i++){const z=-.68+i*.62/(s.detail?4:2);s.tube([side*.42,.18,z],[side*.51,.18,z],.11,.11,p.steel);}}
 }
 s.armor(.69,.33,.53,.35,.54,p.olive);s.armor(.72,.49,.42,.35,.08,p.olive);
 s.box(.55,.17,.025,p.glass,0,.70,.285);s.box(.025,.16,.28,p.glass,.365,.69,.08);s.box(.025,.16,.28,p.glass,-.365,.69,.08);
 if(half){s.armor(.73,.39,.86,.35,-.50,p.olive);s.box(.49,.04,.56,p.dark,0,.75,-.5);}
 else {s.armor(.79,.18,.94,.33,-.51,p.olive);s.oval(.79,hq?.53:.43,.97,hq?p.cloth:p.sand,0,.64,-.51);}
 if(hq){s.tube([.28,.75,-.8],[.28,1.28,-.85],.013,.008,p.dark);s.box(.25,.10,.025,p.white,0,.68,-.96);}
 if(s.detail){for(const x of [-.24,.24])s.oval(.10,.10,.08,p.sand,x,.52,.83);s.box(.48,.16,.025,p.dark,0,.49,.83);s.box(.84,.055,.10,p.steel,0,.31,.89);}
}
function gun(s:Sculpt,id:Archetype){
 const aa=id==='anti_air',at=id==='anti_tank',rocket=id==='rocket_artillery',y=aa?.55:at?.29:.42;
 for(const side of [-1,1]){
  s.tube([side*.28,.23,0],[side*.43,.23,0],.23,.23,p.rubber);
  s.tube([side*.43,.23,0],[side*.46,.23,0],.16,.16,p.steel);
  s.tube([side*.13,.23,-.06],[side*.34,.10,-.83],.055,.035,p.olive);
 }
 s.armor(.55,.20,.5,.20,0,p.olive);
 if(rocket){s.box(.58,.13,.78,p.olive,0,.56,.08,-.28);for(let i=0;i<(s.detail?6:4);i++){const x=-.23+i*.46/(s.detail?5:3);s.tube([x,.50,-.27],[x,.75,.50],.036,.036,p.steel);}}
 else {s.tube([0,y,0],[0,y+(aa?.70:.07),aa?.57:at?.94:.80],at?.052:.07,.035,p.steel);s.box(aa?.38:.51,aa?.22:.35,.055,p.olive,0,y+.04,.10,-.15);if(aa)s.tube([.12,y,0],[.12,y+.7,.57],.045,.025,p.steel);}
 if(s.detail)s.box(.25,.14,.22,p.earth,0,.14,-.38);
}
function horse(s:Sculpt){
 s.oval(.42,.52,1.03,p.earth,0,.65,0);s.oval(.25,.49,.36,p.earth,0,.94,.42,-.4);s.oval(.23,.24,.40,p.earth,0,1.13,.58,-.2);
 for(const x of [-.15,.15])for(const z of [-.34,.34]){
  s.tube([x,.54,z],[x,.25,z-.055],.075,.045,p.earth);
  s.tube([x,.25,z-.055],[x,.06,z+.02],.042,.035,p.dark);
  s.oval(.095,.10,.14,p.rubber,x,.055,z+.04);
 }
 s.tube([0,.78,-.46],[0,.28,-.67],.075,.025,p.dark);
 for(const x of [-.07,.07])s.tube([x,1.19,.56],[x,1.33,.55],.04,.012,p.earth);
 s.oval(.34,.39,.23,p.olive,0,1.06,-.06);s.oval(.19,.23,.19,p.skin,0,1.35,-.04);s.oval(.25,.16,.25,p.steel,0,1.42,-.04);
 for(const x of [-.17,.17]){s.tube([0,.92,-.06],[x,.78,.02],.08,.065,p.olive);s.tube([x,.78,.02],[x,.58,-.05],.065,.05,p.dark);s.tube([x,1.16,-.05],[x*.65,1.0,.37],.055,.035,p.olive);}
 if(s.detail)s.box(.43,.08,.42,p.sand,0,.87,-.08);
}
export function land(s:Sculpt,id:Archetype,preset:TankPreset){
 if(['light_armor','medium_armor','heavy_armor','tank_destroyer'].includes(id))tank(s,id,preset);
 else if(['motorized','mechanized','hq'].includes(id))truck(s,id);
 else if(['artillery','anti_tank','anti_air','rocket_artillery'].includes(id))gun(s,id);
 else if(id==='cavalry')horse(s);
 else {const count=id==='infantry'?2:id==='militia'?1:1;for(let i=0;i<count;i++)figure(s,id,(i-(count-1)/2)*.49,i*.12,i);}
}
