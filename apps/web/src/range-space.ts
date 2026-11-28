/** Visual world scale. Scores, stored commands and distances stay in meters. */
export const RANGE_METERS_TO_WORLD = .18;
export const rangeMetersToWorld = (meters:number) => meters * RANGE_METERS_TO_WORLD;
