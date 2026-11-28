import {CATALOG_VERSION, PHYSICS_VERSION, canonicalString, validateHole, type HoleSnapshot, type PartId, type PlacedPart, type Profile, type SurfaceKind} from '@infini-golf/shared';
import {floorAt} from '@infini-golf/sim';

export const GROUND = new Set<PartId>(['fairway', 'sand', 'ice', 'rough', 'water']);
export const snap = (n: number) => Math.round(n * 4) / 4;
export const clampElevation = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(8, snap(n))) : 0;
export const partElevation = (h: HoleSnapshot, p: PlacedPart) => p.elevation ?? (p.partId === 'ramp' ? h.surfaces.find(s => s.x === Math.floor(p.x) && s.y === Math.floor(p.y))?.elevation : floorAt(h, p.x, p.y)?.elevation) ?? 0;
/** Only draft copies are upgraded. Published source snapshots and hashes stay untouched. */
export function upgradeForEditing(h: HoleSnapshot): HoleSnapshot {
  if (h.physicsVersion === PHYSICS_VERSION && h.catalogVersion === CATALOG_VERSION) return h;
  const {hash: _hash, ...draft} = h;
  return {...draft, physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION};
}
export const contentKey = (h: HoleSnapshot) => canonicalString(h);
export type PlacementFeedback = {x: number; y: number; elevation: number; valid: boolean; reason: string};
export function placementTemplate(partId: PartId, elevation = 0, rotation = 0): PlacedPart {
  const config: PlacedPart['config'] = {};
  if (['rail', 'diagonal', 'gate'].includes(partId)) config.length = 1;
  if (['spinner', 'swing', 'fan', 'conveyor', 'windmill', 'waterfall', 'cat'].includes(partId)) config.speed = 'medium';
  if (['boost', 'conveyor', 'fan'].includes(partId)) config.direction = rotation;
  if (partId === 'ramp') Object.assign(config, {length: 3, width: 1.8, rise: 1});
  if (partId === 'windmill') config.width = 1.8;
  if (partId === 'waterfall') Object.assign(config, {length: 2.5, width: 1.8, rise: 2});
  if (partId === 'loop') Object.assign(config, {width: 1.2, rise: 2});
  return {id:'placement-preview',partId,x:0,y:0,elevation,rotation,config};
}
/** A preview and its commit use the same snapped position and placement rules. */
export function placementFeedback(h: HoleSnapshot, p: PlacedPart, movingId?: string): PlacementFeedback {
  const ground = GROUND.has(p.partId), x = ground ? Math.floor(p.x) : snap(p.x), y = ground ? Math.floor(p.y) : snap(p.y);
  const candidate = {...p,x,y}, elevation = partElevation(h,candidate), half = ground ? {x:0,y:0} : partFootprint(candidate);
  let reason = '';
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= h.width || y >= h.height || !ground && (x-half.x<0 || y-half.y<0 || x+half.x>h.width || y+half.y>h.height)) reason = 'Keep the whole part inside the board.';
  else if (p.partId==='ramp' && elevation+(p.config.rise??1)>8) reason = 'Lower the ramp so it finishes at height 8 or below.';
  else if (!ground && ['tee','cup','portal'].includes(p.partId) && (!floorAt(h,x,y) || floorAt(h,x,y)?.kind==='water')) reason = 'Paint dry floor here first.';
  else if (!ground) {
    const overlapping = h.objects.find(q=>q.id!==movingId && !(q.partId===p.partId && ['tee','cup'].includes(p.partId)) && !['ramp','loop','boost','conveyor','fan','switch','waterfall'].includes(q.partId) && !['ramp','loop','boost','conveyor','fan','switch','waterfall'].includes(p.partId) && Math.hypot(q.x-x,q.y-y)<.3 && Math.abs(partElevation(h,q)-elevation)<.4);
    if (overlapping) reason = 'That spot already has a part. Move beside it.';
  }
  if (!reason && !ground && !movingId && !['tee','cup'].includes(p.partId)) {
    if (h.objects.length>=400) reason = 'The board has 400 parts. Remove one first.';
    else if (['spinner','swing'].includes(p.partId) && h.objects.filter(q=>['spinner','swing'].includes(q.partId)).length>=12) reason = 'Use at most 12 moving rails.';
    else if (['cat','windmill','waterfall','loop'].includes(p.partId) && h.objects.filter(q=>['cat','windmill','waterfall','loop'].includes(q.partId)).length>=12) reason = 'Use at most 12 cats, windmills, waterfalls or loops.';
  }
  return {x,y,elevation,valid:!reason,reason:reason || (ground ? 'Drag to paint. Release to keep this brush stroke.' : movingId ? 'Release to move here.' : 'Tap or release to place here.')};
}
/** Fill every crossed grid square, including fast pointer moves between samples. */
export function brushCells(from: {x:number;y:number}, to: {x:number;y:number}): {x:number;y:number}[] {
  let x=Math.floor(from.x),y=Math.floor(from.y);const endX=Math.floor(to.x),endY=Math.floor(to.y),cells=[{x,y}];
  if (![x,y,endX,endY].every(Number.isFinite)) return [];
  const dx=Math.abs(endX-x),dy=Math.abs(endY-y),sx=Math.sign(endX-x),sy=Math.sign(endY-y);let error=dx-dy;
  while ((x!==endX || y!==endY) && cells.length<8192) {const twice=error*2;if(twice>-dy && x!==endX){error-=dy;x+=sx;cells.push({x,y});}if(twice<dx && y!==endY){error+=dx;y+=sy;cells.push({x,y});}}
  return cells;
}
export function paintStroke(h: HoleSnapshot, cells: {x:number;y:number}[], kind: SurfaceKind, elevation: number, erase=false): HoleSnapshot {
  const valid = new Set(cells.filter(c=>Number.isInteger(c.x)&&Number.isInteger(c.y)&&c.x>=0&&c.y>=0&&c.x<h.width&&c.y<h.height).map(c=>`${c.x},${c.y}`));
  if (!valid.size) return h;
  const surfaces = new Map(h.surfaces.map(s=>[`${s.x},${s.y}`,s]));
  for (const key of valid) {if(erase)surfaces.delete(key);else{const existing=surfaces.get(key),height=clampElevation(elevation);if(existing?.kind===kind&&(existing.elevation??0)===height)continue;const [x,y]=key.split(',').map(Number);surfaces.set(key,{x,y,kind,elevation:height});}}
  if (!surfaces.size) throw Error('Keep at least one floor square. Undo or paint new ground first.');
  const next={...h,surfaces:[...surfaces.values()]};return contentKey(next)===contentKey(h)?h:next;
}
export type History = {past: HoleSnapshot[]; present: HoleSnapshot; future: HoleSnapshot[]};
export function pushHistory(h: History, next: HoleSnapshot): History {
  return contentKey(h.present) === contentKey(next) ? h : {past: [...h.past, h.present].slice(-50), present: next, future: []};
}
export function undoHistory(h: History): History {
  if (!h.past.length) return h;
  return {past: h.past.slice(0, -1), present: h.past[h.past.length - 1], future: [h.present, ...h.future].slice(0, 50)};
}
export function redoHistory(h: History): History {
  if (!h.future.length) return h;
  return {past: [...h.past, h.present].slice(-50), present: h.future[0], future: h.future.slice(1)};
}
export function stamp(h: HoleSnapshot, partId: PartId, x: number, y: number, id: string, elevation?: number): HoleSnapshot {
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x >= h.width || y >= h.height) return h;
  const height = elevation === undefined ? {} : {elevation: clampElevation(elevation)};
  if (GROUND.has(partId)) {
    x = Math.floor(x); y = Math.floor(y);
    return {...h, surfaces: [...h.surfaces.filter(s => s.x !== x || s.y !== y), {x, y, kind: partId as SurfaceKind, ...height}]};
  }
  x = Math.min(h.width-.25,snap(x)); y = Math.min(h.height-.25,snap(y));
  if (partId === 'tee' || partId === 'cup') return {...h, objects: h.objects.map(p => p.partId === partId ? {...p, x, y, ...height} : p)};
  if (h.objects.length >= 400 || (['spinner', 'swing'].includes(partId) && h.objects.filter(p => ['spinner', 'swing'].includes(p.partId)).length >= 12) || (['windmill','waterfall','loop','cat'].includes(partId) && h.objects.filter(p => ['windmill','waterfall','loop','cat'].includes(p.partId)).length >= 12)) return h;
  const config = placementTemplate(partId).config;
  const partner = partId === 'portal' ? h.objects.find(p => p.partId === 'portal' && !p.config.linkId) : undefined;
  if (partner) config.linkId = partner.id;
  return {...h, objects: [...h.objects.map(p => p.id === partner?.id ? {...p, config: {...p.config, linkId: id}} : p), {id, partId, x, y, ...height, rotation: 0, config}]};
}
export function removeObject(h: HoleSnapshot, id: string): HoleSnapshot {
  if (h.objects.some(p => p.id === id && ['tee', 'cup'].includes(p.partId))) return h;
  return {...h, objects: h.objects.filter(p => p.id !== id).map(p => p.config.linkId === id ? {...p, config: {...p.config, linkId: undefined}} : p)};
}
export function makeBoard(h: HoleSnapshot, width: number, height: number, shape: 'closed' | 'open' | 'elbow'): HoleSnapshot {
  if (!Number.isInteger(width) || !Number.isInteger(height) || Math.min(width, height) < 6 || Math.max(width, height) > 64) throw Error('Choose board dimensions from 6 to 64 tiles.');
  const surfaces: HoleSnapshot['surfaces'] = [];
  for (let x = 1; x < width - 1; x++) for (let y = 1; y < height - 1; y++) {
    if (shape !== 'elbow' || x < Math.max(3, Math.floor(width / 2)) || y > Math.floor(height / 2)) surfaces.push({x, y, kind: 'fairway'});
  }
  const objects: PlacedPart[] = [
    {id: 'tee', partId: 'tee', x: 2.5, y: 2.5, rotation: 0, config: {}},
    {id: 'cup', partId: 'cup', x: shape === 'elbow' ? width - 2.5 : 2.5, y: height - (shape === 'elbow' ? 1.5 : 2.5), rotation: 0, config: {}},
  ];
  if (shape === 'closed') {
    const side = (axis: 'x' | 'y', fixed: number, total: number, name: string) => {
      for (let start = 1; start < total - 1; start += 5) {
        const length = Math.min(5, total - 1 - start), center = start + length / 2;
        objects.push({id: `rim-${name}-${start}`, partId: 'rail', x: axis === 'x' ? center : fixed, y: axis === 'y' ? center : fixed, rotation: axis === 'x' ? 0 : 90, config: {length}});
      }
    };
    side('x', 1, width, 'north'); side('x', height - 1, width, 'south');
    side('y', 1, height, 'west'); side('y', width - 1, height, 'east');
  }
  return {...upgradeForEditing(h), width, height, surfaces, objects};
}
/** Conservative footprints prevent a smaller board from clipping a rotated part. */
export function partFootprint(p: PlacedPart): {x: number; y: number} {
  let length = 1, width = 1;
  if (['rail','diagonal','gate','spinner','swing'].includes(p.partId)) {length = p.config.length ?? (['spinner','swing'].includes(p.partId) ? 2.4 : 1); width = .32;}
  if (p.partId === 'ramp') {length = p.config.length ?? 3; width = p.config.width ?? 1.8;}
  if (p.partId === 'loop') {length = (p.config.rise ?? 2) + .3; width = p.config.width ?? 1.2;}
  if (p.partId === 'windmill') {length = 1; width = Math.max(2.4, (p.config.width ?? 1.8) + .3);}
  if (p.partId === 'waterfall') {length = Math.max(.5,(p.config.length ?? 2.5) + .16); width = (p.config.width ?? 1.8) + .8;}
  if (p.partId === 'fan') {length = 2.5; width = 2;}
  const angle = p.rotation * Math.PI / 180;
  return {x: (Math.abs(Math.cos(angle)) * length + Math.abs(Math.sin(angle)) * width) / 2, y: (Math.abs(Math.sin(angle)) * length + Math.abs(Math.cos(angle)) * width) / 2};
}
export function resizeBoard(h: HoleSnapshot, width: number, height: number): HoleSnapshot {
  if (!Number.isInteger(width) || !Number.isInteger(height) || Math.min(width, height) < 6 || Math.max(width, height) > 64) throw Error('Choose board dimensions from 6 to 64 tiles.');
  if (h.surfaces.some(s => s.x >= width || s.y >= height) || h.objects.some(p => {const half = partFootprint(p); return p.x >= width || p.y >= height || (width < h.width && p.x + half.x > width) || (height < h.height && p.y + half.y > height);})) throw Error('That size would cut off floor or parts. Move or erase them first; your layout has been kept.');
  return width === h.width && height === h.height ? h : {...upgradeForEditing(h), width, height};
}
export function authorWarnings(h: HoleSnapshot): string[] {
  const warnings: string[] = [];
  const tee = h.objects.find(p => p.partId === 'tee'), cup = h.objects.find(p => p.partId === 'cup');
  if (tee && cup) {
    const cells = new Set(h.surfaces.filter(s => s.kind !== 'water').map(s => `${s.x},${s.y}`));
    const start = `${Math.floor(tee.x)},${Math.floor(tee.y)}`, end = `${Math.floor(cup.x)},${Math.floor(cup.y)}`;
    const seen = new Set([start]), queue = [start];
    for (let i = 0; i < queue.length; i++) {const [x, y] = queue[i].split(',').map(Number); for (const k of [`${x+1},${y}`,`${x-1},${y}`,`${x},${y+1}`,`${x},${y-1}`]) if (cells.has(k) && !seen.has(k)) {seen.add(k); queue.push(k);}}
    if (!seen.has(end)) warnings.push('No continuous dry-floor route reaches the cup. Check gaps, water, or your portal route.');
  }
  const solids = h.objects.filter(p => !['tee', 'cup', 'switch', 'boost', 'conveyor', 'fan', 'waterfall'].includes(p.partId));
  if (solids.some((p, i) => solids.slice(i + 1).some(q => Math.abs(partElevation(h,p) - partElevation(h,q)) < .3 && Math.hypot(p.x - q.x, p.y - q.y) < .3))) warnings.push('Some obstacles overlap. Separate them if the ball becomes trapped.');
  if (h.surfaces.some(s => (s.elevation ?? 0) > 0) && !h.objects.some(p => p.partId === 'ramp')) warnings.push('Raised floor has steep edges. Add a ramp for a climbable route and test both directions.');
  if (h.objects.length >= 360) warnings.push(`${h.objects.length} of 400 objects used. Keep the course easy to read.`);
  return warnings;
}
export function readImport(text: string, profile: Profile, id: string): HoleSnapshot {
  if (new TextEncoder().encode(text).byteLength > 512000) throw Error('Choose a course file smaller than 512 KB.');
  let value: unknown;
  try {value = JSON.parse(text);} catch {throw Error('That file is not valid JSON. Export an infini.golf hole and try again.');}
  const checked = validateHole(value);
  if (!checked.hole || checked.errors.length) throw Error(checked.errors[0] || 'This course has an unsupported format.');
  const source = checked.hole.source || {holeId: checked.hole.id, version: checked.hole.version, creatorName: checked.hole.creatorName};
  const {hash: _hash, campaignId: _campaign, ...hole} = checked.hole;
  return {...upgradeForEditing(hole), id, version: 1, creatorId: profile.id, creatorName: profile.name, source, rewardPartIds: []};
}
