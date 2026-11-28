import {SCENERY_ASSETS, sceneryPlacementIssue, type HoleSnapshot, type SceneryAssetId, type SceneryPlacement} from '@infini-golf/shared';
import {snap, type PlacementFeedback} from './editor-model';

export const sceneryName = (id: SceneryAssetId) => SCENERY_ASSETS.find(asset => asset.id === id)?.name || id;
export function sceneryFeedback(hole: HoleSnapshot, placement: SceneryPlacement, movingId?: string): PlacementFeedback {
  const x=snap(placement.x),y=snap(placement.y),reason=!movingId&&(hole.scenery?.length||0)>=48?'The garden has 48 decorations. Remove one first.':sceneryPlacementIssue(hole,{...placement,x,y},movingId);
  return {x,y,elevation:0,valid:!reason,reason:reason || (movingId ? 'Release to move this decoration.' : 'Place beside the green. Scenery does not stop the ball.')};
}
/** Search the four garden edges; never silently move a prop onto playing floor. */
export function suggestScenery(hole: HoleSnapshot, assetId: SceneryAssetId, id='scenery-preview', scale=1, rotation=0): SceneryPlacement {
  const asset=SCENERY_ASSETS.find(asset=>asset.id===assetId)!;
  const radians=rotation*Math.PI/180,halfX=(Math.abs(Math.cos(radians))*asset.width+Math.abs(Math.sin(radians))*asset.depth)*scale/2,halfY=(Math.abs(Math.sin(radians))*asset.width+Math.abs(Math.cos(radians))*asset.depth)*scale/2;
  const left=-Math.ceil((halfX+.6)*4)/4,top=-Math.ceil((halfY+.6)*4)/4;
  const base={id,assetId,x:left,y:snap(hole.height/2),rotation,scale};
  const candidates=[{x:left,y:snap(hole.height/2)},{x:hole.width-left,y:snap(hole.height/2)}];
  for(let y=.5;y<=hole.height;y+=.5)candidates.push({x:left,y},{x:hole.width-left,y});
  for(let x=.5;x<=hole.width;x+=.5)candidates.push({x,y:top},{x,y:hole.height-top});
  return candidates.map(point=>({...base,...point})).find(placement=>!sceneryPlacementIssue(hole,placement)) || base;
}
export function putScenery(hole: HoleSnapshot, placement: SceneryPlacement, movingId?: string): HoleSnapshot {
  const feedback=sceneryFeedback(hole,placement,movingId);
  if(!feedback.valid)throw Error(feedback.reason);
  if(!movingId&&hole.scenery?.some(item=>item.id===placement.id))throw Error('This decoration is already placed. Choose Duplicate to make another.');
  if(movingId&&!hole.scenery?.some(item=>item.id===movingId))throw Error('That decoration is no longer in this draft. Choose it again.');
  const next={...placement,x:feedback.x,y:feedback.y};
  return {...hole,scenery:movingId ? hole.scenery!.map(item=>item.id===movingId?next:item) : [...(hole.scenery||[]),next]};
}
export function removeScenery(hole: HoleSnapshot, id: string): HoleSnapshot {
  if(!hole.scenery?.some(item=>item.id===id))return hole;
  const remaining=hole.scenery.filter(item=>item.id!==id);
  if(remaining.length)return {...hole,scenery:remaining};
  const {scenery: _scenery,...rest}=hole;return rest;
}
/** Used before floor/template edits, which must not turn decoration into a false obstacle. */
export function requireSceneryClear(hole: HoleSnapshot): HoleSnapshot {
  for(const placement of hole.scenery||[]){const issue=sceneryPlacementIssue(hole,placement,placement.id);if(issue)throw Error(`${sceneryName(placement.assetId)}: ${issue} Move or remove it first.`);}
  return hole;
}
