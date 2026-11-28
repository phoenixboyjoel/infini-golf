# Meadow Range: raised view and longer visual spacing

The default tee camera is slightly higher: its pitch rises from approximately 10.8° to 15.1°. It still looks down the range from behind the ball. The meadow, target positions, airborne trajectories and roll distances now use 0.18 world units per meter instead of 0.1, so their visual spacing is 1.8× larger while the tee, ball and scenery objects keep their sizes.

Six painted radial markers indicate 50/100/150/200/250/300 m from the tee. WebGL and Canvas share the same positions and vector lettering. Larger ground spacing, smaller distant scenery and a longer camera journey give drives a stronger sense of distance. Follow height and framing were adjusted for the larger airborne arc; overview bounds, panning, aiming guides, target hit testing and old shot markers use the same coordinate mapping. Visual review enlarged the warm cream lettering while keeping the distance arcs subtle and beneath target paint.

This is a presentation refinement. The actual range model still carries up to 300 m and rolls to 335 m; its target/scoring geometry in meters and version 2 save format are unchanged. Existing baskets and bests retain their scores. No extra migration or fresh basket is needed. Both putting physics versions, server code, rewards and standalone edition remain unchanged.

## Verification

Build/typecheck and 42 focused cases cover camera framing across all rotations and extreme drives, turf/marker alignment, both range models and saved records. The final paint refinement also passed the six world cases and typecheck. The initial camera run caught five rotated-camera cases with the larger airborne arc approaching the top of the screen; following the ball's height more closely repaired them. Initial failure and successful results are retained.

The browser reports, final visual captures, manifest, production smoke and exact deployment are recorded in `evidence/range-distance-*` and BUILD_STATE.md. Browser journeys exercise real pulls, desktop and 360 px cameras, pause/reload, scoring after roll, target selection, Canvas fallback, touch cancellation and existing-record preservation. Earlier release evidence remains separate.

Physical phones, assistive technology, frame-rate benchmarks and the user's subjective preference remain unverified. Backend/cloud workflows were not repeated because their code and data contracts are unchanged.
