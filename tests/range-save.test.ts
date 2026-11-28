import {describe, expect, it} from 'vitest';
import {emptyRangeSave, LEGACY_RANGE_SAVE_KEY, previousMeadow, RANGE_SAVE_KEY, readRangeSave, validRangeCommand} from '../apps/web/src/range-save';
import {resolveShot} from '../apps/web/src/range-model-v1';

const oldCommand = {angle: Math.atan2(-18, 55) * 180 / Math.PI, power: Math.hypot(-18, 55) / 240 * 100};
const memory = (values: Record<string, string> = {}) => ({getItem: (key: string) => values[key] ?? null});
describe('versioned meadow saves', () => {
  it('keeps earlier layout records byte-for-byte and starts a separate new best', () => {
    const old = JSON.stringify({version: 1, best: Array(10).fill(oldCommand), last: [], round: {commands: [oldCommand], pending: {angle: 0, power: 80}}});
    const values = {[LEGACY_RANGE_SAVE_KEY]: old}, loaded = readRangeSave(memory(values));
    expect(loaded.save).toEqual(emptyRangeSave());
    expect(loaded.notice).toContain('earlier meadow record');
    expect(loaded.previous).toEqual({best: 600, points: resolveShot(oldCommand).score.points, ballsUsed: 1, pending: true});
    expect(values[LEGACY_RANGE_SAVE_KEY]).toBe(old);
  });
  it('restores new pending shots without counting them as settled', () => {
    const save = {...emptyRangeSave(), round: {commands: [{angle: 49, power: 90}], pending: {angle: -45, power: 65}}};
    const loaded = readRangeSave(memory({[RANGE_SAVE_KEY]: JSON.stringify(save)}));
    expect(loaded.save).toEqual(save);expect(loaded.notice).toContain('only count once');
  });
  it('strips forged scores and extra fields rather than trusting them', () => {
    const save = {...emptyRangeSave(), score: 999999, best: Array(10).fill({angle: 0, power: 50, score: 9999}), round: {commands: [{angle: 0, power: 50, points: 999}], pending: {angle: 0, power: 20, points: 999}}};
    const loaded = readRangeSave(memory({[RANGE_SAVE_KEY]: JSON.stringify(save)}));
    expect(loaded.save).toEqual({...emptyRangeSave(), best: Array(10).fill({angle: 0, power: 50}), round: {commands: [{angle: 0, power: 50}], pending: {angle: 0, power: 20}}});
  });
  it('rejects corrupt, wrong-model, oversized and impossible completed saves', () => {
    for (const text of ['{', 'x'.repeat(16001), JSON.stringify({...emptyRangeSave(), version: 1}), JSON.stringify({...emptyRangeSave(), best: [{angle: 0, power: 10}]}), JSON.stringify({...emptyRangeSave(), round: {commands: Array(10).fill(oldCommand), pending: oldCommand}})]) {
      const loaded = readRangeSave(memory({[RANGE_SAVE_KEY]: text}));expect(loaded.save).toEqual(emptyRangeSave());expect(loaded.notice).toContain('could not be read');
    }
  });
  it('denied storage does not block a playable fresh basket', () => {
    const loaded = readRangeSave({getItem() {throw Error('denied');}});expect(loaded.save).toEqual(emptyRangeSave());expect(loaded.previous).toBeNull();
  });
  it('does not accept new wider bearings as old-layout commands', () => {
    const storage = memory({[LEGACY_RANGE_SAVE_KEY]: JSON.stringify({version: 1, best: [], last: [], round: {commands: [{angle: 49, power: 50}]}})});
    expect(previousMeadow(storage)).toBeNull();expect(validRangeCommand({angle: 49, power: 50})).toBe(true);
  });
  it('rejects non-numeric or out-of-bounds shots without mutation', () => {
    for (const command of [{angle: NaN, power: 20}, {angle: 0, power: Infinity}, {angle: '0', power: 20}, {angle: 51, power: 20}, {angle: 0, power: 0}, {angle: 0, power: 101}]) expect(validRangeCommand(command)).toBe(false);
  });
});
