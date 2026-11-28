# Garden polish browser acceptance

Checked 29 September 2026 (America/Los_Angeles).

## Results

- Initial protected preview `infinigolf-79xibs6o9-joel-zacharys-projects.vercel.app`: 30/30 passed, no skips, retries or unexpected results; 6.8 minutes.
- Refined protected preview `infinigolf-n9ax1839m-joel-zacharys-projects.vercel.app`, deployment `dpl_HAqxorGpPcG7SkRTsmTbfsRkK2mk`: 22/22 affected checks passed, no skips, retries or unexpected results; 3.3 minutes.
- Dock-inset preview `infinigolf-o9uke7b3v-joel-zacharys-projects.vercel.app`: 4/4 affected checks passed; 30.6 seconds. Review of the captured rectangles identified a remaining 15.6px cup-cue overlap with the camera dock, subsequently corrected.
- Accepted overlay preview `infinigolf-6vw9dkqbm-joel-zacharys-projects.vercel.app`, deployment `dpl_Ggbtkcb1nVftxHxWmuoyiP6dMq3N`: 4/4 affected checks passed, no skips, retries or unexpected results; 27.9 seconds. Both engines' live cup-feedback screenshots were reviewed after this run.
- The [acceptance ledger](garden-polish-acceptance-ledger.json) records 32 distinct Chromium/WebKit journeys using their latest executed result. This is 60 acceptance executions, not 60 distinct tests.
- The one-case read-only windmill camera diagnostic is archived separately under `garden-polish-diagnostics/`; its bytes were verified unchanged when moved. It is excluded from the acceptance ledger.

The four creator journeys exercise all twelve real thumbnails, numeric negative-coordinate entry, snapped preview consistency, pointer placement, Escape, erase/undo/redo, move/rotation/duplication, persistence and reopening. New checks cover controls beside the board and outside a bounded gallery, 320×280 image ratio, touch-enabled 360px quarter-tile nudge controls with 44px targets, Undo, explicit return-to-course canvas focus, and automatic local selected-scenery recovery before manual reselection. Existing server draft reopening remains separately covered.

The final focused run also verifies waterfall visibility in both renderers with normal/reduced motion, windmill clear/unlock and version preservation, graphics fallback, GPU context-loss recovery, standalone Canvas practice, and a real fast cup crossing while the wrapped recovery notice is displayed. Bounding rectangles confirm separation between cup feedback, notice, and play footer.

## Visual review

- The active scenery placement card fits directly beneath the 360px course, before the gallery. Move controls are clear, readable and separated. Both engines restored the decoration selection and exact position after reload.
- Windmill paired sails are visible from both front and rear, with improved default-view legibility. [Front](garden-polish-images/final-chromium-garden-polish-final-windmill-close-0.png) and [rear](garden-polish-images/final-chromium-garden-polish-final-windmill-close-180.png) images were captured using actual camera controls, followed by the same verified clear.
- Waterfall architecture and animated current remain visible in WebGL and Canvas.
- The compatibility notice clears Share/Pause/Restart and the creator credit. The actual cup-skip feedback clears the measured notice height.
- The earlier mobile camera-dock overlap is resolved. Both notice and cup cue now share the left safe column while retaining the measured vertical spacing. The final case checks every pair of visible overlay rectangles: caption, notice, cup cue, camera dock, credit and footer controls. It also checks that the cue stays within the host and below the caption. Recorded gaps are 12px to the camera dock and at least 8px between cue and notice.
- [Chromium active feedback](garden-polish-images/overlay-chromium-garden-polish-mobile-active-cup-feedback.png) and [WebKit active feedback](garden-polish-images/overlay-webkit-garden-polish-mobile-active-cup-feedback.png) are readable, unclipped and separated. The [mobile windmill](garden-polish-images/overlay-chromium-windmill-relaxed-route-mobile-canvas.png) also retains clear camera controls and footer. No remaining visual blocker was found in these reviewed states.

## Evidence and limits

[Initial report](garden-polish-initial-browser-results.json), [refined report](garden-polish-final-browser-results.json), [dock report](garden-polish-dock-browser-results.json), and [accepted overlay report](garden-polish-overlay-browser-results.json) preserve every run. Screenshot indexes include the [initial](garden-polish-browser-summary.json), [refined](garden-polish-final-browser-summary.json), [dock](garden-polish-dock-browser-summary.json), and [accepted overlay](garden-polish-overlay-browser-summary.json) captures. Each round has separate image filenames. No failing run was discarded; all four batches passed first time. Visual review found issues beyond the initial assertions; later assertions cover those exact gaps.

These checks used isolated protected previews, fresh guest identities and Chromium/WebKit automation. They do not certify physical phones, Firefox, assistive technology, sustained load, subjective enjoyment, or a production deployment. Local gameplay databases were not reset or modified. No publisher submission was made.
