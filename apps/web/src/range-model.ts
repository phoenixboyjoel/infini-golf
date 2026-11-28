/** Meadow Range is a standalone arcade driver; it never changes putting physics. */
export const RANGE_SHOTS = 10;
export const RANGE_LIMITS = Object.freeze({
  minAngle: -50,
  maxAngle: 50,
  minPower: 0,
  maxPower: 100,
  maxCarry: 270,
  maxTotalDistance: 335,
  loftDegrees: 32,
  gravity: 9.81,
});
export const RANGE_BOUNDS = Object.freeze({minX: -275, maxX: 275, minY: 0, maxY: 350});

export type RangePoint = Readonly<{x: number; y: number}>;
export type RangeCommand = Readonly<{angle: number; power: number}>;
export type RangeTarget = Readonly<{
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  basePoints: number;
}>;
export type RangeScore = Readonly<{
  targetId: string | null;
  ring: 'miss' | 'outer' | 'middle' | 'center';
  /** The hit target's distance tier, not points for an off-target carry. */
  distancePoints: number;
  accuracyBonus: number;
  points: number;
  errorM: number | null;
}>;
export type NormalizedRangeShot = Readonly<{
  command: RangeCommand;
  valid: boolean;
  clamped: boolean;
}>;
export type RangeShot = NormalizedRangeShot & Readonly<{
  launchSpeed: number;
  /** Distance to the first ground impact, before bounces and roll. */
  carry: number;
  carryDuration: number;
  firstLanding: RangePoint;
  totalDistance: number;
  /** Total time through flight, bounces and frictional roll. */
  duration: number;
  /** Final resting position; existing scoring/render callers retain this name. */
  landing: RangePoint;
  bounces: readonly RangeBounce[];
  rollStartTime: number;
  rollDuration: number;
  rollStartDistance: number;
  rollSpeed: number;
  score: RangeScore;
}>;
export type RangeBounce = Readonly<{
  startTime: number;
  duration: number;
  startDistance: number;
  distance: number;
  height: number;
}>;
export type RangeFlight = Readonly<{
  x: number;
  y: number;
  z: number;
  /** Horizontal distance traveled, suitable for frame-independent ball spin. */
  distance: number;
  progress: number;
  phase: 'flight' | 'bounce' | 'roll' | 'settled';
  /** True only once ground roll has stopped. First impact does not score. */
  landed: boolean;
}>;

/** Non-overlapping circular targets. Coordinates/radii are meters from the tee. */
export const RANGE_TARGETS: readonly RangeTarget[] = Object.freeze([
  {id: 'clover', name: 'Clover', x: -30, y: 65, radius: 20, basePoints: 20},
  {id: 'daisy', name: 'Daisy', x: 45, y: 110, radius: 23, basePoints: 35},
  {id: 'poppy', name: 'Poppy', x: -66, y: 160, radius: 26, basePoints: 50},
  {id: 'sunflower', name: 'Sunflower', x: 72, y: 215, radius: 29, basePoints: 75},
  {id: 'bluebell', name: 'Bluebell', x: -20, y: 278, radius: 33, basePoints: 100},
].map(target => Object.freeze(target)));

const loft = RANGE_LIMITS.loftDegrees * Math.PI / 180;
const maximumSpeed = Math.sqrt(RANGE_LIMITS.maxCarry * RANGE_LIMITS.gravity / Math.sin(2 * loft));
const maximumHorizontalSpeed = maximumSpeed * Math.cos(loft);
const bounceRetention = Object.freeze([
  Object.freeze({vertical: .12, horizontal: .36}),
  Object.freeze({vertical: .35, horizontal: .8}),
]);
const rollRetention = .96;
// Constant turf friction is calibrated once at full power. Since speed² and
// every bounce distance scale with power, stopping distance stays monotonic.
// Keep total distance independent of this tuning: saved version 2 commands
// retain their exact resting coordinates and scores as flight becomes ground run.
const maximumBounceDistance = RANGE_LIMITS.maxCarry * bounceRetention[0].vertical * bounceRetention[0].horizontal *
  (1 + bounceRetention[1].vertical * bounceRetention[1].horizontal);
const maximumRollSpeed = maximumHorizontalSpeed * bounceRetention[0].horizontal * bounceRetention[1].horizontal * rollRetention;
export const RANGE_GROUND = Object.freeze({
  bounces: bounceRetention,
  rollRetention,
  deceleration: maximumRollSpeed ** 2 / (2 * (RANGE_LIMITS.maxTotalDistance - RANGE_LIMITS.maxCarry - maximumBounceDistance)),
});
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const miss = (): RangeScore => ({targetId: null, ring: 'miss', distancePoints: 0, accuracyBonus: 0, points: 0, errorM: null});

/** Non-finite/missing input is an explicit invalid no-op, never a repaired scoring shot. */
export function normalizeShot(input: RangeCommand): NormalizedRangeShot {
  if (!Number.isFinite(input?.angle) || !Number.isFinite(input?.power)) {
    return {command: {angle: 0, power: 0}, valid: false, clamped: false};
  }
  const angle = clamp(input.angle, RANGE_LIMITS.minAngle, RANGE_LIMITS.maxAngle);
  const power = clamp(input.power, RANGE_LIMITS.minPower, RANGE_LIMITS.maxPower);
  return {command: {angle, power}, valid: true, clamped: angle !== input.angle || power !== input.power};
}

