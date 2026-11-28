import {HOLES,ARCHIVED_HOLES,ARCHIVED_SOLUTIONS,LEGACY_HOLES,PACKS,PARTS,COSMETICS} from '@infini-golf/content';
import {SOLUTIONS} from '../packages/content/src/solutions.ts';
import legacySolutions from '../packages/content/src/legacy-solutions.json';
import safeSolutions from '../packages/content/src/classic-safe-solutions.json';
import windmillSafe from '../packages/content/src/windmill-welcome-safe.json';
import {verifyReplay} from '@infini-golf/sim';
import {PART_IDS,validateHole,type Replay} from '@infini-golf/shared';

if(HOLES.length!==35||PARTS.length!==25||COSMETICS.length!==24)throw Error('The required catalog count is incomplete.');
if(new Set(HOLES.map(h=>h.id)).size!==HOLES.length)throw Error('Duplicate official hole IDs.');
const used=new Set(HOLES.flatMap(h=>[...h.surfaces.map(s=>s.kind),...h.objects.map(p=>p.partId)]));
for(const id of PART_IDS)if(!used.has(id))throw Error(`Part ${id} has no authored teaching example.`);
for(const pack of PACKS)if(pack.holeIds.length!==(pack.sampleBrand?3:pack.id==='up-and-away'?5:6)||pack.holeIds.some(id=>!HOLES.find(h=>h.id===id&&h.packId===pack.id)))throw Error(`Incomplete pack ${pack.id}`);
for(const h of HOLES){
 const errors=validateHole(h).errors;if(errors.length)throw Error(`${h.id}: ${errors.join(' ')}`);
 const replay=SOLUTIONS[h.id];if(!replay)throw Error(`Missing solution for ${h.id}`);
 const result=await verifyReplay(h,replay);if(!result.valid||!result.completed||result.penalties||result.strokes>h.par)throw Error(`${h.id}: ${result.error??'Solution did not clear at par without penalties.'}`);
 console.log(`${h.id}: ${result.strokes}/${h.par}, ${result.state.tick} ticks, zero penalties`);
}
for(const h of LEGACY_HOLES){const r=await verifyReplay(h,(legacySolutions as Record<string,Replay>)[h.id]);if(!r.valid||!r.completed)throw Error(`Legacy replay changed: ${h.id}`);}
for(const h of ARCHIVED_HOLES){const r=await verifyReplay(h,ARCHIVED_SOLUTIONS[h.id]);if(!r.valid||!r.completed||r.penalties)throw Error(`Archived replay changed: ${h.id}@${h.version}`);}
for(const [id,replay] of Object.entries(safeSolutions)){const h=HOLES.find(h=>h.id===id)!;const r=await verifyReplay(h,replay as Replay);if(!r.valid||!r.completed||r.penalties||r.strokes>h.par||r.state.events.some(e=>e.type==='waterfall'||e.type==='water'))throw Error(`Dry alternative changed: ${id}`);}
console.log(`PASS: ${HOLES.length} current authored clears + ${ARCHIVED_HOLES.length} archived ig2 clears + ${LEGACY_HOLES.length} preserved legacy clears; all 25 mechanics represented; 24 cosmetics; seven complete packs.`);
console.log('PASS: two dry waterfall alternatives clear at par without current contact or water penalties.');
const windmillResult=await verifyReplay(HOLES.find(h=>h.id==='windmill-welcome')!,windmillSafe as Replay);
if(!windmillResult.valid||!windmillResult.completed||windmillResult.strokes!==3||windmillResult.penalties||windmillResult.state.events.some(e=>e.type==='windmill'||e.type==='rail'))throw Error('Relaxed windmill route changed.');
console.log('PASS: relaxed Windmill Welcome route clears in three putts without blade or rail contact.');
console.log('This is replay/structure verification. Human pacing and browser visual inspection are separate checks.');
