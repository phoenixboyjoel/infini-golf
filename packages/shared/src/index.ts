import {z} from 'zod';
import {sceneryPlacementSchema,sceneryPlacementIssue} from './scenery.ts';
export * from './scenery.ts';
export const SCHEMA_VERSION=1 as const;
export const LEGACY_PHYSICS_VERSION='rapier-deterministic-0.20.0-cg1';
export const PHYSICS_VERSION='rapier-deterministic-0.20.0-ig2';
export const LEGACY_CATALOG_VERSION='cg1';
export const CATALOG_VERSION='ig2';
export const SUPPORTED_PHYSICS_VERSIONS=[LEGACY_PHYSICS_VERSION,PHYSICS_VERSION] as const;
export const PART_IDS=['tee','cup','fairway','rail','corner','diagonal','sand','ice','rough','water','bumper','wedge','boost','conveyor','fan','spinner','swing','portal','switch','gate','ramp','windmill','waterfall','loop','cat'] as const;
export type PartId=typeof PART_IDS[number];
export type SurfaceKind='fairway'|'sand'|'ice'|'rough'|'water';
export type Vec2={x:number;y:number};
/** Quantize UI intent without rounding a capped vector outside the legal shot circle. */
export function quantizeShot(x:number,y:number):Vec2 {if(!Number.isFinite(x)||!Number.isFinite(y))return {x:0,y:0};const magnitude=Math.hypot(x,y),scale=magnitude>1000?1000/magnitude:1;let qx=Math.round(x*scale),qy=Math.round(y*scale);while(qx*qx+qy*qy>1000000){if(Math.abs(qx)>=Math.abs(qy))qx-=Math.sign(qx);else qy-=Math.sign(qy);}return {x:qx||0,y:qy||0};}
export const placedPartSchema=z.object({id:z.string().min(1).max(80),partId:z.enum(PART_IDS),x:z.number().finite().min(0).max(64),y:z.number().finite().min(0).max(64),elevation:z.number().finite().min(0).max(8).optional(),rotation:z.number().int().min(0).max(359).default(0),styleId:z.string().max(80).optional(),editionId:z.string().max(100).optional(),config:z.object({width:z.number().finite().min(.5).max(4).optional(),rise:z.number().finite().min(.5).max(4).optional(),linkId:z.string().max(80).optional(),speed:z.enum(['slow','medium','fast']).optional(),length:z.number().min(.25).max(8).optional(),direction:z.number().int().min(0).max(359).optional(),variant:z.enum(['inside','outside']).optional()}).strict().default({})}).strict();
export type PlacedPart=z.infer<typeof placedPartSchema>;
export const holeSchema=z.object({schemaVersion:z.literal(1),id:z.string().min(1).max(100),version:z.number().int().positive(),hash:z.string().max(128).optional(),physicsVersion:z.enum(SUPPORTED_PHYSICS_VERSIONS),catalogVersion:z.enum([LEGACY_CATALOG_VERSION,CATALOG_VERSION]),title:z.string().trim().min(1).max(60),description:z.string().max(280).default(''),creatorId:z.string().max(100),creatorName:z.string().max(40),width:z.number().int().min(6).max(64),height:z.number().int().min(6).max(64),par:z.number().int().min(1).max(12),theme:z.enum(['garden','boardwalk','clockwork','cloudberry','moss']),packId:z.string().max(80).optional(),difficulty:z.enum(['gentle','medium','tricky']).default('gentle'),tags:z.array(z.string().max(30)).max(12).default([]),surfaces:z.array(z.object({x:z.number().int().min(0).max(63),y:z.number().int().min(0).max(63),elevation:z.number().finite().min(0).max(8).optional(),kind:z.enum(['fairway','sand','ice','rough','water'])}).strict()).min(1).max(4096),objects:z.array(placedPartSchema).min(2).max(400),scenery:z.array(sceneryPlacementSchema).max(48).optional(),rewardPartIds:z.array(z.enum(PART_IDS)).max(6).default([]),source:z.object({holeId:z.string(),version:z.number().int(),creatorName:z.string()}).optional(),campaignId:z.string().optional()}).strict();
export type HoleSnapshot=z.infer<typeof holeSchema>;
export const commandSchema=z.object({type:z.enum(['shot','reset','mulligan']),tick:z.number().int().min(0).max(120*1800),x:z.number().int().min(-1000).max(1000).default(0),y:z.number().int().min(-1000).max(1000).default(0)}).strict();
export type AttemptCommand=z.infer<typeof commandSchema>;
export const replaySchema=z.object({physicsVersion:z.enum(SUPPORTED_PHYSICS_VERSIONS),catalogVersion:z.enum([LEGACY_CATALOG_VERSION,CATALOG_VERSION]),seed:z.number().int().default(1),commands:z.array(commandSchema).max(60),endTick:z.number().int().min(0).max(120*1800)}).strict();
export type Replay=z.infer<typeof replaySchema>;
export type SimStatus='ready'|'rolling'|'holed'|'dnf';
export type SimEvent={tick:number;type:'shot'|'rail'|'bumper'|'sand'|'water'|'penalty'|'cup'|'portal'|'switch'|'reset'|'fall'|'cat'|'loop'|'ramp'|'land'|'windmill'|'waterfall';objectId?:string};
export type SimState={tick:number;position:Vec2;velocity:Vec2;elevation?:number;verticalVelocity?:number;grounded?:boolean;strokes:number;penalties:number;status:SimStatus;events:SimEvent[];switches:string[];consumedPerks?:PerkId[];movingObjects?:Record<string,{x:number;y:number;rotation:number;elevation?:number;open?:boolean;behavior?:'sleeping'|'chasing'|'swatting'|'returning'}>};
export type PerkId='reserve'|'shield'|'bank'|'power'|'ice-brake'|'sand-saver'|'phase'|'mulligan';
export type SimOptions={perks?:PerkId[];seed?:number};
export type Simulation={step:(ticks?:number)=>SimState;shoot:(x:number,y:number)=>boolean;reset:()=>void;state:()=>SimState;replay:()=>Replay;dispose:()=>void;mulligan?:()=>boolean};
export type PartDefinition={id:PartId;name:string;category:'Ground'|'Rails'|'Obstacles'|'Logic';description:string;icon:string;starter:boolean;level:number;sourceHoleId:string;unlock:string;color:string};
export type Cosmetic={id:string;name:string;kind:'ball'|'trail'|'caddie'|'banner'|'effect';color:string;price:number};
export type Pack={id:string;name:string;description:string;theme:HoleSnapshot['theme'];sampleBrand:boolean;holeIds:string[]};
export type Entitlement={partId:PartId;source:string;acquiredAt:string};
export type Edition={id:string;seriesId:string;serial:number;cap:number;partId:PartId;styleId:string;ownerName:string;acquiredAt:string;campaignId:string;holeId:string;version:number};
export type Profile={id:string;name:string;isGuest:boolean;role:'player'|'reviewer'|'staff';xp:number;coins:number;level:number;entitlements:Entitlement[];cosmetics:string[];equipped:Partial<Record<Cosmetic['kind'],string>>;editions:Edition[];firstClears:string[]};
export type Draft={id:string;revision:number;hole:HoleSnapshot;proofHash?:string;publishedId?:string};
export type AttemptResult={id:string;holeId:string;version:number;strokes:number;penalties:number;completed:boolean;elapsedMs:number;timingClass:'connected'|'offline';reward:{xp:number;coins:number;partIds:PartId[]};profile:Profile;dailyRun?:DailyCourseRun};
export type DailyCourseManifest={id:string;date:string;title:string;description:string;theme:HoleSnapshot['theme'];weekday:string;difficultyLevel:number;holes:HoleSnapshot[]};
export type DailyCourseRun={id:string;date:string;courseId:string;status:'playing'|'completed'|'dnf'|'abandoned'|'expired';stage:number;startedAt:number;elapsedMs:number;strokes:number;scores:{stage:number;strokes:number;elapsedMs:number;completed:boolean}[];nextHole?:{holeId:string;version:number};resetAt:string};
export type DailyCourseScore={rank:number;userId:string;name:string;strokes:number;elapsedMs:number;completedAt:string;runId:string};
export type DailyCourseView=DailyCourseManifest&{available:boolean;serverNow:string;resetAt:string;archived:boolean;leaderboard:DailyCourseScore[];myBest:DailyCourseScore|null;activeRun:DailyCourseRun|null;latestRun:DailyCourseRun|null;archive:{id:string;date:string;title:string;weekday:string;difficultyLevel:number;available:boolean}[]};
export type DailyRunResponse={course:DailyCourseManifest;run:DailyCourseRun;serverNow:string};
export function point(hole:HoleSnapshot,partId:'tee'|'cup'):PlacedPart {const p=hole.objects.find(o=>o.partId===partId);if(!p)throw Error(`Missing ${partId}`);return p;}
export function canonicalString(value:unknown):string {if(Array.isArray(value))return '['+value.map(canonicalString).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([k,v])=>v!==undefined&&k!=='hash').sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonicalString(v)).join(',')+'}';return JSON.stringify(value);}
export function levelForXp(xp:number):number {let level=1,cost=200;while(xp>=cost){xp-=cost;level++;cost+=100;}return level;}
export type FeedbackCategory='glitch'|'idea'|'tip'|'other';
export type FeedbackStatus='new'|'reviewing'|'planned'|'resolved';
export type FeedbackReply={id:string;message:string;createdAt:string};
export type FeedbackItem={id:string;category:FeedbackCategory;subject:string;message:string;courseUrl:string;device:string;status:FeedbackStatus;createdAt:string;updatedAt:string;replies:FeedbackReply[];author?:{id:string;name:string;isGuest:boolean}};
export type FeedbackPage={items:FeedbackItem[];total:number;page:number;pageSize:number};
export type FeedbackReceipt={feedback:FeedbackItem;receipt:string};
export type ClubPerson={id:string;name:string};
export type ClubMessage={id:string;author:ClubPerson;message:string;createdAt:string};
export type ClubFeed={viewerId:string;messages:ClubMessage[];people:ClubPerson[];muted:ClubPerson[];serverNow:string;canPost:boolean;restrictedUntil:string|null};
export type ClubReportReason='spam'|'harassment'|'unsafe'|'other';
export type ClubReport={id:string;message:ClubMessage;reporter:ClubPerson;reason:ClubReportReason;status:'open'|'resolved';createdAt:string;removed:boolean};
export type ClubAdminPage={reports:ClubReport[];total:number;page:number;pageSize:number;restrictions:{user:ClubPerson;until:string;reason:string}[]};
export type SavedCourseTarget={kind:'hole'|'course';id:string;version:number};
export type SavedCourseEntry={target:SavedCourseTarget;savedAt:string;available:boolean;title:string;creatorName?:string;par?:number;holeCount?:number;path?:string;thumbnail?:{id:string;version:number}};
export type SavedCoursesPage={viewerId:string;items:SavedCourseEntry[];limit:number};
export type CourseRecommendation={hole:HoleSnapshot;relation:'creator'|'collection'|'explore'};
export type RecommendationsPage={items:CourseRecommendation[]};

