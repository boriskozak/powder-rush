# Cleo & Lila's Powder Rush

Draw a line down a 3 km mountain, then ride it through hoops. TypeScript, Three.js, WebGL 2, no backend.

    npm install
    npm run dev       # play at the printed address
    npm run build     # static site in dist/, runs from any folder on any host

## Where things live
- `src/world` mountain, snow shader, forest, sky. `heightfield.ts` answers "how high is the snow at x, z" with the same maths the GPU draws.
- `src/route` drawing, smoothing, booters, hoops, the dye line. `src/rider` physics, procedural animation, outfits.
- `src/camera/drone.ts` every camera move. `src/fx` tracks and powder. `src/game` loop, scoring. `src/core` quality tiers, input, sound.
- `tools/bake` Python that sculpts the terrain, textures and `assets-src/rider.glb` (packed for the web by `tools/pack.mjs`). Everything is original and procedural.
- `tools/*.mjs` browser tests: `run` (full autopilot runs), `play` (screenshots), `draw` (touch), `close` (rider studio), `lab` (mountain viewfinder). They expect `npx vite --port 5173`.

- `src/game/duo.ts` two-player races, `src/game/rival.ts` the other rider replayed from messages, `src/net` the connection.

## Racing on two iPads
Tap **Race together** on both, allow the camera, and hold the two screens face to face about a foot apart. Each shows a code the other one reads; then they talk straight to each other over WebRTC. No game server, no account, no STUN or TURN, so both need to be on the same Wi-Fi (guest networks often keep devices apart). `src/net/direct.ts` does the pairing.

Where a page host offers its own live room and blocks WebRTC, `src/net/link.ts` uses the room instead. `?link=tabs` races two tabs of one browser.

`tools/pair.mjs` runs the pairing and full races in two separate browsers with stand-in cameras. `tools/duo.mjs` does the same for tabs and rooms.

## Publishing
Every push to `main` builds the game and publishes it with `.github/workflows/pages.yml`. In the repository's Settings, Pages, the source must be "GitHub Actions".

## Milestones
Done: mountain and camera, drawing, riding and scoring, five riders with Supermoves, two-player races. Possible next steps: a terrain park, and more lifelike Cleo and Lila.
