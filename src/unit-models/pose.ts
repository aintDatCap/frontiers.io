import { Matrix4, Vector3 } from 'three';
import type { ModelPart } from './assets';
export type Pose='idle'|'move'|'combat';
export function partPose(part:ModelPart,phase:number,pose:Pose,enabled:boolean){
 const result=part.matrix.clone();
 if(!enabled||pose==='idle')return result;
 const rot=new Matrix4();
 if(part.name.startsWith('prop_'))rot.makeRotationZ(phase*Math.PI*2);
 else if(part.name.startsWith('leg_'))rot.makeRotationX(Math.sin(phase*Math.PI*2)*(part.name.endsWith('-1')?-1:1)*.17);
 else return result;
 const center=part.center.clone().applyMatrix4(part.matrix);
 return new Matrix4().makeTranslation(center.x,center.y,center.z).multiply(rot).multiply(new Matrix4().makeTranslation(-center.x,-center.y,-center.z)).multiply(result);
}
export function bodyPose(kind:string,phase:number,pose:Pose,enabled:boolean){
 const result=new Matrix4();
 if(!enabled||pose==='idle')return result;
 const wave=Math.sin(phase*Math.PI*2);
 if(kind==='air')return result.makeRotationZ(wave*.055);
 if(kind==='naval')return result.makeRotationZ(wave*.018);
 if(kind==='land'&&pose==='move')return result.makeTranslation(0,Math.abs(wave)*.018,0);
 return result;
}
