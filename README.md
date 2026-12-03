# The World in One Picture — Thursday 3 December 2026

[![make.fun · news-image-20261203](https://make.fun/badge/news-image-20261203.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

[![rank](https://make.fun/badge/news-image-20261203/Mittominato/news-image-20261203/rank.svg)](https://make.fun/bounty/news-image-20261203/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

[![reward](https://make.fun/badge/news-image-20261203/Mittominato/news-image-20261203/reward.svg)](https://make.fun/bounty/news-image-20261203?utm_source=github&utm_medium=readme&utm_campaign=news-image-20261203)

A program that draws a 1024x1024 newspaper front page summing up the world's
news of Thursday 3 December 2026 — in pure TypeScript, standard library only,
with its own raster canvas, its own 5x7 bitmap font (upper- and lowercase),
its own vector scenes and its own PNG encoder. No network, no clock, no
randomness, no input files: every run writes byte-identical output.

## The day, in one image

| Story | What happened |
|---|---|
| **Lead — Mauritania** | More than 100 feared dead as a migrant boat sinks off the Mauritanian coast; rescuers search the Atlantic. *BBC / NDTV* |
| **Ukraine** | 24 killed as Russian missiles and drones hit Kyiv; the German embassy is damaged. *BBC / CBC* |
| **Chess** | Gukesh draws Game 7 of the World Championship and still trails Sindarov by two points. *India Today / The Hindu* |
| **Space** | NASA grows strawberries, cucumbers and melons in chambers that mimic life on the space station. *The Times of India* |
| **London** | Two people arrested in the UK on suspicion of assisting Iran. *BBC* |
| **India** | Two more AAP MLAs quit and join the BJP ahead of the 2027 Punjab polls. *The Hindu* |
| **Cricket** | India open the first Women's Champions Trophy against England. *The Hindu* |

The footer ticker adds the Los Angeles storm flash floods, the Witkoff-Kushner
briefing to the US Senate on Ukraine peace talks, the deadlocked UN chief race
(Espinosa quits), the Kharge-Shah clash over the delimitation bills, and the
Houthi claim of an attack on a Saudi gas plant.

## How it works

`main.ts` builds a 1024x1024 RGB raster in memory:

- **Canvas** — `fill`, `rect`, `line` (Bresenham), `disc`, `ring`, `tri` and an
  eight-point `burst`, all hand-rolled on a `Uint8Array`.
- **Font** — a hand-designed 5x7 bitmap alphabet covering A-Z, a-z, 0-9 and
  punctuation, with word wrap and centred/paragraph drawing.
- **Scenes** — seven small vector vignettes: a listing boat in a heavy sea,
  a Kyiv skyline under fire, a chessboard mid-match, a greenhouse dome under
  stars, Big Ben with handcuffs, a ballot box between two party flags, and
  stumps with a bat and ball.
- **PNG** — a from-scratch encoder (CRC32 table, IHDR/IDAT/IEND chunks,
  zlib deflate level 9).

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# writes out/entry.png — 1024x1024, under 1 MiB, identical on every run
```

Node 22 or newer. Nothing to install.

## Verification

- Ran from three different working directories (`/tmp`, `/`, the repo dir)
  and with all three output modes (argv path, `$MAKEFUN_OUTPUT_DIR`,
  default `./output`): all four PNGs share one sha256.
- Rendered image inspected visually: masthead and date legible, all seven
  scenes inside their frames, no text overflow, no clipped decks.
