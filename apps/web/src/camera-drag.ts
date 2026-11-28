type Pointer = Pick<PointerEvent, 'pointerId' | 'pointerType' | 'button' | 'buttons' | 'clientX' | 'preventDefault'>;
type Options = {
  surface: () => HTMLElement;
  blocked: () => boolean;
  angle: () => number;
  start: () => void;
  rotate: (degrees: number) => void;
  commit: (degrees: number) => void;
};

/** Keep secondary-button gestures separate from putting and builder edits. */
export function createCameraDrag(options: Options) {
  let drag: {id: number; x: number; angle: number; current: number; turning: boolean} | undefined;
  const capture = (id: number, release = false) => {
    try {
      const surface = options.surface();
      if (release) { if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id); }
      else surface.setPointerCapture(id);
    } catch { /* The pointer may have left the window or drawing surface. */ }
  };
  const mark = (active: boolean) => { options.surface().dataset.rotating = String(active); };
  function stop(commit = true) {
    const previous = drag;
    drag = undefined;
    mark(false);
    if (!previous) return;
    if (commit && previous.turning) options.commit(previous.current);
    capture(previous.id, true);
  }
  function down(event: Pointer) {
    if (event.pointerType !== 'mouse' || event.button !== 2 || options.blocked()) return false;
    event.preventDefault();
    options.start();
    const angle = options.angle();
    drag = {id: event.pointerId, x: event.clientX, angle, current: angle, turning: true};
    capture(event.pointerId);
    mark(true);
    return true;
  }
  function move(event: Pointer, existingPointer = false) {
    // Pointer Events reports a second mouse button as a move, not another down.
    if (!drag && existingPointer && event.pointerType === 'mouse' && (event.buttons & 2)) {
      down({pointerId: event.pointerId, pointerType: event.pointerType, clientX: event.clientX, buttons: event.buttons, button: 2, preventDefault: () => event.preventDefault()});
    }
    if (!drag || drag.id !== event.pointerId) return false;
    event.preventDefault();
    if (options.blocked()) { stop(); return true; }
    if (!(event.buttons & 2)) {
      if (drag.turning) { drag.turning = false; mark(false); options.commit(drag.current); }
      // Consume the rest of a left/right chord so its release cannot putt/place.
      if (!event.buttons) stop();
      return true;
    }
    if (!drag.turning) {
      drag.x = event.clientX; drag.angle = drag.current; drag.turning = true; mark(true);
    }
    drag.current = ((drag.angle + (event.clientX - drag.x) * .4) % 360 + 360) % 360;
    options.rotate(drag.current);
    return true;
  }
  return {
    down, move,
    up(event: Pointer) { if (!drag || drag.id !== event.pointerId) return false; event.preventDefault(); stop(); return true; },
    lost(id: number) { if (drag?.id === id) stop(); },
    cancel: stop,
    get active() { return !!drag; },
  };
}