/** Inclusive ring edges: outer = base, middle = 2× base, center = 3× base. */
export function scoreLanding(point: RangePoint): RangeScore {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return miss();
  // Only absorbs floating-point projection error at an exact ring boundary.
  const tolerance = 1e-9;
  for (const target of RANGE_TARGETS) {
    const errorM = Math.hypot(point.x - target.x, point.y - target.y);
    if (errorM > target.radius + tolerance) continue;
    const multiplier = errorM <= target.radius / 3 + tolerance ? 3 : errorM <= target.radius * 2 / 3 + tolerance ? 2 : 1;
    return {
      targetId: target.id,
      ring: multiplier === 3 ? 'center' : multiplier === 2 ? 'middle' : 'outer',
      distancePoints: target.basePoints,
      accuracyBonus: target.basePoints * (multiplier - 1),
      points: target.basePoints * multiplier,
      errorM,
    };
  }
  return miss();
}

/** Angle is degrees from +y, positive toward +x; power is a 0–100 percentage. */
export function resolveShot(input: RangeCommand): RangeShot {
  const normalized = normalizeShot(input);
  const fraction = normalized.command.power / RANGE_LIMITS.maxPower;
  const launchSpeed = maximumSpeed * Math.sqrt(fraction);
  // With fixed loft, speed² is proportional to power and carry is linear.
  const carry = RANGE_LIMITS.maxCarry * fraction;
  const verticalSpeed = launchSpeed * Math.sin(loft);
  const carryDuration = 2 * verticalSpeed / RANGE_LIMITS.gravity;
  const bearing = normalized.command.angle * Math.PI / 180;
  const pointAt = (distance: number): RangePoint => ({x: distance * Math.sin(bearing), y: distance * Math.cos(bearing)});
  let impactSpeed = verticalSpeed, horizontalSpeed = launchSpeed * Math.cos(loft);
  let time = carryDuration, distance = carry;
  const bounces: RangeBounce[] = [];
  for (const retention of RANGE_GROUND.bounces) {
    impactSpeed *= retention.vertical;
    horizontalSpeed *= retention.horizontal;
    const duration = 2 * impactSpeed / RANGE_LIMITS.gravity;
    const travel = horizontalSpeed * duration;
    bounces.push({startTime: time, duration, startDistance: distance, distance: travel, height: impactSpeed ** 2 / (2 * RANGE_LIMITS.gravity)});
    time += duration; distance += travel;
  }
  const rollSpeed = horizontalSpeed * RANGE_GROUND.rollRetention;
  const rollDuration = rollSpeed / RANGE_GROUND.deceleration;
  const totalDistance = RANGE_LIMITS.maxTotalDistance * fraction;
  const landing = pointAt(totalDistance);
  return {...normalized, launchSpeed, carry, carryDuration, firstLanding: pointAt(carry), totalDistance,
    duration: time + rollDuration, landing, bounces, rollStartTime: time, rollDuration,
    rollStartDistance: distance, rollSpeed, score: normalized.valid ? scoreLanding(landing) : miss()};
}

/** Analytic absolute-time sampling. Impact impulses lose energy, then turf
 * friction slows the ball to rest; frame rate never enters the calculation. */
export function sampleFlight(shot: RangeShot, elapsedSeconds: number): RangeFlight {
  if (!shot.valid || shot.duration <= 0) return {x: 0, y: 0, z: 0, distance: 0, progress: 1, phase: 'settled', landed: true};
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  const progress = clamp(elapsed / shot.duration, 0, 1);
  if (progress === 1) return {...shot.landing, z: 0, distance: shot.totalDistance, progress: 1, phase: 'settled', landed: true};
  let distance: number, z = 0, phase: RangeFlight['phase'];
  if (elapsed < shot.carryDuration) {
    phase = 'flight';
    const fraction = elapsed / shot.carryDuration;
    const apex = shot.carry * Math.tan(loft) / 4;
    distance = shot.carry * fraction;
    z = 4 * apex * fraction * (1 - fraction);
  } else {
    const bounce = shot.bounces.find(segment => elapsed < segment.startTime + segment.duration);
    if (bounce) {
      phase = 'bounce';
      const fraction = clamp((elapsed - bounce.startTime) / bounce.duration, 0, 1);
      distance = bounce.startDistance + bounce.distance * fraction;
      z = 4 * bounce.height * fraction * (1 - fraction);
    } else {
      phase = 'roll';
      const time = clamp(elapsed - shot.rollStartTime, 0, shot.rollDuration);
      distance = shot.rollStartDistance + shot.rollSpeed * time - .5 * RANGE_GROUND.deceleration * time * time;
    }
  }
  const fraction = clamp(distance / shot.totalDistance, 0, 1);
  return {x: shot.landing.x * fraction, y: shot.landing.y * fraction, z, distance, progress, phase, landed: false};
}
