# Editor placement

The builder uses **pick → preview → place → drag**. This document describes the current workflow and supersedes the earlier “pending acceptance” placement notes in `EDITOR_QA.md`.

## Place and adjust a part

1. Choose an owned part from **Parts**. Search, categories and collection filters help find it. The canvas scrolls into view and the current-tool strip names the part being placed. Locked parts show their unlock route.
2. Position the translucent preview on the green. Its mesh, footprint and orientation follow the pointer; objects snap to quarter tiles. Green means the proposed placement is allowed. Red means it will not commit, and the tool strip explains why. Rotate the preview with its button or **R**, in 45° steps.
3. Click, tap, or release to place. The new object becomes selected and the tool returns to Select. Another click therefore does not stamp an extra copy.
4. Drag any existing object directly to move it. The snapped preview shows the proposed destination; releasing on a valid location commits one move. An invalid drop keeps the original position.
5. Use **Rotate**, **Duplicate**, **Delete**, and **Undo** beside the selected object. Duplicate starts a copy preview; it does not change the course until that copy is placed. The original stays in place. A hole keeps one tee and one cup, so these can be moved but cannot be duplicated or deleted.

**Done** or **Escape** leaves the active tool. Escape also discards an unfinished drag or brush stroke. Pointer cancellation, loss of focus, and adding a second touch cancel the pending gesture before it commits, allowing a pinch without an accidental first stamp.

## Paint terrain

Choose a ground material and set **Build height**, then drag across the board. The brush fills crossed cells, including cells between fast pointer samples. Releasing commits the complete stroke as **one Undo operation**; Redo restores it. The brush remains active for another stroke.

**Erase** drags across floor cells or removes an obstacle with a tap. A floor stroke that would remove the last remaining floor square is rejected as a whole. Terrain uses one floor height per cell, from 0 to 8; painting replaces that cell’s material and height. Ramps connect levels. Overlapping stacked floors are not supported.

## Precision and navigation

Fine-tuning fields stay collapsed during direct canvas work. Open **Fine tune position & options** for exact coordinates, elevation and part-specific settings. Selecting from **Objects**, or using **Place without the canvas**, opens these controls automatically. The object list and numeric controls provide alternatives to dragging.

| Action | Keyboard / pointer |
| --- | --- |
| Rotate preview or selection | R |
| Duplicate selection | Ctrl/Cmd+D |
| Delete selection | Delete or Backspace |
| Nudge selection | Arrow keys, ¼ tile per press |
| Undo | Ctrl/Cmd+Z |
| Redo | Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y |
| Finish or cancel tool | Escape |
| Pan | Shift-drag, middle-button drag, or WASD |
| Zoom | Mouse wheel or pinch |
| Find tee | Home or Find tee button |

Editing shortcuts do not intercept typing in form fields. History retains the latest 50 edits. Title changes and save acknowledgements do not rebuild the canvas or interrupt a placement gesture. Top view can make alignment easier.

## Validation and limits

The preview checks board bounds, whole-part footprint, required dry floor, near-identical object centers, ramp height and object limits. It is not a full collision or playability proof: intentional overlaps are possible, and numeric adjustments still require course validation. Boards support up to 64 × 64 cells and 400 objects, with separate caps of 12 moving rails and 12 cats/windmills/loops combined. Shrinking a board cannot silently cut off existing terrain or parts.

Owned styles and editions, draft saves and recovery, and verified publication remain part of the existing editor flow. A geometry edit invalidates the previous clear; **Test** and complete the exact saved draft before publishing. Previously published versions remain immutable.

Returning from a playtest restores the selected object with the **Select** tool active. It does not reactivate the part originally supplied by “Build with this.” Open Fine tune when continuing numeric edits.

## Verification

- Focused model, geometry and rendering checks: **23 passed** across `editor-placement.test.ts`, `editor-domain.test.ts`, `editor-geometry.test.ts`, and `sim-render-contracts.test.ts`.
- Integrated `tests/e2e/editor-placement.spec.ts`: **Chromium 3 passed; WebKit 2 passed, 1 intentionally skipped**. Actual UI journeys cover preview rotation without mutation, placement, direct dragging, staged duplication, delete/Undo, invalid placement, whole-stroke Undo/Redo, and Escape cancellation. Chromium also verifies native multi-touch pinch cancellation at 360 × 800 through CDP.
- Both integrated narrow-viewport acceptance checks passed.

The WebKit skip is the native multi-touch case because its dispatch uses Chromium CDP. These are desktop browser and emulated-touch checks, not physical iOS/Android, screen-reader, or maximum-board GPU performance verification. No browser suites or builds were rerun for this documentation update.

## Follow-up fixes — browser verification pending

Undo and Redo now end a pending placement, clear stale selection/preview instructions, and synchronize the board-size fields. A keyboard duplicate reads the latest selected part, including rotations made after selection. Draft loading/import and the publish dialog disable underlying editor controls; importing starts a separate history so Undo cannot silently replace the imported draft with the previous course. Back can use a confirmed server save when browser recovery is unavailable. Offline feedback no longer promises that browser storage succeeded.

The focused model checks passed **16/16** (`editor-domain.test.ts` and `editor-placement.test.ts`). The browser suite now adds regression assertions for the observed Undo message, keyboard rotation/duplication, leaving a saved draft with denied browser storage, and importing a separate draft. These new assertions have **not yet run** against an integrated build; the previous passing browser totals above describe the earlier suite.
