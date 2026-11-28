import {createHash} from 'node:crypto';
import {describe,expect,it} from 'vitest';
import {HOLES,generateDailyCourse,dailyDateInfo} from '@infini-golf/content';
import {canonicalString,PHYSICS_VERSION,CATALOG_VERSION,validateHole,type HoleSnapshot} from '@infini-golf/shared';
import {verifyReplay} from '@infini-golf/sim';
import {generateDailySolutions} from '../packages/content/src/daily-proofs.ts';
import {generateDailyRecipe} from '../packages/content/src/daily.ts';

const plusDays=(date:string,n:number)=>new Date(Date.parse(`${date}T00:00:00Z`)+n*86400000).toISOString().slice(0,10);
const digest=(value:unknown)=>createHash('sha256').update(canonicalString(value)).digest('hex');
const geometry=(h:HoleSnapshot)=>({width:h.width,height:h.height,surfaces:h.surfaces,objects:h.objects.map(({partId,x,y,rotation,config})=>({partId,x,y,rotation,config}))});
const WEEKS=['2026-09-21','2026-12-28','2024-02-26','2027-03-08'];

describe('exclusive UTC Daily Course generation',()=>{
 it('rejects ambiguous and impossible dates without timezone-dependent rollover',()=>{
  for(const date of ['2026-9-21','2026-09-31','2025-02-29','1900-02-29','2026-00-01','2026-13-01','2026-01-00','2026-09-21T00:00:00Z',' 2026-09-21','not-a-date',''])expect(()=>generateDailyCourse(date),date).toThrow(RangeError);
  expect(dailyDateInfo('2000-02-29')).toMatchObject({weekday:'Tuesday',difficultyLevel:2});
  expect(dailyDateInfo('2024-02-29')).toMatchObject({weekday:'Thursday',difficultyLevel:4});
  expect(dailyDateInfo('2026-09-21')).toMatchObject({weekday:'Monday',difficultyLevel:1});
  expect(dailyDateInfo('2026-09-27')).toMatchObject({weekday:'Sunday',difficultyLevel:7});
 });
 it('returns four coherent, valid daily-only holes, with no authored unlock or campaign leakage',()=>{
  const authored=new Set(HOLES.map(h=>digest(geometry(h))));
  for(let n=0;n<366;n++){
   const date=plusDays('2024-01-01',n),course=generateDailyCourse(date);
   expect(course.id).toBe(`daily-${date}`);expect(course.date).toBe(date);expect(course.holes).toHaveLength(4);
   expect(new Set(course.holes.map(h=>h.title)).size).toBe(4);
   for(const [i,hole] of course.holes.entries()){
    expect(validateHole(hole).errors,`${date}/${i+1}`).toEqual([]);
    expect(hole).toMatchObject({id:`daily-${date}-${i+1}`,version:1,physicsVersion:PHYSICS_VERSION,catalogVersion:CATALOG_VERSION,creatorId:'studio',packId:'daily-exclusive',theme:course.theme,rewardPartIds:[]});
    expect(hole.source).toBeUndefined();expect(hole.campaignId).toBeUndefined();expect(authored.has(digest(geometry(hole)))).toBe(false);
    expect(hole.objects.filter(p=>p.partId==='rail').every(p=>typeof p.config.length==='number')).toBe(true);
   }
  }
 });
 it('is repeatable and mutation-isolated, and every date in a leap year has different actual geometry',()=>{
  const seen=new Set<string>();for(let n=0;n<366;n++){
   const date=plusDays('2024-01-01',n),course=generateDailyCourse(date),shape=digest(course.holes.map(geometry));
   expect(seen.has(shape),date).toBe(false);seen.add(shape);expect(generateDailyCourse(date)).toEqual(course);
  }
  const a=generateDailyCourse('2026-09-21'),before=canonicalString(a);a.holes[0].surfaces[0].kind='water';a.holes[0].objects[0].x=0;
  expect(canonicalString(generateDailyCourse('2026-09-21'))).toBe(before);
 });
 it('keeps the v1 dated content fingerprints stable for saved Daily Courses',()=>{
  const fingerprints={
   '2024-02-29':'ed2e45f34f0c676f1ae0b3a2a72b55ae3f47a070993f86e57fd45514dc0c8ef2',
   '2026-09-21':'d9397c3c15bc9ac7bf8a6a554c745f4dcc5d5453e045090613a130e91d0f893b',
   '2026-09-27':'c04d3abad727ce5e8a60b41330d1a8b7d6e8fcfcf375bde0041463907d90034c',
   '2026-12-31':'15f7c4d36de6aea49bebb9d8e0b69a6b07a86d7a0a542cb388ecde4f3ceee412',
  };
  for(const [date,expected] of Object.entries(fingerprints))expect(digest(generateDailyCourse(date)),date).toBe(expected);
 });
 it('keeps Monday broad and simple, then adds real bends, texture and narrow passages through Sunday',()=>{
  for(const monday of WEEKS){let priorPar=0,priorTurns=-1;
   for(let day=0;day<7;day++){
    const date=plusDays(monday,day),{course,routes}=generateDailyRecipe(date),totalPar=course.holes.reduce((n,h)=>n+h.par,0),turns=Object.values(routes).reduce((n,r)=>n+r.length-2,0);
    expect(course.difficultyLevel).toBe(day+1);expect(totalPar).toBeGreaterThan(priorPar);expect(turns).toBeGreaterThan(priorTurns);priorPar=totalPar;priorTurns=turns;
    if(day===0){expect(course.holes.flatMap(h=>h.surfaces).every(s=>s.kind==='fairway')).toBe(true);expect(course.holes.every(h=>h.difficulty==='gentle')).toBe(true);}
    if(day>=2)expect(course.holes.flatMap(h=>h.surfaces).some(s=>s.kind==='rough'||s.kind==='sand')).toBe(true);
    expect(course.holes.flatMap(h=>h.objects).filter(p=>p.id.startsWith('ribbon-'))).toHaveLength(day===5?8:day===6?16:0);
   }
  }
 });
 it('visibly rails every exposed floor edge, including the inside of bends',()=>{
  for(let n=0;n<7;n++)for(const hole of generateDailyCourse(plusDays('2026-09-21',n)).holes){
   const cells=new Set(hole.surfaces.map(c=>`${c.x},${c.y}`)),rails=hole.objects.filter(p=>p.id.startsWith('edge-'));
   for(const c of hole.surfaces)for(const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
    if(cells.has(`${c.x+dx},${c.y+dy}`))continue;const x=c.x+.5+dx*.5,y=c.y+.5+dy*.5;
    expect(rails.some(p=>p.rotation%180===0?Math.abs(p.y-y)<1e-9&&Math.abs(p.x-x)<=(p.config.length??0)/2:Math.abs(p.x-x)<1e-9&&Math.abs(p.y-y)<=(p.config.length??0)/2),`${hole.id} edge ${x},${y}`).toBe(true);
   }
  }
 });
 for(const monday of WEEKS)it(`proves all four holes for the complete week of ${monday}, with replay verification`,async()=>{
  let previousStrokes=0;for(let day=0;day<7;day++){
   const date=plusDays(monday,day),course=generateDailyCourse(date),solutions=await generateDailySolutions(date);let strokes=0;
   expect(Object.keys(solutions)).toEqual(course.holes.map(h=>h.id));
   for(const hole of course.holes){const proof=solutions[hole.id],result=await verifyReplay(hole,proof);
    expect(result.valid,hole.id).toBe(true);expect(result.completed,hole.id).toBe(true);expect(result.penalties,hole.id).toBe(0);expect(result.strokes,hole.id).toBeLessThanOrEqual(hole.par);expect(proof.commands.every(c=>c.type==='shot')).toBe(true);strokes+=result.strokes;
   }
   expect(strokes).toBeGreaterThan(previousStrokes);previousStrokes=strokes;
  }
 });
});
