import {describe,expect,it} from 'vitest';
import {starterHole} from '@infini-golf/content';
import {canonicalString,holeSchema,SCENERY_ASSETS,sceneryPlacementIssue,type HoleSnapshot} from '@infini-golf/shared';
import {paintStroke,pushHistory,undoHistory,redoHistory} from '../apps/web/src/editor-model';
import {putScenery,removeScenery,requireSceneryClear,sceneryFeedback,suggestScenery} from '../apps/web/src/scenery-editor';

describe('scenery authoring without mechanical changes',()=>{
 it('suggests legal, snapped side positions for all twelve assets and rotated sizes',()=>{
  const hole=starterHole();
  for(const asset of SCENERY_ASSETS)for(const rotation of [0,45,90,135])for(const scale of [.5,1,1.5]){
   const placement=suggestScenery(hole,asset.id,'preview',scale,rotation);
   expect(sceneryPlacementIssue(hole,placement),`${asset.id}/${scale}/${rotation}`).toBeUndefined();
   expect(placement.x*4).toBe(Math.round(placement.x*4));expect(placement.y*4).toBe(Math.round(placement.y*4));
  }
 });
 it('adds, moves, rotates and resizes scenery while preserving every mechanical value',()=>{
  const initial=starterHole(),mechanics=canonicalString({objects:initial.objects,surfaces:initial.surfaces,physics:initial.physicsVersion,catalog:initial.catalogVersion}),placement=suggestScenery(initial,'tea-cottage','first');
  const added=putScenery(initial,placement),moved=putScenery(added,{...placement,x:-3.03,y:3.07},'first'),changed=putScenery(moved,{...moved.scenery![0],rotation:45,scale:.75},'first');
  expect(moved.scenery![0]).toMatchObject({x:-3,y:3});expect(changed.scenery![0]).toMatchObject({rotation:45,scale:.75});
  expect(canonicalString({objects:changed.objects,surfaces:changed.surfaces,physics:changed.physicsVersion,catalog:changed.catalogVersion})).toBe(mechanics);expect(initial.scenery).toBeUndefined();
 });
 it('duplicates into a new safe location and undoes each committed gesture independently',()=>{
  const original=starterHole(),first=suggestScenery(original,'garden-gazebo','first');
  let history=pushHistory({past:[],present:original,future:[]},putScenery(original,first));
  const second=suggestScenery(history.present,'garden-gazebo','second');expect([second.x,second.y]).not.toEqual([first.x,first.y]);
  history=pushHistory(history,putScenery(history.present,second));expect(history.present.scenery).toHaveLength(2);
  const restored=undoHistory(history);expect(restored.present.scenery).toEqual([first]);expect(redoHistory(restored).present.scenery).toEqual([first,second]);
  expect(canonicalString(undoHistory(restored).present)).toBe(canonicalString(original));
 });
 it('rejects accidental floor overlap and leaves draft values unchanged',()=>{
  const initial=starterHole(),placement=suggestScenery(initial,'birdhouse','one'),before=canonicalString(initial);
  expect(sceneryFeedback(initial,{...placement,x:4,y:4})).toMatchObject({valid:false});
  expect(()=>putScenery(initial,{...placement,x:4,y:4})).toThrow(/playing surface/);expect(canonicalString(initial)).toBe(before);
  const emptyPatch:HoleSnapshot={...initial,surfaces:initial.surfaces.filter(cell=>cell.x<3)},inside={...placement,x:6,y:6};
  const decorated=putScenery(emptyPatch,inside);expect(()=>requireSceneryClear(paintStroke(decorated,[{x:6,y:6}],'fairway',0))).toThrow(/Move or remove it first/);
  expect(decorated.surfaces.some(cell=>cell.x===6&&cell.y===6)).toBe(false);
 });
 it('keeps serialized scenery through reopening and returns absent scenery when its last prop is removed',()=>{
  const initial=starterHole(),placement=suggestScenery(initial,'flower-cart','one'),added=putScenery(initial,placement),reopened=holeSchema.parse(JSON.parse(JSON.stringify(added)));
  expect(reopened.scenery).toEqual([placement]);expect(canonicalString(removeScenery(reopened,'one'))).toBe(canonicalString(initial));
  expect(removeScenery(initial,'missing')).toBe(initial);expect(()=>putScenery(added,placement)).toThrow();
 });
 it('enforces the 48-decoration cap for canvas commits as well as buttons',()=>{
  const hole=starterHole(),placement=suggestScenery(hole,'lantern-post','new'),full={...hole,scenery:Array.from({length:48},(_,i)=>({...placement,id:`existing-${i}`,x:50,y:50}))};
  expect(sceneryFeedback(full,placement)).toMatchObject({valid:false,reason:'The garden has 48 decorations. Remove one first.'});expect(()=>putScenery(full,placement)).toThrow('48 decorations');
 });
 it('rejects invalid values and a stale drag without manufacturing a new decoration',()=>{
  const hole=starterHole(),placement=suggestScenery(hole,'stone-arch','gone');
  expect(()=>putScenery(hole,{...placement,x:NaN})).toThrow(/valid scenery/);expect(()=>putScenery(hole,{...placement,scale:3})).toThrow(/valid scenery/);
  expect(()=>putScenery(hole,placement,'gone')).toThrow('no longer in this draft');
 });
 it('records quarter-tile moves independently and refuses a nudge across the clearance boundary',()=>{
  const original=starterHole(),placement={...suggestScenery(original,'tea-cottage','nudge'),x:-3,y:4};
  let history={past:[] as HoleSnapshot[],present:putScenery(original,placement),future:[] as HoleSnapshot[]};
  for(const [dx,dy] of [[-.25,0],[0,-.25],[0,.25],[.25,0]]){
   const before=history.present,p=before.scenery![0];
   history=pushHistory(history,putScenery(before,{...p,x:p.x+dx,y:p.y+dy},p.id));
   expect(history.present.scenery![0]).toMatchObject({x:p.x+dx,y:p.y+dy});
   expect(undoHistory(history).present).toEqual(before);
  }
  expect(history.past).toHaveLength(4);expect(history.present.scenery).toEqual([placement]);
  // Move right until the next quarter-step would intrude on playable floor.
  for(let i=0;i<24;i++){
   const before=history.present,p=before.scenery![0],next={...p,x:p.x+.25};
   if(!sceneryFeedback(before,next,p.id).valid){expect(()=>putScenery(before,next,p.id)).toThrow();expect(history.present).toBe(before);return;}
   history=pushHistory(history,putScenery(before,next,p.id));
  }
  throw Error('The test did not reach a floor-clearance boundary');
 });
});
