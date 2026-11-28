# CrazyGames listing candidate — not submitted

Prepared 23 September 2026. This copy is for the standalone practice edition, not the full website. Confirm the final feature set and developer-portal fields before using it. No traction, revenue or approval claims are included.

| Field | Candidate |
| --- | --- |
| Display name | infini.golf |
| Edition descriptor | Practice edition |
| Developer | Phoenix Feather Studios |
| Technology | HTML5 / TypeScript / Three.js; deterministic miniature-golf simulation with a Canvas2D compatibility renderer |
| Primary genre | Sports / Mini Golf — confirm available portal categories |
| Secondary descriptors | Casual, precision, physics, single player — candidate tags, not confirmed portal taxonomy |
| Language | English |
| Monetization | None for Basic Launch |
| Accounts | None in this edition |
| Saving | Local best scores and progression on this browser; no cross-device or main-site account sync |
| Online interaction | None: no chat, public creation, rankings or friend invitations |
| Target controls | Mouse or touch drag; optional angle/power controls; camera rotate, pan and zoom |
| Target presentation | Responsive landscape iframe; ten documented DPR1 viewport sizes and 360×800 portrait passed Chromium/WebKit checks in a synthetic iframe. Actual publisher wrapper and physical devices remain unverified. |
| Upload candidate | [Infini-Golf-Portal-Practice.zip](Q:/Projects/Infini-Golf-Portal-Practice.zip) — 9 files; 1,180,449 compressed bytes / 3,313,208 uncompressed bytes, including third-party notices |
| Package SHA-256 | `d01eaa806f5d418d7d094d6667c49205826b4b2ade5167f8083c05b9031e5fff` — [per-file manifest](../evidence/portal-package-manifest.json) |
| External play URL | Do not paste the current homepage or existing embed as the ready candidate |

Development acceptance now includes the actual nine-file ZIP served independently under a nested path, with every served hash matching and no API. The functional ledger records31 passes/3 capability skips, plus four installed Chrome/Edge smoke passes and two touch-numeric passes in separate supplements. Firefox failed to launch before any game execution. These are development checks, not publisher approval or official portal-preview testing. See the [remaining gates and retained initial failures](ACCEPTANCE_GATES.md) and [artifact proof](../evidence/portal-standalone-artifact-proof.json) before submission.

## Short description

Small greens, playful obstacles, and one more putt. Find your line, judge the power, and chase a better score in infini.golf.

## Description

Take a little break on a miniature green. Pull back from the ball to aim, then release to putt. Bank around corners, read the turf, and work your way through 23 handcrafted holes.

Each course brings a new detail to explore, from moving obstacles to raised paths and a cat with its own ideas. Rotate the camera for a clearer view, experiment with a gentler shot, and come back to improve your personal best.

This practice edition saves completed holes and best scores in this browser when storage is available. It does not connect to an account or online leaderboard.

## Controls

- Mouse or touch: press the ball, pull back, and release to putt. A longer pull adds power.
- Cancel: use Cancel shot, release over the cancel area, or press Escape while aiming.
- Camera: use Rotate view left/right and Top-down view. Drag empty green to pan; scroll or pinch to zoom.
- Aim controls: enter an angle and power, then select Shoot.
- Use Restart, then Restart green, to begin the current green again. After a clear, select Next green.

Confirm these labels against the final build. Do not mention Meadow Range, creation, publication, multiplayer, Daily competition, branded prizes or verified account rewards in this edition's copy; those are outside this standalone putting candidate.

## Reviewer note candidate

“This is a self-contained practice edition of infini.golf. It includes only developer-authored, non-sponsored courses. There are no account forms, public user content, external links, payments, advertisements or API dependencies. Personal bests and hole progression are stored locally with a readable fallback if storage is denied. The SDK is not integrated in this Basic Launch candidate. The submitted artifact and supported devices are described in the attached QA manifest.”

Use that paragraph only after the artifact/network gates confirm every claim. Replace the last sentence with the exact tested artifact and devices; do not imply portal approval.

## Submission art status

The official requirements specify three cover sizes: landscape 1920×1080, portrait 800×1200 and square 800×800. Use consistent original golf artwork, title only, without borders, store badges or promotional text. Preview videos need landscape and portrait versions, 15–20 seconds maximum and ≤50 MB, no sound or fast-forwarding; avoid black bars, default pointer, and promotional overlays. Start with the static cover. [Official cover/video requirements, checked 23 September 2026](https://docs.crazygames.com/requirements/game-covers/)

Three original matching compositions now exist: cream-and-green miniature course, ivory ball and cup, coral flag, windmill and sleeping cat. The generator returned1672×941,1024×1536 and1254×1254; these are art masters, not the required exact exports. Standard-resizer permission was requested and remains unanswered. [Masters, prompts and sizing notes](art/README.md).

Two silent18.52-second MP4 drafts use a short cover opening and actual normal-speed game footage:1920×1080 landscape and1080×1620 portrait, each under0.52MB. Sample frames were inspected, not complete human playback. The landscape capture completed both opening greens; the full portrait journey later failed an input-timing assertion, while its selected earlier footage contains valid play. Exact trims and provenance: [video manifest](../evidence/portal-video-manifest.json). Final owner review and publisher asset validation remain open. CrazyGames is signed out; no upload or terms acceptance occurred.