export function validateHole(input:unknown,owned?:readonly string[],editions?:readonly string[]):{hole?:HoleSnapshot;errors:string[]} {
 const parsed=holeSchema.safeParse(input);if(!parsed.success)return {errors:parsed.error.issues.slice(0,8).map(i=>`${i.path.join('.')}: ${i.message}`)};
 const h=parsed.data,errors:string[]=[];const cells=new Set<string>(),ids=new Set<string>();
 if(h.objects.some(p=>['fairway','sand','ice','rough','water'].includes(p.partId)))errors.push('Paint ground as floor cells, not placed objects.');
 for(const s of h.surfaces){const key=`${s.x},${s.y}`;if(cells.has(key))errors.push('A floor cell occurs twice.');cells.add(key);if(s.x>=h.width||s.y>=h.height)errors.push('Floor is outside the board.');if(owned&&!owned.includes(s.kind))errors.push(`Play to unlock ${s.kind} before publishing.`);}
 for(const p of h.objects){if(ids.has(p.id))errors.push('Part IDs must be unique.');ids.add(p.id);if(p.x>h.width||p.y>h.height)errors.push('Move parts inside the board.');if(owned&&!owned.includes(p.partId))errors.push(`Play to unlock ${p.partId} before publishing.`);if(p.editionId&&editions&&!editions.includes(p.editionId))errors.push('Replace the limited edition with a part you own.');if(['tee','cup','portal'].includes(p.partId)){const floor=h.surfaces.find(s=>s.x===Math.floor(p.x)&&s.y===Math.floor(p.y));if(!floor||floor.kind==='water')errors.push(`Move the ${p.partId} onto dry floor.`);}if(p.partId==='portal'&&!h.objects.some(o=>o.id===p.config.linkId&&o.partId==='portal'&&o.id!==p.id))errors.push('This portal needs a linked exit.');if(p.partId==='gate'&&!h.objects.some(o=>o.id===p.config.linkId&&o.partId==='switch'))errors.push('This gate needs a pressure switch.');}
 for(const p of h.scenery??[]){if(ids.has(p.id))errors.push('Scenery and part IDs must be unique.');ids.add(p.id);const issue=sceneryPlacementIssue(h,p,p.id);if(issue)errors.push(issue);}
 for(const id of ['tee','cup'])if(h.objects.filter(o=>o.partId===id).length!==1)errors.push(`Place exactly one ${id}.`);
 if(h.objects.filter(o=>['spinner','swing'].includes(o.partId)).length>12)errors.push('Use at most 12 moving obstacles.');
 if(new TextEncoder().encode(JSON.stringify(h)).byteLength>512000)errors.push('The hole exceeds 512 KB.');
 if((h.physicsVersion===LEGACY_PHYSICS_VERSION)!==(h.catalogVersion===LEGACY_CATALOG_VERSION))errors.push('Physics and catalog versions must match.');
 if(h.physicsVersion===LEGACY_PHYSICS_VERSION&&(h.width>24||h.height>24||h.surfaces.some(s=>(s.elevation??0)!==0)||h.objects.some(p=>(p.elevation??0)!==0||['ramp','windmill','waterfall','loop','cat'].includes(p.partId))))errors.push('Upgrade this draft to current physics before using larger boards, heights or new parts.');
 for(const p of h.objects){if(p.partId==='ramp'&&(p.elevation??h.surfaces.find(s=>s.x===Math.floor(p.x)&&s.y===Math.floor(p.y))?.elevation??0)+(p.config.rise??1)>8)errors.push('Ramp must end at height 8 or below.');}
 if(h.objects.filter(p=>['cat','windmill','waterfall','loop'].includes(p.partId)).length>12)errors.push('Use at most 12 animated feature obstacles.');
 return {hole:h,errors:[...new Set(errors)]};
}
