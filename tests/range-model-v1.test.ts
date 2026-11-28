import {describe, expect, it} from 'vitest';
import {RANGE_BOUNDS, RANGE_LIMITS, RANGE_SHOTS, RANGE_TARGETS, normalizeShot, resolveShot, sampleFlight, scoreLanding, type RangeCommand} from '../apps/web/src/range-model-v1';

const commandTo = (x: number, y: number): RangeCommand => ({angle: Math.atan2(x, y) * 180 / Math.PI, power: Math.hypot(x, y) / RANGE_LIMITS.maxCarry * 100});

describe('Frozen Meadow Range version 1 archive model', () => {
  it('makes every target center reachable with a legal deterministic shot and increasing distance-tier scores', () => {
    expect(RANGE_SHOTS).toBe(10);
    expect(RANGE_TARGETS).toHaveLength(5);
    let previousCarry = 0, previousPoints = 0;
    for (const target of RANGE_TARGETS) {
      const command = commandTo(target.x, target.y), shot = resolveShot(command);
      expect(shot.valid).toBe(true);
      expect(shot.clamped).toBe(false);
      expect(shot.landing.x).toBeCloseTo(target.x, 10);
      expect(shot.landing.y).toBeCloseTo(target.y, 10);
      expect(shot.carry).toBeGreaterThan(previousCarry);
      expect(shot.score).toMatchObject({targetId: target.id, ring: 'center', distancePoints: target.basePoints, accuracyBonus: target.basePoints * 2, points: target.basePoints * 3});
      expect(shot.score.points).toBeGreaterThan(previousPoints);
      expect(resolveShot(command)).toEqual(shot);
      previousCarry = shot.carry;
      previousPoints = shot.score.points;
    }
    expect(previousPoints * RANGE_SHOTS).toBe(3000);
  });

  it('keeps full targets separate and inside the reachable cone and meadow', () => {
    for (const [index, target] of RANGE_TARGETS.entries()) {
      for (const other of RANGE_TARGETS.slice(index + 1)) {
        expect(Math.hypot(target.x - other.x, target.y - other.y)).toBeGreaterThan(target.radius + other.radius);
      }
      // Sample every degree around each outer edge, not just its center.
      for (let degrees = 0; degrees < 360; degrees++) {
        const angle = degrees * Math.PI / 180;
        const x = target.x + Math.cos(angle) * target.radius, y = target.y + Math.sin(angle) * target.radius;
        const shot = resolveShot(commandTo(x, y));
        expect(shot.clamped).toBe(false);
        expect(shot.score.targetId).toBe(target.id);
        expect(shot.score.ring).toBe('outer');
        expect(x).toBeGreaterThanOrEqual(RANGE_BOUNDS.minX);
        expect(x).toBeLessThanOrEqual(RANGE_BOUNDS.maxX);
        expect(y).toBeGreaterThanOrEqual(RANGE_BOUNDS.minY);
        expect(y).toBeLessThanOrEqual(RANGE_BOUNDS.maxY);
      }
    }
  });

  it('awards inclusive ring boundaries and no points outside a target', () => {
    for (const target of RANGE_TARGETS) {
      const at = (distance: number) => scoreLanding({x: target.x + distance, y: target.y});
      expect(at(0).points).toBe(target.basePoints * 3);
      expect(at(target.radius / 3)).toMatchObject({ring: 'center', points: target.basePoints * 3});
      expect(at(target.radius / 3 + 0.000001)).toMatchObject({ring: 'middle', points: target.basePoints * 2});
      expect(at(target.radius * 2 / 3)).toMatchObject({ring: 'middle', points: target.basePoints * 2});
      expect(at(target.radius * 2 / 3 + 0.000001)).toMatchObject({ring: 'outer', points: target.basePoints});
      expect(at(target.radius)).toMatchObject({ring: 'outer', points: target.basePoints});
      expect(at(target.radius + 0.000001)).toMatchObject({ring: 'miss', targetId: null, points: 0, distancePoints: 0, accuracyBonus: 0});
    }
    expect(scoreLanding({x: 0, y: 0}).points).toBe(0);
    expect(scoreLanding({x: 0, y: 250}).points).toBe(0);
  });

  it('mirrors the flight for opposite bearings and reaches exactly 240 meters at full power', () => {
    const straight = resolveShot({angle: 0, power: 100});
    expect(straight.carry).toBe(240);
    expect(straight.landing).toEqual({x: 0, y: 240});
    for (const power of [0, 1, 25, 50, 100]) {
      for (const angle of [0, 7, 22, 35]) {
        const left = resolveShot({angle: -angle, power}), right = resolveShot({angle, power});
        expect(left.duration).toBe(right.duration);
        expect(left.landing.x).toBeCloseTo(-right.landing.x, 10);
        expect(left.landing.y).toBe(right.landing.y);
        expect(Math.hypot(left.landing.x, left.landing.y)).toBeCloseTo(left.carry, 10);
        for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
          const a = sampleFlight(left, left.duration * progress), b = sampleFlight(right, right.duration * progress);
          expect(a.x).toBeCloseTo(-b.x, 10);
          expect(a.y).toBe(b.y);
          expect(a.z).toBe(b.z);
        }
        expect(Math.abs(right.landing.x)).toBeLessThanOrEqual(RANGE_BOUNDS.maxX);
        expect(right.landing.y).toBeLessThanOrEqual(RANGE_BOUNDS.maxY);
      }
    }
    expect(resolveShot({angle: 0, power: 25}).launchSpeed).toBe(straight.launchSpeed / 2);
    expect(resolveShot({angle: 0, power: 25}).duration).toBe(straight.duration / 2);
  });

  it('samples exact start/end and ballistic midpoint without frame or refresh dependence', () => {
    const command = {angle: 18, power: 72}, shot = resolveShot(command), preserved = structuredClone(shot);
    expect(sampleFlight(shot, 0)).toEqual({x: 0, y: 0, z: 0, progress: 0, landed: false});
    expect(sampleFlight(shot, shot.duration)).toEqual({...shot.landing, z: 0, progress: 1, landed: true});
    expect(sampleFlight(shot, shot.duration + 1000)).toEqual(sampleFlight(shot, shot.duration));
    const half = sampleFlight(shot, shot.duration / 2);
    expect(half.x).toBe(shot.landing.x / 2);
    expect(half.y).toBe(shot.landing.y / 2);
    expect(half.z).toBeCloseTo(shot.carry * Math.tan(RANGE_LIMITS.loftDegrees * Math.PI / 180) / 4, 10);
    // Irregular renders, background suspension and reconstructing from a saved
    // command must have no effect on the sample at the same absolute time.
    const elapsed = shot.duration * 0.73, expected = sampleFlight(shot, elapsed);
    for (const fps of [15, 30, 60, 144]) {
      for (let time = 0; time < elapsed; time += 1 / fps) sampleFlight(shot, time);
      expect(sampleFlight(shot, elapsed)).toEqual(expected);
    }
    expect(sampleFlight(resolveShot(JSON.parse(JSON.stringify(command))), elapsed)).toEqual(expected);
    expect(sampleFlight(shot, shot.duration * 0.2).z).toBeCloseTo(sampleFlight(shot, shot.duration * 0.8).z, 10);
    expect(shot).toEqual(preserved);
  });

  it('clamps finite overshoots and explicitly rejects invalid input without creating scores or motion', () => {
    expect(normalizeShot({angle: 100, power: 900})).toEqual({command: {angle: 35, power: 100}, valid: true, clamped: true});
    expect(normalizeShot({angle: -100, power: -1})).toEqual({command: {angle: -35, power: 0}, valid: true, clamped: true});
    expect(resolveShot({angle: 100, power: 900}).landing).toEqual(resolveShot({angle: 35, power: 100}).landing);
    for (const invalid of [NaN, Infinity, -Infinity, undefined, null, '50']) {
      for (const command of [{angle: invalid, power: 90}, {angle: 0, power: invalid}]) {
        const shot = resolveShot(command as RangeCommand);
        expect(shot).toMatchObject({valid: false, clamped: false, carry: 0, duration: 0, landing: {x: 0, y: 0}, score: {ring: 'miss', points: 0}});
        expect(sampleFlight(shot, 5)).toEqual({x: 0, y: 0, z: 0, progress: 1, landed: true});
      }
      expect(scoreLanding({x: invalid, y: 90} as Parameters<typeof scoreLanding>[0]).points).toBe(0);
    }
    expect(resolveShot(null as unknown as RangeCommand).valid).toBe(false);
    expect(resolveShot({} as RangeCommand).valid).toBe(false);
    const valid = resolveShot({angle: 0, power: 80});
    for (const invalidTime of [-1, NaN, Infinity, -Infinity]) expect(sampleFlight(valid, invalidTime)).toEqual(sampleFlight(valid, 0));
    expect(sampleFlight(resolveShot({angle: 20, power: 0}), 0)).toEqual({x: 0, y: 0, z: 0, progress: 1, landed: true});
  });
});
