import {describe, expect, it} from 'vitest';
import {starterHole} from '@infini-golf/content';
import {CATALOG_VERSION, LEGACY_CATALOG_VERSION, LEGACY_PHYSICS_VERSION, PART_IDS, PHYSICS_VERSION, validateHole, type HoleSnapshot, type Profile} from '@infini-golf/shared';
import {authorWarnings, contentKey, makeBoard, partElevation, pushHistory, readImport, redoHistory, removeObject, resizeBoard, stamp, undoHistory, upgradeForEditing, type History} from '../apps/web/src/editor-model';

const profile: Profile = {id: 'remixer', name: 'New builder', isGuest: true, role: 'player', xp: 0, coins: 0, level: 1, entitlements: ['tee','cup','rail','fairway'].map(partId => ({partId: partId as typeof PART_IDS[number], source: 'Tutorial', acquiredAt: '2026-09-22'})), cosmetics: [], equipped: {}, editions: [], firstClears: []};

describe('builder recovery and authoring boundaries', () => {
  it('keeps 50 real editing commands and a new branch discards redo', () => {
    let history: History = {past: [], present: starterHole(), future: []};
    const original = contentKey(history.present);
    for (let i = 0; i < 60; i++) history = pushHistory(history, {...history.present, title: `Course ${i}`});
    for (let i = 0; i < 50; i++) history = undoHistory(history);
    expect(history.present.title).toBe('Course 9');
    expect(contentKey(history.present)).not.toBe(original);
    expect(history.future).toHaveLength(50);
    history = redoHistory(history);
    expect(history.present.title).toBe('Course 10');
    history = pushHistory(history, {...history.present, title: 'A different idea'});
    expect(redoHistory(history).present.title).toBe('A different idea');
    expect(history.future).toHaveLength(0);
  });

  it('paints one canonical cell and moves the existing tee without introducing duplicates', () => {
    let hole = starterHole();
    hole = stamp(hole, 'sand', 3.4, 3.7, 'unused');
    hole = stamp(hole, 'ice', 3.8, 3.1, 'unused');
    hole = stamp(hole, 'tee', 4.36, 3.57, 'unused');
    expect(hole.surfaces.filter(s => s.x === 3 && s.y === 3)).toEqual([{x: 3, y: 3, kind: 'ice'}]);
    expect(hole.objects.filter(p => p.partId === 'tee')).toHaveLength(1);
    expect(hole.objects.find(p => p.partId === 'tee')).toMatchObject({x: 4.25, y: 3.5});
    expect(removeObject(hole, hole.objects.find(p => p.partId === 'tee')!.id)).toEqual(hole);
  });

  it('links a placed portal pair and invalidates the surviving exit when one is erased', () => {
    let hole = stamp(starterHole(), 'portal', 4.5, 4.5, 'portal-a');
    expect(validateHole(hole).errors).toContain('This portal needs a linked exit.');
    hole = stamp(hole, 'portal', 5.5, 5.5, 'portal-b');
    expect(validateHole(hole).errors).toEqual([]);
    expect(hole.objects.find(p => p.id === 'portal-a')?.config.linkId).toBe('portal-b');
    hole = removeObject(hole, 'portal-b');
    expect(validateHole(hole).errors).toContain('This portal needs a linked exit.');
  });

  it('preserves imported attribution and unowned edition evidence without granting it', () => {
    const source = stamp(starterHole(), 'bumper', 4.5, 5.5, 'shiny');
    source.creatorName = 'Original maker'; source.id = 'original-hole'; source.version = 3;
    source.objects.find(p => p.id === 'shiny')!.editionId = 'somebody-elses-serial';
    const before = JSON.stringify(profile);
    const imported = readImport(JSON.stringify(source), profile, 'new-id');
    expect(imported.source).toEqual({holeId: 'original-hole', version: 3, creatorName: 'Original maker'});
    expect(imported.creatorId).toBe('remixer');
    expect(imported.rewardPartIds).toEqual([]);
    expect(imported.objects.find(p => p.id === 'shiny')?.editionId).toBe('somebody-elses-serial');
    expect(validateHole(imported, profile.entitlements.map(p => p.partId), []).errors).toContain('Replace the limited edition with a part you own.');
    expect(JSON.stringify(profile)).toBe(before);
  });

  it('rejects oversized, malformed, duplicate-cell and incompatible course files before scene creation', () => {
    expect(() => readImport(' '.repeat(512001), profile, 'new')).toThrow('512 KB');
    expect(() => readImport('{bad}', profile, 'new')).toThrow('valid JSON');
    const source = starterHole(); source.surfaces.push({...source.surfaces[0]});
    expect(() => readImport(JSON.stringify(source), profile, 'new')).toThrow('floor cell occurs twice');
    expect(() => readImport(JSON.stringify({...starterHole(), schemaVersion: 999}), profile, 'new')).toThrow();
  });

  it('creates bounded valid presets at both dimension extremes with only explicit rails', () => {
    for (const n of [6, 12, 24, 64]) for (const shape of ['closed', 'open', 'elbow'] as const) {
      const hole = makeBoard(starterHole(), n, n, shape);
      expect(validateHole(hole).errors, `${shape} ${n}`).toEqual([]);
      expect(hole.surfaces.length).toBeLessThanOrEqual(4096);
      expect(hole.objects.every(p => !p.config.length || p.config.length <= 8)).toBe(true);
      expect(hole.objects.some(p => p.partId === 'rail')).toBe(shape === 'closed');
      expect(authorWarnings(hole)).toEqual([]);
    }
  });

  it('warns about a disconnected floor without mistaking the warning for verified solvability', () => {
    const hole = makeBoard(starterHole(), 12, 12, 'closed');
    hole.surfaces = hole.surfaces.filter(s => s.y !== 6);
    expect(validateHole(hole).errors).toEqual([]);
    expect(authorWarnings(hole)).toContain('No continuous dry-floor route reaches the cup. Check gaps, water, or your portal route.');
  });

  it('grows without replacing terrain or objects and refuses to crop occupied floor or a rotated ramp', () => {
    const original = starterHole(), before = contentKey(original);
    const large = resizeBoard(original, 64, 64);
    expect(large.surfaces).toEqual(original.surfaces); expect(large.objects).toEqual(original.objects);
    expect(contentKey(original)).toBe(before);
    expect(() => resizeBoard(large, 6, 6)).toThrow('layout has been kept');
    const emptySpace = {...large, surfaces: original.surfaces.filter(s => s.x < 6 && s.y < 6), objects: original.objects.filter(p => ['tee','cup'].includes(p.partId)).map(p => ({...p, x: 3, y: 3}))};
    expect(resizeBoard(emptySpace, 6, 6)).toMatchObject({width: 6, height: 6});
    const ramp = stamp(emptySpace, 'ramp', 4.5, 5, 'ramp');
    ramp.objects.find(p => p.id === 'ramp')!.rotation = 90;
    expect(() => resizeBoard(ramp, 6, 6)).toThrow('cut off');
    const history = pushHistory({past: [], present: original, future: []}, large);
    expect(undoHistory(history).present).toEqual(original);
  });

  it('paints a single elevated floor per coordinate and places explicit or floor-following parts', () => {
    let hole = stamp(starterHole(), 'fairway', 4.5, 4.5, 'unused', 2);
    hole = stamp(hole, 'sand', 4.2, 4.8, 'unused', 3.25);
    expect(hole.surfaces.filter(s => s.x === 4 && s.y === 4)).toEqual([{x: 4, y: 4, kind: 'sand', elevation: 3.25}]);
    hole = stamp(hole, 'bumper', 4.5, 4.5, 'follows');
    hole = stamp(hole, 'bumper', 4.5, 4.5, 'fixed', 0);
    expect(partElevation(hole, hole.objects.find(p => p.id === 'follows')!)).toBe(3.25);
    expect(partElevation(hole, hole.objects.find(p => p.id === 'fixed')!)).toBe(0);
    hole = stamp(hole, 'ramp', 5, 4, 'ramp', 2);
    expect(hole.objects.find(p => p.id === 'ramp')).toMatchObject({elevation: 2, config: {length: 3, width: 1.8, rise: 1}});
    expect(validateHole(hole).errors).toEqual([]);
  });

  it('keeps immutable legacy snapshots unchanged when an edited or imported copy adopts new physics', () => {
    const legacy: HoleSnapshot = {...starterHole(), physicsVersion: LEGACY_PHYSICS_VERSION, catalogVersion: LEGACY_CATALOG_VERSION, hash: 'published-proof'};
    const before = JSON.stringify(legacy), upgraded = upgradeForEditing(legacy);
    expect(upgraded).toMatchObject({physicsVersion: PHYSICS_VERSION, catalogVersion: CATALOG_VERSION});
    expect(upgraded.hash).toBeUndefined(); expect(JSON.stringify(legacy)).toBe(before);
    expect(readImport(JSON.stringify(legacy), profile, 'new-copy').physicsVersion).toBe(PHYSICS_VERSION);
    expect(JSON.stringify(legacy)).toBe(before);
  });

  it('shows the actual ramp support height for floor-following objects while keeping the ramp base on its tile', () => {
    let hole = stamp(starterHole(),'fairway',4.5,4.5,'floor',1);
    hole = stamp(hole,'ramp',4.5,4.5,'slope');
    hole.objects.find(p=>p.id==='slope')!.config={length:4,width:2,rise:2};
    hole = stamp(hole,'cup',4.5,4.5,'unused');
    hole = stamp(hole,'rail',5.5,4.5,'railing');
    expect(partElevation(hole,hole.objects.find(p=>p.id==='slope')!)).toBe(1);
    expect(partElevation(hole,hole.objects.find(p=>p.partId==='cup')!)).toBeCloseTo(2);
    expect(partElevation(hole,hole.objects.find(p=>p.id==='railing')!)).toBeCloseTo(2.5);
  });

  it('accepts the full large-board surface and object limits while enforcing the next placement and animated cap', () => {
    const hole = resizeBoard(starterHole(), 64, 64);
    hole.surfaces = Array.from({length: 4096}, (_, i) => ({x: i % 64, y: Math.floor(i / 64), kind: 'fairway' as const, elevation: 2}));
    hole.objects = hole.objects.filter(p => ['tee','cup'].includes(p.partId));
    while (hole.objects.length < 400) hole.objects.push({id: `bumper-${hole.objects.length}`, partId: 'bumper', x: 3.5, y: 3.5, rotation: 0, elevation: 2, config: {}});
    expect(validateHole(hole).errors).toEqual([]);
    expect(readImport(JSON.stringify(hole), profile, 'large-copy').surfaces).toHaveLength(4096);
    expect(stamp(hole, 'bumper', 4, 4, 'too-many')).toBe(hole);
    let animated = starterHole();
    for (let i = 0; i < 12; i++) animated = stamp(animated, 'cat', 4, 4, `cat-${i}`);
    expect(stamp(animated, 'windmill', 5, 5, 'too-many-features')).toBe(animated);
  });
});
