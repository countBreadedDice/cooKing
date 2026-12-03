# Card visuals (neon style)

Cards are drawn as **neon playing cards**: a dark face, a hue-tinted glow, drifting
particles and flowing lines inside the card, plus hover/click feedback.

The glow **hue is the card's category color** — change the look by editing the
category colors in `data/config.json` (`palette.categories`). The table background
is `palette.special.table_felt` (currently near-black). No image files are needed;
everything is vector + animation.

If you later want photographic/illustrated art instead, wire it into
`makeNeonCard` in `src/main.ts` (e.g. draw a `Sprite` clipped to the card mask).
