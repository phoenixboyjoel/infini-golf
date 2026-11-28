import {describe, expect, it, vi} from 'vitest';
import {createCameraDrag} from '../apps/web/src/camera-drag';

function setup(angle = 0) {
  let rotation = angle, blocked = false;
  const surface = {dataset: {}, setPointerCapture: vi.fn(), hasPointerCapture: () => true, releasePointerCapture: vi.fn()} as unknown as HTMLElement;
  const start = vi.fn(), commit = vi.fn();
  const drag = createCameraDrag({surface: () => surface, angle: () => rotation, blocked: () => blocked, start, rotate: value => {rotation = value;}, commit});
  const event = (x: number, buttons = 2, button = 2) => ({pointerId: 7, pointerType: 'mouse', clientX: x, buttons, button, preventDefault: vi.fn()});
  return {drag, surface, start, commit, event, angle: () => rotation, block: () => {blocked = true;}};
}

describe('camera drag input isolation', () => {
  it('rotates continuously across zero and commits only on release', () => {
    const s = setup(350); s.drag.down(s.event(20)); s.drag.move(s.event(120));
    expect(s.angle()).toBe(30); expect(s.commit).not.toHaveBeenCalled();
    s.drag.up(s.event(120, 0)); expect(s.commit).toHaveBeenCalledExactlyOnceWith(30);
    expect(s.surface.dataset.rotating).toBe('false'); expect(s.drag.active).toBe(false);
  });
  it('leaves primary, touch and blocked gestures to their existing handlers', () => {
    const s = setup(); expect(s.drag.down(s.event(0, 1, 0))).toBe(false);
    expect(s.drag.down({...s.event(0), pointerType: 'touch'})).toBe(false);
    s.block(); expect(s.drag.down(s.event(0))).toBe(false); expect(s.start).not.toHaveBeenCalled();
  });
  it('takes over a left/right chord delivered as pointermove and consumes both release orders', () => {
    for (const released of [1, 2]) {
      const s = setup(); expect(s.drag.move(s.event(50, 3), true)).toBe(true);
      expect(s.start).toHaveBeenCalledOnce(); s.drag.move(s.event(150, 3));
      expect(s.drag.move(s.event(150, released))).toBe(true);
      expect(s.drag.up(s.event(150, 0))).toBe(true);
      expect(s.commit).toHaveBeenCalledExactlyOnceWith(40);
    }
  });
  it('does not hijack a button held outside the course or an unrelated pointer', () => {
    const s = setup(); expect(s.drag.move(s.event(50))).toBe(false);
    s.drag.down(s.event(50)); expect(s.drag.up({...s.event(50), pointerId: 8})).toBe(false);
    s.drag.lost(8); expect(s.drag.active).toBe(true);
    s.drag.lost(7); expect(s.drag.active).toBe(false); expect(s.commit).toHaveBeenCalledOnce();
  });
  it('keeps the turned view on interruption without firing another completion on late release', () => {
    const s = setup(); s.drag.down(s.event(100)); s.drag.move(s.event(0)); s.drag.cancel();
    expect(s.commit).toHaveBeenCalledExactlyOnceWith(320);
    expect(s.drag.up(s.event(0, 0))).toBe(false); expect(s.commit).toHaveBeenCalledOnce();
  });
  it('lets an external camera button replace a drag without overwriting its new angle', () => {
    const s = setup(); s.drag.down(s.event(100)); s.drag.move(s.event(0)); s.drag.cancel(false);
    expect(s.commit).not.toHaveBeenCalled(); expect(s.drag.active).toBe(false);
  });
});
