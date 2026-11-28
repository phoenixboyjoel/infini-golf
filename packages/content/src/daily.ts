import {CATALOG_VERSION,PHYSICS_VERSION,type HoleSnapshot,type PlacedPart,type Vec2} from '@infini-golf/shared';

/** Version 1 is a dated content format. Preserve it when introducing future generators. */
export const DAILY_GENERATOR_VERSION=1;
export type DailyCourse={id:string;date:string;title:string;description:string;theme:HoleSnapshot['theme'];weekday:string;difficultyLevel:number;holes:HoleSnapshot[]};
type Story={title:string;theme:HoleSnapshot['theme'];stops:[string,string,string,string];flavor:string};
const STORIES:Story[]=[
 {title:'Bluebell Tea Party',theme:'garden',stops:['First Sip','Sugar Cube Bend','A Spoonful of Sunshine','One Last Biscuit'],flavor:'Follow a little garden path to tea.'},
 {title:'Otter’s Pebble Picnic',theme:'boardwalk',stops:['A Smooth Pebble','The Picnic Blanket','Crumbs by the Cove','Home for a Nap'],flavor:'Four cheerful stops on a seaside picnic.'},
 {title:'Snail Mail Garden',theme:'moss',stops:['Good Morning, Snail','The Clover Letter','Postcard Bend','A Tiny Delivery'],flavor:'Help a small garden postie finish the rounds.'},
 {title:'Peach Cloud Parade',theme:'cloudberry',stops:['A Fluffy Beginning','Peach Ribbon','Little Cloud Crossing','The Soft Landing'],flavor:'A pastel parade with four little putting stops.'},
 {title:'Puddle Duck Promenade',theme:'garden',stops:['Duckling Steps','The Daisy Detour','Breadcrumb Corner','Back to the Nest'],flavor:'Take the ducklings for a stroll through the garden.'},
 {title:'Bunny’s Breakfast Club',theme:'moss',stops:['Toast and Clover','The Marmalade Turn','Carrot Cake Corner','A Sunny Windowsill'],flavor:'A breakfast ramble for a very small bunny.'},
 {title:'Little Lantern Walk',theme:'boardwalk',stops:['The First Glow','Paper Lantern Lane','Moonbeam Bend','Goodnight, Little Light'],flavor:'Follow four friendly lanterns home.'},
 {title:'Strawberry Button Club',theme:'cloudberry',stops:['The Pink Button','A Thread of Green','Ribbon Roundabout','Tied with a Bow'],flavor:'A sweet little trail through the button garden.'},
];
const WEEKDAYS=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
// Turns increase before lanes narrow. Each corner remains a safe stopping green.
const LEGS=[[1,2,2,3],[2,2,3,3],[2,3,3,3],[3,3,3,4],[3,4,4,4],[4,4,4,5],[4,5,5,5]];
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));
function seedOf(text:string):number{let value=2166136261;for(let i=0;i<text.length;i++){value^=text.charCodeAt(i);value=Math.imul(value,16777619);}return value>>>0;}
function random(seed:number){let state=seed||1;return (bound:number)=>{state^=state<<13;state^=state>>>17;state^=state<<5;return (state>>>0)%bound;};}

/** No local timezone, Date.now(), locale formatting, or permissive date rollover. */
export function dailyDateInfo(date:string):{weekday:string;difficultyLevel:number;epochDay:number}{
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new RangeError('Daily date must be YYYY-MM-DD.');
 const time=Date.parse(`${date}T00:00:00.000Z`);if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date)throw new RangeError('Daily date must be a real UTC calendar date.');
 const difficultyLevel=(new Date(time).getUTCDay()+6)%7+1;return {weekday:WEEKDAYS[difficultyLevel-1],difficultyLevel,epochDay:time/86400000};
}
const part=(id:string,partId:PlacedPart['partId'],x:number,y:number,rotation=0,config:PlacedPart['config']={}):PlacedPart=>({id,partId,x,y,rotation,config});
const key=(x:number,y:number)=>`${x},${y}`;
type Recipe={hole:HoleSnapshot;route:Vec2[]};

