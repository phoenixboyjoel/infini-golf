import {describe, it, expect} from 'vitest';
import {dragPower, powerColor} from '../apps/web/src/aim';

describe('drag aiming', () => {
  it('ignores a tap or tiny hand tremor and clamps over-pulling', () => {
    expect(dragPower(0, 1000, 600)).toBe(0);
    expect(dragPower(6, 1000, 600)).toBe(0);
    expect(dragPower(1000, 1000, 600)).toBe(1);
  });
  it('provides a shorter full-power pull on phones with a linear usable range', () => {
    expect(dragPower(118, 1000, 600)).toBe(1);
    expect(dragPower(78, 320, 400)).toBe(1);
    expect(dragPower(62, 1000, 600)).toBe(.5);
    expect(dragPower(42, 320, 400)).toBe(.5);
  });
  it('warns only above 75 percent, progressing to red at full power', () => {
    expect(powerColor(.2)).toBe(powerColor(.75));
    expect(powerColor(.76)).not.toBe(powerColor(.75));
    expect(powerColor(.85)).not.toBe(powerColor(.95));
    expect(powerColor(1)).toBe('rgb(224, 52, 56)');
  });
});
