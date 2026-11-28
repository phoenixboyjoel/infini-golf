import {HOLES} from '@infini-golf/content';
import type {HoleSnapshot} from '@infini-golf/shared';

const officialHoleIds = new Set(HOLES.map(hole => hole.id));

/** Display compatibility only: never rewrite a signed or published snapshot. */
export function creatorDisplayName(creator: {creatorId?: string; creatorName: string}): string {
  return creator.creatorId === 'studio' && creator.creatorName === 'CREATE.GOLF Studio'
    ? 'infini.golf Studio'
    : creator.creatorName;
}

/** Remix credits store a source reference rather than its creator ID. */
export function sourceCreatorDisplayName(source: NonNullable<HoleSnapshot['source']>): string {
  return creatorDisplayName({creatorName: source.creatorName, creatorId: officialHoleIds.has(source.holeId) ? 'studio' : undefined});
}
