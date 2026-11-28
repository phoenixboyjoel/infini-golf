import {CATALOG_VERSION,PHYSICS_VERSION,type HoleSnapshot,type PlacedPart,type PartId} from '@infini-golf/shared';

const part=(id:string,partId:PartId,x:number,y:number,rotation=0,config:PlacedPart['config']={}):PlacedPart=>({id,partId,x,y,rotation,config});
type Patch=[HoleSnapshot['surfaces'][number]['kind'],number,number,number,number];
function garden(id:string,title:string,description:string,width:number,height:number,tee:[number,number],cup:[number,number],par:number,objects:PlacedPart[],patches:Patch[]=[],packId='classic-gardens'):HoleSnapshot{
 const surfaces:HoleSnapshot['surfaces']=[];
 for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){let kind:HoleSnapshot['surfaces'][number]['kind']='fairway';for(const [k,l,t,w,h] of patches)if(x>=l&&x<l+w&&y>=t&&y<t+h)kind=k;surfaces.push({x,y,kind});}
 const edges:PlacedPart[]=[];let n=0;
 for(const y of [.92,height-.92]){const extent=width-1.84,count=Math.ceil(extent/8);for(let i=0;i<count;i++)edges.push(part(`edge-${n++}`,'rail',.92+extent/count*(i+.5),y,0,{length:extent/count}));}
 for(const x of [.92,width-.92]){const extent=height-1.84,count=Math.ceil(extent/8);for(let i=0;i<count;i++)edges.push(part(`edge-${n++}`,'rail',x,.92+extent/count*(i+.5),90,{length:extent/count}));}
 return {schemaVersion:1,id,version:1,physicsVersion:PHYSICS_VERSION,catalogVersion:CATALOG_VERSION,title,description,creatorId:'studio',creatorName:'infini.golf Studio',width,height,par,theme:'garden',packId,difficulty:'medium',tags:['official','classic','route-choice'],surfaces,objects:[part('tee','tee',...tee),part('cup','cup',...cup),...edges,...objects],rewardPartIds:[]};
}
function millFence(x:number,y:number,width:number,height:number,speed:'slow'|'medium'|'fast'='slow'){
 const low=y-width/2,high=y+width/2;
 return [part('classic-mill','windmill',x,y,0,{width,speed}),part('mill-upper-fence','rail',x,(1+low)/2,90,{length:low-1}),part('mill-lower-fence','rail',x,(high+height-1)/2,90,{length:height-1-high})];
}
function horizontalWall(id:string,y:number,left:number,right:number){const count=Math.ceil((right-left)/8);return Array.from({length:count},(_,i)=>part(`${id}-${i}`,'rail',left+(right-left)/count*(i+.5),y,0,{length:(right-left)/count}));}

/** Layout-only revisions. Cup behavior and every prior published snapshot stay fixed. */
export function revisedGreenRoom(previous:HoleSnapshot[]):HoleSnapshot[]{
 const layouts=[
  garden('hello-cup','Hello, Cup','Find the open right lane around the planter. Two thoughtful putts make a clean start; a bank is the bolder shortcut.',10,11,[2.3,8.3],[6.8,2.5],2,[part('welcome-planter','rail',4.1,5.5,0,{length:6.2})]),
  garden('bank-on-it','Bank on It','Set up beyond the long divider, then bank past the round bumper. The right edge offers a steadier three-putt route.',12,12,[2.5,9.3],[9,2.8],3,[part('bank-divider','rail',4.5,7,0,{length:7}),part('bank-bumper','bumper',9.2,5.6),part('banking-face','rail',10.8,5.2,90,{length:3})]),
  garden('sand-wishes','Sand Wishes','The sandy inside line saves a turn but absorbs speed. Stay on the outer dry lane for a longer, predictable approach.',12,12,[2.5,9],[9,2.5],3,[part('sand-divider','rail',4.25,6,0,{length:6.5})],[['sand',5,6,5,3]]),
  garden('rough-edges','Rough Edges','Place the ball through the first right opening, then turn left for the second. Rough shoulders punish a careless setup, not a careful finish.',12,12,[3,9],[9.3,2.3],3,[part('lower-pocket','rail',3.7,7,0,{length:5.4}),part('upper-pocket','rail',9,4,0,{length:4})],[['rough',1,3,3,5],['rough',7,7,3,3]]),
  garden('waterline','Waterline','Two pond bays divide the garden. Follow the broad outer bank in three stages, or place a brave shortcut through the middle.',14,12,[2.5,9],[11.5,8.5],4,[],[['water',4,5,3,5],['water',8,4,3,5]]),
  garden('cold-feet','Cold Feet','Round the planter onto the ice, then turn into the offset green. A firm first putt and a softer second beat a straight full-power hit.',12,12,[3,9],[4,2.5],3,[part('ice-bend','rail',4,6,0,{length:6})],[['ice',7,3,3,5]]),
 ];
 return layouts.map((hole,i)=>({...hole,version:previous[i].version+1,packId:'green-room',rewardPartIds:[...previous[i].rewardPartIds],difficulty:i<3?'gentle':'medium',tags:['official','revised','route-choice',...(i>=2?['surface']:['bank'])]}));
}

