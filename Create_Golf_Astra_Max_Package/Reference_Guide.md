# Create Golf visual reference guide

Four actual screenshots were downloaded from official sources and opened for visual inspection on 22 September 2026. They are reference material, not original Create Golf art. Preserve their attribution and keep them out of shipped game assets.

The target is an original, bright, angled tabletop miniature-golf game. Use each image for the specific role below. The source notes do not mandate these games or this art style; the selection supplies the visual constraints a coding agent would otherwise have to guess.

| File | Source game and owner | Use in the build | Dimensions |
| --- | --- | --- | --- |
| `01_Golf_Peaks_Course_Readability.png` | Golf Peaks — Afterburn | Elevated course composition, separated surface types, legible board silhouette, ball/cup relationship | 1920 x 1080 |
| `02_Golf_Peaks_Mobile_Clarity.png` | Golf Peaks — Afterburn | Portrait readability and a simple first interaction | 1080 x 1920 |
| `03_Mario_Maker_Editor_Layout.jpg` | Super Mario Maker 2 — Nintendo | Visible parts tray, grid, direct object manipulation, contextual controls, quick playtest | 950 x 543 |
| `04_Golf_With_Your_Friends_Materials.jpg` | Golf With Your Friends — Blacklight Interactive and Team17 | Substantial rails, readable putting material, dimensional toy props, playful theme identity | 1920 x 1080 |

## What to carry over

The Golf Peaks landscape screenshot shows a compact elevated course against a quiet background, with clear surface boundaries and an obvious flag. Use its composition and visual hierarchy. Its terrain heights and card-driven puzzle rules are not part of the chosen putting implementation.

The Golf Peaks portrait screenshot demonstrates a very legible ball, cup, and touch instruction. The Create Golf board should occupy more of the usable screen than this sparse tutorial example, with a thumb-reachable power/aim interface replacing the cards.

The Nintendo screenshot shows an editor with parts immediately available above the canvas, a placement grid, side controls, and a conspicuous Play action. Use those functional principles with original golf objects and a simplified mobile layout. It is an editor interaction reference, not a direction to recreate Nintendo characters, icons, or platforming.

The Golf With Your Friends screenshot shows material contrast between the green and rails plus a large playful theme prop. It also contains a dark underwater setting, a low close camera, and a vertical loop. Those aspects are outside this MVP's bright, overhead, single-plane target. The screenshot supports material and theme decisions; it should not override the camera or physics contract.

## Original sources and image files

### Golf Peaks

Official developer press kit: [Afterburn Golf Peaks press kit](https://afterburn.games/press/sheet.php?p=golf_peaks)

Official game page: [Golf Peaks](https://afterburn.games/golf/)

Landscape screenshot: [Original image 4](https://afterburn.games/press/golf_peaks/images/4.png)

Portrait screenshot: [Original image 1](https://afterburn.games/press/golf_peaks/images/1.png)

The downloaded files preserve the original image bytes. No generated replacements, crops, or paint-overs were used.

### Super Mario Maker 2

Official source page: [Nintendo Australia Super Mario Maker 2](https://www.nintendo.com/au/games/nintendo-switch/super-mario-maker-2/)

Supporting official description: [Nintendo UK Super Mario Maker 2](https://www.nintendo.com/en-gb/Games/Nintendo-Switch-games/Super-Mario-Maker-2-1514009.html)

Screenshot: [Nintendo editor image](https://assets.nintendo.eu/image/upload/v1621488626/NAL/Migration/SuperMarioMaker2/SuperMarioMaker2_IdeasToLife_scr_02_image950w.jpg)

The image URL was extracted from Nintendo's official Australian game page. The image depicts the Super Mario 3D World-style Course Maker interface.

### Golf With Your Friends

Official publisher/developer store page: [Golf With Your Friends on Steam](https://store.steampowered.com/app/431240/Golf_With_Your_Friends/)

Screenshot: [Original Steam store screenshot](https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/431240/ss_db651179701c4c78f89448506f6fe177585d28a7.1920x1080.jpg?t=1789740480)

The exact image URL came from Steam's app-details data for the official store listing. The included image depicts an underwater themed course with wooden rails and a large octopus prop.

## Technical source notes

- [Three.js OrthographicCamera documentation](https://threejs.org/docs/pages/OrthographicCamera.html) supports the selected orthographic presentation approach.
- [Rapier determinism documentation](https://rapier.rs/docs/user_guides/javascript/determinism/) describes deterministic simulation requirements.
- [Rapier JavaScript changelog](https://github.com/dimforge/rapier.js/blob/master/CHANGELOG.md) records package-flavor changes relevant to determinism. The old JavaScript repository is archived and directs development to the main repository.
- [Rapier TypeScript source in the main repository](https://github.com/dimforge/rapier/tree/master/typescript) is a starting point for current package discovery.

The build prompt deliberately requires checking the currently supported deterministic distribution and pinning the same build for browser and server. Package choice and real cross-runtime replay tests matter more than assuming a library name guarantees identical outcomes.

## Suggested image inspection order

Inspect the landscape Golf Peaks image, then its portrait example, then the editor, and finally the Golf With Your Friends material reference. Write a short visual contract before building. Keep the playable board, visible putting feedback, and convenient creator tools central to the finished screenshots.
