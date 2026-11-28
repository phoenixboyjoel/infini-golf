import legacyData from '../packages/content/src/legacy-solutions.json';
import {SOLUTIONS as currentSolutions} from '../packages/content/src/solutions.ts';
import {ARCHIVED_HOLES,ARCHIVED_SOLUTIONS,HOLES} from '@infini-golf/content';
import {LEGACY_PHYSICS_VERSION,type HoleSnapshot,type Replay} from '@infini-golf/shared';
// Existing authority/reliability regressions deliberately retain cg1 command fixtures.
// Modes selecting current snapshots explicitly choose the matching current proof.
export const SOLUTIONS=legacyData as Record<string,Replay>;
export function solutionForHole(hole:HoleSnapshot):Replay{
 const current=HOLES.find(source=>source.id===hole.id&&source.version===hole.version);
 const archived=ARCHIVED_HOLES.find(source=>source.id===hole.id&&source.version===hole.version);
 const replay=(hole.physicsVersion===LEGACY_PHYSICS_VERSION?SOLUTIONS:current?currentSolutions:archived?ARCHIVED_SOLUTIONS:{})[hole.id];
 if(!replay||replay.physicsVersion!==hole.physicsVersion||replay.catalogVersion!==hole.catalogVersion)throw Error(`No matching authored replay for ${hole.id} v${hole.version} (${hole.physicsVersion}).`);
 return replay;
}
