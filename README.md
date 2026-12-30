<p align="center"><a href="https://boriskozak.github.io/powder-rush/"><img src="docs/splash.jpg" alt="Cleo &amp; Lila's Powder Rush: Boris, Lila, Cleo, Hillary, George, Ruby and Mo flying down the mountain on snowboards"></a></p>

<h1 align="center">Cleo &amp; Lila's Powder Rush</h1>

<p align="center"><b>Draw a line down a mountain. Then ride it.</b><br>
Cleo, Lila, Hillary, Boris, three fearless dogs and 3 km of fresh snow, right in your browser.</p>

<h2 align="center"><a href="https://boriskozak.github.io/powder-rush/">▶ Play it now</a></h2>

<p align="center">No download. No account. No ads. iPad, phone or computer.</p>

<p align="center"><img src="docs/supermove.webp" width="720" alt="Cleo throwing a triple backflip over a snowy forest"></p>

## Your line, your mountain
Put a finger on the snow and pull. The drone flies ahead as you draw, all the way to the valley floor. Let go and your line becomes a real run, with jumps shaped into the slope, hoops hung where you'll need them and a stripe of pink dye to chase. Every line is a different ride.

<table>
<tr><td width="50%"><img src="docs/draw.jpg" alt="A pink line drawn down the mountain from above"></td><td width="50%"><img src="docs/hoop.jpg" alt="Cleo flying through a glowing hoop above the trees"></td></tr>
<tr><td align="center"><b>Draw it</b></td><td align="center"><b>Send it</b></td></tr>
</table>

## Pick your rider
Everyone gets three Supermoves a run. One button, one enormous trick.

<table><tr><td align="center" width="25%"><img src="public/art/cleo.webp" width="120" alt="Cleo"><br><b>Cleo</b><br>Goes big, lands clean<br><i>Triple backflip</i></td><td align="center" width="25%"><img src="public/art/lila.webp" width="120" alt="Lila"><br><b>Lila</b><br>All spin, all style<br><i>Double cork 1080</i></td><td align="center" width="25%"><img src="public/art/hillary.webp" width="120" alt="Hillary"><br><b>Hillary</b><br>Glam on, goggles up<br><i>Too Cool</i></td><td align="center" width="25%"><img src="public/art/boris.webp" width="120" alt="Boris"><br><b>Boris</b><br>Black tie, deep powder<br><i>The Dad Bomb</i></td></tr></table>
<table><tr><td align="center" width="25%"><img src="public/art/george.webp" width="120" alt="George"><br><b>George</b><br>Top speed, good boy<br><i>Triple frontflip</i></td><td align="center" width="25%"><img src="public/art/ruby.webp" width="120" alt="Ruby"><br><b>Ruby</b><br>Low, long and fearless<br><i>Sausage roll</i></td><td align="center" width="25%"><img src="public/art/mo.webp" width="120" alt="Mo"><br><b>Mo</b><br>Blue eye, zero brakes<br><i>Fluff tornado</i></td></tr></table>

## Race on the couch
Two iPads, same Wi-Fi. Tap **Race together** on both and hold the screens face to face. Each one scans the other's code, and then you're on the same line, side by side. The iPads talk straight to each other, with no game server and no sign-in.

<p align="center"><img src="docs/race.jpg" width="820" alt="Cleo and Mo neck and neck in a two-player race"></p>

## Three kinds of light
Golden hour, bluebird midday, or alpenglow with the sun going down behind the peaks.

<table>
<tr><td width="50%"><img src="docs/alpenglow.jpg" alt="Lila upside down in a double cork under a pink evening sky"></td><td width="50%"><img src="docs/mo.jpg" alt="Mo spinning through a hoop under a clear blue sky"></td></tr>
<tr><td width="50%"><img src="docs/too-cool.jpg" alt="Hillary in sunglasses blowing a kiss that turns into hearts"></td><td width="50%"><img src="docs/dad-bomb.jpg" alt="Boris in a tuxedo snow jacket, arms up after The Dad Bomb"></td></tr>
<tr><td width="50%"><img src="docs/george.jpg" alt="George mid-frontflip, high above the valley"></td><td width="50%"><img src="docs/riders.jpg" alt="The rider picker, with Hillary ready on the snow"></td></tr>
</table>

## Controls
| | Touch | Keyboard |
|---|---|---|
| Carve | Slide your left thumb | <kbd>A</kbd> <kbd>D</kbd> |
| Tuck, brake | Thumb up, thumb down | <kbd>W</kbd> <kbd>S</kbd> |
| Jump | Hold **Jump**, let go to pop | Hold <kbd>Space</kbd>, let go |
| Grab | **Grab** | <kbd>E</kbd> |
| Supermove | **Super** | <kbd>F</kbd> |
| Spin and flip | Steer in the air | Steer in the air |

<sub>Every picture here is the game itself, drawn at its higher detail settings. The game picks a lighter setting for tablets and phones to keep the ride smooth.</sub>

## Under the hood
TypeScript, Three.js and WebGL 2, with no backend. The mountain, dogs, fur, snow gear, music and textures are original and made by code. The people's faces, eyes and hair start from [CC0 MakeHuman assets](https://github.com/ffunch/vrm-avatar-maker/blob/main/ASSETS.md), shaped from written settings with [VRM Avatar Maker](https://github.com/ffunch/vrm-avatar-maker) (MIT) and shaded by the game. No photos were used.

    npm install
    npm run dev       # play at the printed address
    npm run build     # static site in dist/, runs from any folder on any host

### Where things live
- `src/world` mountain, snow shader, forest, sky. `heightfield.ts` answers "how high is the snow at x, z" with the same maths the GPU draws.
- `src/route` drawing, smoothing, booters, hoops, the dye line. `src/rider` physics, procedural animation, outfits.
- `src/camera/drone.ts` every camera move. `src/fx` tracks and powder. `src/game` loop, scoring. `src/core` quality tiers, input, sound.
- `tools/bake` Python that sculpts the terrain, textures and `assets-src/rider.glb` (packed for the web by `tools/pack.mjs`).
- `tools/bake/avatars.mjs` holds the written settings for the people's heads, and `heads.py` fits them to the helmet, bones and hair springs. `src/rider/face.ts` is their skin, eyes and hair.
- `tools/*.mjs` browser tests: `run` (full autopilot runs), `play` (screenshots), `draw` (touch), `close` (rider studio), `lab` (mountain viewfinder), `shots` and `shots-race` (the pictures above), `moves` (a Supermove, frame by frame). They expect `npx vite --port 5173`.
- `src/game/duo.ts` two-player races, `src/game/rival.ts` the other rider replayed from messages, `src/net` the connection.

### How two-player racing connects
Tap **Race together** on both, allow the camera, and hold the two screens face to face about a foot apart. Each shows a code the other one reads; then they talk straight to each other over WebRTC. No game server, no account, no STUN or TURN, so both need to be on the same Wi-Fi (guest networks often keep devices apart). `src/net/direct.ts` does the pairing.

Where a page host offers its own live room and blocks WebRTC, `src/net/link.ts` uses the room instead. `?link=tabs` races two tabs of one browser.

`tools/pair.mjs` runs the pairing and full races in two separate browsers with stand-in cameras. `tools/duo.mjs` does the same for tabs and rooms.

### Publishing
Every push to `main` builds the game and publishes it with `.github/workflows/pages.yml`. In the repository's Settings, Pages, the source must be "GitHub Actions".

### What's next
Possible next steps: a terrain park.