const welcomeFence=millFence(6,6.2,2.4,12);
// A roughly two-meter end gap gives this first timing lesson an untimed route.
const welcomeLowerFence=welcomeFence.find(p=>p.id==='mill-lower-fence')!;
welcomeLowerFence.y=8.2;welcomeLowerFence.config.length=1.6;
const windmill=garden('windmill-welcome','Windmill Welcome','Take the open path around the fence for a relaxed three-putt route, or line up with the wider windmill entrance and time a shortcut.',12,12,[2.5,8.5],[9.3,6.2],3,welcomeFence);
windmill.version=2;windmill.difficulty='gentle';windmill.rewardPartIds=['windmill'];windmill.tags.push('windmill','timing','alternate-route');
const waterfall=garden('waterfall-walk','Waterfall Walk','The shallow waterfall flows right. Cross toward the open upper-right pocket, then turn left to the cup. A longer dry lane stays beside the stream.',12,12,[2.5,8.5],[3,2.5],3,[part('first-waterfall','waterfall',6.5,6.2,0,{length:4,width:2.2,rise:2,speed:'slow'}),part('waterfall-catcher','rail',10.8,7,90,{length:3}),part('stream-left-bank','rail',1.9,6,0,{length:1.8}),part('stream-right-bank','rail',9.8,6,0,{length:2.4}),part('waterfall-cup-planter','rail',3,4.2,0,{length:3})]);
waterfall.rewardPartIds=['waterfall'];waterfall.tags.push('waterfall','current','alternate-route');
const crooked=garden('crooked-mill','Crooked Mill','A tighter mill passage leads to a second corner. Bank into the upper pocket, then turn down the sandy approach to the cup.',14,12,[2.5,9],[11.8,9.3],4,[...millFence(7,5.4,1.9,12,'slow'),part('crooked-bumper','bumper',10,4.5),part('crooked-turn','rail',9,7,0,{length:4})],[['sand',9,7,4,4]]);
crooked.tags.push('windmill','timing','bank');crooked.version=2;
const crossing=garden('cascade-crossing','Cascade Crossing','Ride the current into the right pocket, then turn back left through the next opening. The pool catches an overhit; the dry bank adds a safer setup putt.',14,14,[2.5,11],[3,2.5],4,[part('crossing-waterfall','waterfall',7.5,9.7,0,{length:5,width:1.6,rise:2.6,speed:'fast'}),part('crossing-lower-planter','rail',4.75,8,0,{length:7.5}),part('crossing-upper-planter','rail',9,5,0,{length:8})],[['water',11,11,2,2]]);
crossing.tags.push('waterfall','water','alternate-route');crossing.version=2;
const steps=garden('millpond-steps','Millpond Steps','Line up the ramp, carry onto the raised green, then time the mill. The pond makes the low shortcut a costly choice.',16,12,[2.5,8.5],[13,3],4,[part('millpond-ramp','ramp',8.5,5.5,0,{length:3,width:2.2,rise:1.2}),...millFence(11,5.5,1.7,12)],[['water',7,7,3,3]]);
steps.surfaces=steps.surfaces.map(s=>s.x>=10?{...s,elevation:1.2}:s);steps.objects.filter(p=>p.x>=10).forEach(p=>p.elevation=1.2);steps.tags.push('windmill','ramp','elevation');steps.difficulty='tricky';
const finale=garden('waterfall-finale','Waterfall Finale','Work right, left, then right through the garden. One waterfall helps and the next pushes back. Place the final approach before timing the mill.',22,18,[2.5,14.5],[18.5,2.5],5,[part('upstream-falls','waterfall',10,13.6,0,{length:4,width:2,rise:2.5,speed:'medium'}),part('downstream-falls','waterfall',7.5,7.6,90,{length:3,width:2,rise:3,speed:'medium'}),...horizontalWall('finale-lower-divider',12,1,13),...horizontalWall('finale-middle-divider',8,10,21),...horizontalWall('finale-mill-left',4.8,1,16.9),...horizontalWall('finale-mill-right',4.8,19.1,21),part('classic-mill','windmill',18,4.8,90,{width:2.2,speed:'medium'})],[['water',6,11,3,1],['rough',16,5,4,3],['sand',17,12,3,3]]);
finale.tags.push('waterfall','windmill','water','timing');finale.difficulty='tricky';finale.version=2;

export const CLASSIC_HOLES:HoleSnapshot[]=[windmill,waterfall,crooked,crossing,steps,finale];
