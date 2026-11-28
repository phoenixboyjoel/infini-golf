import {describe,it,expect} from 'vitest';
import {createAnimationClock} from '../apps/web/src/animation-clock';

describe('presentation clock',()=>{
  it('freezes through pause/background and resumes without consuming the gap',()=>{
    const clock=createAnimationClock();
    expect(clock.step(1000,true)).toBe(0);
    expect(clock.step(1050,true)).toBeCloseTo(.05);
    expect(clock.step(1100,false)).toBeCloseTo(.05);
    expect(clock.step(60000,false)).toBeCloseTo(.05);
    expect(clock.step(60100,true)).toBeCloseTo(.05);
    expect(clock.step(60150,true)).toBeCloseTo(.1);
  });
  it('bounds stalls and rejects backwards or invalid time',()=>{
    const clock=createAnimationClock();clock.step(0,true);
    expect(clock.step(10000,true)).toBe(.1);
    expect(clock.step(9990,true)).toBe(.1);
    expect(clock.step(NaN,true)).toBe(.1);
    expect(clock.step(10000,true)).toBeCloseTo(.11);
  });
});
