import data from './solutions.json' with {type:'json'};
import type {Replay} from '@infini-golf/shared';
/** Legal, quantized command streams verified with the pinned normal-rules simulation. */
export const SOLUTIONS=data as Record<string,Replay>;
