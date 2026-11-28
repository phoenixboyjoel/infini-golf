import {RANGE_LIMITS, RANGE_SHOTS, type RangeCommand} from './range-model';
import {resolveShot as resolveLegacyShot, RANGE_LIMITS as LEGACY_LIMITS} from './range-model-v1';

export const RANGE_SAVE_KEY = 'infini-golf-meadow-range-v2';
export const LEGACY_RANGE_SAVE_KEY = 'infini-golf-meadow-range-v1';
export type RangeSave = {version: 2; best: RangeCommand[]; last: RangeCommand[]; round: {commands: RangeCommand[]; pending?: RangeCommand}};
export type PreviousMeadow = {best: number | null; points: number; ballsUsed: number; pending: boolean};
export const emptyRangeSave = (): RangeSave => ({version: 2, best: [], last: [], round: {commands: []}});

export function validRangeCommand(input: unknown, limits: {minAngle: number; maxAngle: number; maxPower: number} = RANGE_LIMITS): input is RangeCommand {
  if (!input || typeof input !== 'object') return false;
  const command = input as RangeCommand;
  return typeof command.angle === 'number' && Number.isFinite(command.angle) && command.angle >= limits.minAngle && command.angle <= limits.maxAngle && typeof command.power === 'number' && Number.isFinite(command.power) && command.power > 0 && command.power <= limits.maxPower;
}

function parseSave(text: string, version: 1 | 2) {
  if (text.length > 16000) throw Error('Save too large');
  const value = JSON.parse(text), limits = version === 1 ? LEGACY_LIMITS : RANGE_LIMITS;
  const commands = (list: unknown, complete: boolean): list is RangeCommand[] => Array.isArray(list) && (list.length === 0 || (complete ? list.length === RANGE_SHOTS : list.length <= RANGE_SHOTS)) && list.every(command => validRangeCommand(command, limits));
  if (!value || value.version !== version || !commands(value.best, true) || !commands(value.last, true) || !value.round || !commands(value.round.commands, false) || (value.round.pending !== undefined && (!validRangeCommand(value.round.pending, limits) || value.round.commands.length >= RANGE_SHOTS))) throw Error('Invalid save');
  const clean = (list: RangeCommand[]) => list.map(({angle, power}) => ({angle, power}));
  return {best: clean(value.best), last: clean(value.last), round: {commands: clean(value.round.commands), ...(value.round.pending ? {pending: {angle: value.round.pending.angle, power: value.round.pending.power}} : {})}};
}

/** Read-only archive: old commands keep their original layout and scoring model. */
export function previousMeadow(storage: Pick<Storage, 'getItem'>): PreviousMeadow | null {
  try {
    const text = storage.getItem(LEGACY_RANGE_SAVE_KEY);
    if (!text) return null;
    const value = parseSave(text, 1);
    if (!value.best.length && !value.round.commands.length && !value.round.pending) return null;
    const total = (commands: RangeCommand[]) => commands.reduce((sum, command) => sum + resolveLegacyShot(command).score.points, 0);
    return {best: value.best.length ? total(value.best) : null, points: total(value.round.commands), ballsUsed: value.round.commands.length, pending: !!value.round.pending};
  } catch {return null;}
}

export function readRangeSave(storage: Pick<Storage, 'getItem'>): {save: RangeSave; notice: string; previous: PreviousMeadow | null} {
  const previous = previousMeadow(storage);
  try {
    const text = storage.getItem(RANGE_SAVE_KEY);
    if (!text) return {save: emptyRangeSave(), previous, notice: previous ? 'A wider meadow, a fresh basket. Your earlier meadow record is kept below.' : ''};
    const value = parseSave(text, 2);
    return {save: {version: 2, ...value}, previous, notice: value.round.pending ? 'Round recovered. Resume to replay the ball that was moving; it will only count once.' : value.round.commands.length && value.round.commands.length < RANGE_SHOTS ? 'Your unfinished round is ready, just where you left it.' : ''};
  } catch {return {save: emptyRangeSave(), previous, notice: 'Previous range progress could not be read. A fresh basket is ready.'};}
}
