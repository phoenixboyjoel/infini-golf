import holes from './archived-holes.json' with {type:'json'};
import solutions from './archived-solutions.json' with {type:'json'};
import upperDifficulty from './upper-difficulty-archive.json' with {type:'json'};
import windmillWelcome from './windmill-welcome-archive.json' with {type:'json'};
import type {HoleSnapshot,Replay} from '@infini-golf/shared';

/** Immutable published ig2 snapshots, including the original advanced Classics.
 * Every entry has a unique ID here; preserve the original archive files. */
export const ARCHIVED_HOLES=[...holes,...upperDifficulty.holes,...windmillWelcome.holes] as HoleSnapshot[];
export const ARCHIVED_SOLUTIONS={...solutions,...upperDifficulty.solutions,...windmillWelcome.solutions} as Record<string,Replay>;
