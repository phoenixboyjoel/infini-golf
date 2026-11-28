/** Meadow Range is a standalone arcade driver; it never changes putting physics. */
export const RANGE_SHOTS = 10;
export const RANGE_LIMITS = Object.freeze({
  minAngle: -35,
  maxAngle: 35,
  minPower: 0,
  maxPower: 100,
  maxCarry: 240,
  loftDegrees: 32,
  gravity: 9.81,
});
export const RANGE_BOUNDS = Object.freeze({minX: -145, maxX: 145, minY: 0, maxY: 250});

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
  carry: number;
  duration: number;
  landing: RangePoint;
  score: RangeScore;
}>;
export type RangeFlight = Readonly<{
  x: number;
  y: number;
  z: number;
  progress: number;
  landed: boolean;
}>;

/** Non-overlapping circular targets. Coordinates/radii are meters from the tee. */
export const RANGE_TARGETS: readonly RangeTarget[] = Object.freeze([
  {id: 'clover', name: 'Clover', x: -18, y: 55, radius: 14, basePoints: 20},
  {id: 'daisy', name: 'Daisy', x: 23, y: 90, radius: 16, basePoints: 35},
  {id: 'poppy', name: 'Poppy', x: -30, y: 130, radius: 18, basePoints: 50},
  {id: 'sunflower', name: 'Sunflower', x: 32, y: 170, radius: 20, basePoints: 75},
  {id: 'bluebell', name: 'Bluebell', x: -15, y: 210, radius: 22, basePoints: 100},
].map(target => Object.freeze(target)));

const loft = RANGE_LIMITS.loftDegrees * Math.PI / 180;
const maximumSpeed = Math.sqrt(RANGE_LIMITS.maxCarry * RANGE_LIMITS.gravity / Math.sin(2 * loft));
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
  const duration = 2 * launchSpeed * Math.sin(loft) / RANGE_LIMITS.gravity;
  const bearing = normalized.command.angle * Math.PI / 180;
  const landing = {x: carry * Math.sin(bearing), y: carry * Math.cos(bearing)};
  return {...normalized, launchSpeed, carry, duration, landing, score: normalized.valid ? scoreLanding(landing) : miss()};
}

/** Analytic absolute-time sampling: no frame accumulation, random state, bounce or roll. */
export function sampleFlight(shot: RangeShot, elapsedSeconds: number): RangeFlight {
  if (!shot.valid || shot.duration <= 0) return {x: 0, y: 0, z: 0, progress: 1, landed: true};
  const elapsed = Number.isFinite(elapsedSeconds) ? Math.max(0, elapsedSeconds) : 0;
  const progress = clamp(elapsed / shot.duration, 0, 1);
  if (progress === 1) return {...shot.landing, z: 0, progress: 1, landed: true};
  const verticalSpeed = shot.launchSpeed * Math.sin(loft);
  const apex = verticalSpeed * verticalSpeed / (2 * RANGE_LIMITS.gravity);
  return {x: shot.landing.x * progress, y: shot.landing.y * progress, z: 4 * apex * progress * (1 - progress), progress, landed: false};
}
