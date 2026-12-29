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

- `src/game/duo.ts` two-player races, `src/game/rival.ts` the other rider replayed from messages, `src/net/link.ts` the connection. Hosted on claude.ai it uses the page's live room (declare the `room` capability). Direct WebRTC is blocked there; on another host, add a WebRTC `Link` beside the two in `link.ts`. Try it locally in two tabs with `?link=tabs`; `tools/duo.mjs` runs a full race.

## Milestones
1. Mountain and camera: done. 2. Route drawing: done. 3. Riding, hoops, scoring: first playable. Next: see the project thread.
