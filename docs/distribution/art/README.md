# Publisher cover artwork

Created 23 September 2026 with the built-in image-generation tool. These are original promotional illustrations, not gameplay screenshots. They depict existing miniature-golf features: a cup and ball, windmill and sleeping cat. No third-party reference art was supplied.

| Composition | Current export | Publisher requirement |
| --- | --- | --- |
| Landscape | `infini-golf-landscape.png`, 1672×941 | 1920×1080 |
| Portrait | `infini-golf-portrait.png`, 1024×1536 | 800×1200 |
| Square | `infini-golf-square.png`, 1254×1254 | 800×800 |

All three compositions were visually inspected for title spelling, legibility, consistent palette, complete objects, and absence of additional copy/badges/borders. The generator did not honor exact export dimensions. Standard resizing permission was requested; until those final exports exist, these files are **art masters, not submission-ready sizes**. No approval or publisher acceptance is implied.

The owner subsequently approved the illustrations for implementation on the website. Byte-identical copies now live in `apps/web/public/art/`: landscape on the home page and home/Club link previews; portrait in the wide Club sidebar; square in the narrower sidebar and expandable phone artwork. Responsive HTML/CSS preserves the original image files. This website integration does not claim that the outstanding publisher-size exports or publisher review are complete.

[Official CrazyGames cover requirements](https://docs.crazygames.com/requirements/game-covers/), checked 23 September 2026. The game title is the only text. Promotional illustration is permitted; silent landscape and portrait gameplay previews remain separate assets.

## Gameplay video drafts

- [Landscape preview](infini-golf-preview-landscape.mp4):1920×1080,18.52s,510700 bytes.
- [Portrait preview](infini-golf-preview-portrait.mp4):1080×1620,18.52s,502228 bytes.

Both are25fps H.264 with no audio:0.52s cover opening followed by18s of actual UI footage at normal speed. These are video edits; the static image files above retain the generator's original dimensions. Sample frames were inspected; complete owner playback and publisher review remain open. The full portrait recording's later second Bank on It drag did not register; the chosen earlier segment shows valid play, but the export is not proof of a complete passing capture journey. [Video provenance and hashes](../../evidence/portal-video-manifest.json).

## Generation prompts

Landscape: Original polished landscape cover for infini.golf. Cozy stylized 3D clay miniature-golf diorama, cream backdrop, moss-green turf on honey-wood base, ivory ball beside a dark foreground cup and coral flag, cream windmill with coral roof, sleeping ginger cat. Bold friendly lowercase title “infini.golf”, deep forest green with coral “.golf”, upper left. Airy composition, soft afternoon light. Only the game title; no borders, badges, extra logos, watermarks, humans or screenshots. Requested 1920×1080.

Portrait: Use the landscape as the visual reference, preserve world/palette/title, recompose vertically. Title at top, windmill right, cat left, ball and cup in lower foreground. Keep all important objects and title visible. No extra text or decorative frame. Requested 800×1200.

Square: Use the landscape as the visual reference, preserve world/palette/title, recompose square. Title across upper portion, cat at left-middle, windmill at right-middle, ball and cup in foreground, winding wooden border. No extra text or decorative frame. Requested 800×800.