/** A shaped ribbon has real outer rails; absent cells are never an unmarked cut-through. */
function makeHole(date:string,slot:number,level:number,story:Story):Recipe{
 const roll=random(seedOf(`daily-v${DAILY_GENERATOR_VERSION}/${date}/${slot}`)),laneWidth=level<=3?3:2,legs=LEGS[level-1][slot],origin=laneWidth%2?.5:0;
 const route:Vec2[]=[{x:origin,y:origin}];let horizontal=roll(2)===0,sign=1;
 for(let i=0;i<legs;i++){
  const last=route.at(-1)!,length=laneWidth+2+roll(3)+(level>=5&&slot===3?1:0);
  // The vertical coordinate always advances; horizontal reversals create readable U bends.
  route.push(horizontal?{x:last.x+sign*length,y:last.y}:{x:last.x,y:last.y+length});
  horizontal=!horizontal;if(horizontal)sign=roll(2)===0?-1:1;
 }
 const cells=new Map<string,HoleSnapshot['surfaces'][number]>(),half=laneWidth/2;
 for(let i=1;i<route.length;i++){
  const a=route[i-1],b=route[i],left=Math.min(a.x,b.x)-half,right=Math.max(a.x,b.x)+half,top=Math.min(a.y,b.y)-half,bottom=Math.max(a.y,b.y)+half;
  for(let y=Math.floor(top);y<Math.ceil(bottom);y++)for(let x=Math.floor(left);x<Math.ceil(right);x++)if(x+.5>=left&&x+.5<=right&&y+.5>=top&&y+.5<=bottom)cells.set(key(x,y),{x,y,kind:'fairway'});
 }
 // Small square resting greens make the tighter late-week lanes recoverable.
 if(laneWidth===2)for(const p of route)for(let y=Math.floor(p.y)-1;y<=Math.floor(p.y)+1;y++)for(let x=Math.floor(p.x)-1;x<=Math.floor(p.x)+1;x++)cells.set(key(x,y),{x,y,kind:'fairway'});
 const objects:PlacedPart[]=[];
 const strips=level===1?0:level===2?(slot===3?1:0):Math.min(legs-1,1+Math.floor((level-3)/2));
 for(let n=0;n<strips;n++){
  const segment=(n+slot+roll(legs))%legs,a=route[segment],b=route[segment+1],isHorizontal=a.y===b.y;
  const center=isHorizontal?(a.x+b.x)/2:(a.y+b.y)/2,stripe=Math.floor(center)+(roll(2)?0:-1),kind:HoleSnapshot['surfaces'][number]['kind']=level>=3&&(n+slot)%2===0?'sand':'rough';
  for(const c of cells.values())if((isHorizontal?c.x:c.y)===stripe&&Math.abs((isHorizontal?c.y+.5:c.x+.5)-(isHorizontal?a.y:a.x))<=half)c.kind=kind;
 }
 // Real paired rail stubs narrow selected straight passages, without a hidden timed gate.
 if(level>=6){const count=level===7?2:1;for(let n=0;n<count;n++){
  const segment=(slot+n)%legs,a=route[segment],b=route[segment+1],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),nx=-dy/len,ny=dx/len;
  const gap=level===7?1.05:1.3,stub=(laneWidth-gap)/2,offset=gap/2+stub/2,rotation=dx===0?0:90;
  for(const side of [-1,1])objects.push(part(`ribbon-${n}-${side}`,'rail',(a.x+b.x)/2+nx*offset*side,(a.y+b.y)/2+ny*offset*side,rotation,{length:stub}));
 }}
 // Merge adjacent exposed cell edges into substantial rails, at most eight units each.
 const edges=new Map<string,number[]>();
 for(const c of cells.values())for(const [dx,dy,axis,line,start] of [[0,-1,'h',c.y,c.x],[0,1,'h',c.y+1,c.x],[-1,0,'v',c.x,c.y],[1,0,'v',c.x+1,c.y]] as const){if(cells.has(key(c.x+dx,c.y+dy)))continue;const id=`${axis}:${line}`,list=edges.get(id)??[];list.push(start);edges.set(id,list);}
 let railId=0;for(const [id,values] of edges){const [axis,lineText]=id.split(':'),line=Number(lineText),sorted=values.sort((a,b)=>a-b);for(let i=0;i<sorted.length;){const start=sorted[i];let end=start+1;i++;while(i<sorted.length&&sorted[i]===end){end++;i++;}for(let from=start;from<end;from+=8){const length=Math.min(8,end-from),mid=from+length/2;objects.push(part(`edge-${railId++}`,'rail',axis==='h'?mid:line,axis==='h'?line:mid,axis==='h'?0:90,{length}));}}}
 const floorCells=[...cells.values()],minX=Math.min(...floorCells.map(c=>c.x)),minY=Math.min(...floorCells.map(c=>c.y)),maxX=Math.max(...floorCells.map(c=>c.x)),maxY=Math.max(...floorCells.map(c=>c.y)),width=Math.max(6,maxX-minX+3),height=Math.max(6,maxY-minY+3);
 const shift={x:1-minX,y:1-minY},turns=roll(4),mirror=roll(2)===1;
 const transform=(p:Vec2):Vec2=>{let x=p.x+shift.x,y=p.y+shift.y;if(mirror)x=width-x;for(let n=0;n<turns;n++){const next=(n%2===0?height:width)-y;y=x;x=next;}return {x,y};};
 const transformedRoute=route.map(transform),surfaces=[...cells.values()].map(c=>{const p=transform({x:c.x+.5,y:c.y+.5});return {...c,x:Math.floor(p.x),y:Math.floor(p.y)};}).sort((a,b)=>a.y-b.y||a.x-b.x);
 const transformedObjects=objects.map(p=>({...p,...transform(p),rotation:((mirror?180-p.rotation:p.rotation)+turns*90+360)%360}));
 const stage=['A gentle opening','A little more practice','A few textured paths','A narrower ribbon','Some thoughtful turns','A tidy weekend challenge','The week’s trickiest stroll'][level-1];
 const hole:HoleSnapshot={schemaVersion:1,id:`daily-${date}-${slot+1}`,version:1,physicsVersion:PHYSICS_VERSION,catalogVersion:CATALOG_VERSION,title:story.stops[slot],description:`${stage}. Follow the ${laneWidth===3?'wide':'winding'} green ribbon; the broad corners are safe places to stop.${strips?' Sandy or clover strips ask for a little extra power.':''}${level>=6?' Thread the small ribbon gates.':''}`,creatorId:'studio',creatorName:'infini.golf Studio',width:turns%2?height:width,height:turns%2?width:height,par:clamp(legs+1,2,12),theme:story.theme,packId:'daily-exclusive',difficulty:level<=2?'gentle':level<=5?'medium':'tricky',tags:['daily-exclusive',`daily-v${DAILY_GENERATOR_VERSION}`,`weekday-${level}`,'ribbon-route',...(strips?['surface']:[]),...(level>=6?['precision']:[])],surfaces,objects:[part('tee','tee',transformedRoute[0].x,transformedRoute[0].y),part('cup','cup',transformedRoute.at(-1)!.x,transformedRoute.at(-1)!.y),...transformedObjects],rewardPartIds:[]};
 return {hole,route:transformedRoute};
}

/** Internal route data is used only by offline proofs, never as a gameplay shortcut. */
export function generateDailyRecipe(date:string):{course:DailyCourse;routes:Record<string,Vec2[]>}{
 const info=dailyDateInfo(date),story=STORIES[seedOf(`daily-story/${date}`)%STORIES.length],recipes=Array.from({length:4},(_,slot)=>makeHole(date,slot,info.difficultyLevel,story));
 return {course:{id:`daily-${date}`,date,title:story.title,description:`${story.flavor} ${info.weekday} brings difficulty ${info.difficultyLevel} of 7; a fresh four-hole course arrives at midnight UTC.`,theme:story.theme,weekday:info.weekday,difficultyLevel:info.difficultyLevel,holes:recipes.map(r=>r.hole)},routes:Object.fromEntries(recipes.map(r=>[r.hole.id,r.route]))};
}
export function generateDailyCourse(date:string):DailyCourse{return generateDailyRecipe(date).course;}
