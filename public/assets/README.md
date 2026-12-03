# Card art (optional drop-in)

The game renders cards as **vector** playing-card shapes by default. To use
**real card art** instead, drop PNG files here with these exact names — they are
loaded automatically and fall back to the vector art if missing:

- `card-back.png` — the face-down back (used for the secret component)
- `cat-meat.png`
- `cat-seafood.png`
- `cat-vegetable.png`
- `cat-fruit.png`
- `cat-dairy.png`
- `cat-grain_pastry.png`
- `cat-herb_spice.png`
- `cat-sweet.png`

Category emblems are tinted to the category color at runtime, so a single
neutral/white silhouette per category works well. `.jpg` / `.webp` / `.gif`
extensions are also accepted.
