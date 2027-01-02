# Torque Arena

**[Play Torque Arena on AWS](https://torque-arena.amplify.app/)** · [GitHub Pages](https://tharunbabu-05.github.io/torque_arena/) · [Download the 0.10.0 ZIP](https://tharunbabu-05.github.io/torque_arena/downloads/torque-arena-0.10.0.zip)

Build a battle robot, charge its power and fight up to seven friends in the browser. Stage 10 adds optional player accounts, career records and a private garage for all ten robots. Every arena now measures **40 m × 40 m**, up from 28 m × 28 m. Group fights start on a wider circle and duels still start close together.

For a quick game, press **Arena → Tidal Mill**, open match settings above **Start fight**, and select **Moving hill**. Follow the ring and hold the brake to resist the belts. In a room, the host sets the mode and arena. Refresh old game tabs before joining a Stage 10 room.

## Save a career

1. On [AWS](https://torque-arena.amplify.app/), open **Profile → Sign in → Create account**. Choose a driver name, enter an email address and a password, then follow the verification link and sign in. Use **Forgot password?** with your email address to request a reset link.
2. Open **Profile → My bots**. Choose any robot to equip it and open the workshop. Use **Copy guest designs to empty slots** to bring over existing designs in this browser without replacing saved account designs.
3. Select **Career** to see wins, matches, win rate, knockouts and the last six results. **Computer** covers solo fights and rooms with one human. **Friends** covers any match that starts with two or more human players, including mixed rooms with computer drivers. A winning team gives every remaining teammate a win. Draws count as played. Free drive, replays and exiting before the result do not add matches.

Records begin with Stage 10. Guest play stays available and keeps a separate local record. The GitHub Pages site, downloadable ZIP and default local build use guest saves. To use cloud saves, play on AWS. Sign in before a match to record it on your account. Guest results stay on that device.

The cloud saves your driver name, equipped model, designs and fight history. **Account → Sync now** loads the latest saved career and garage. Offline edits made during an active session queue locally and retry after reconnecting. Let one device finish saving before editing from another. Controls, arena, audio, graphics and match settings remain on the device. Other players see the driver name and selected bot in a room. Email stays with the account service. Results come from the game client and are intended for personal records and friendly competition.

![Eight robots fighting in Molten Foundry](docs/fight.png)

![An example career showing one computer match and one win against friends](docs/career.png)

## Play on a phone

Open [the game](https://torque-arena.amplify.app/) in a browser with WebGL 2. Turn the phone sideways for a wider view. Drag the stick to drive and hold **Brake** with your other thumb. The controls release when you rotate the screen or leave the tab.

Open **Pause** during a match or free drive to put the stick on either side. Choose **Precise** for small corrections, **Balanced** for normal steering or **Quick** for tighter turns with less thumb movement. The browser remembers these choices. On supported phones, you can add the game to your home screen. You still need a connection to load the site.

Drag anywhere else on the arena to look around. The round power button fills as the power charges. Tap it when it glows.

![A team battle on a phone](docs/mobile.png)

## Play locally

You need Node.js 24 and a browser with WebGL 2.

```bash
git clone https://github.com/TharunBabu-05/torque_arena.git
cd torque_arena
npm ci
npm run dev
```

Open the address that Vite prints, usually [http://localhost:5173](http://localhost:5173). Press Ctrl+C in the terminal to stop the server. In Windows PowerShell, type `npm.cmd` if scripts are blocked. A local copy saves as a guest.

To run your own copy with accounts and cloud saves, you need an AWS account and the latest AWS CLI v2:

```bash
aws login
aws amplifygen3 create
aws amplifygen3 deploy
```

`create` reads `amplify.jsonc`, and `deploy` builds the game on AWS, applies the database migrations and prints a preview address.

## Choose an arena

Press **Arena** above the robots. The choice also applies to **Free drive** and to new rooms you host, and your browser remembers it. The game downloads extra scenery only for the arena you pick.

![All eight arenas in the arena picker](docs/arenas.jpg)

| Arena | What to watch for |
| --- | --- |
| Steel Box | Timed floor saws, wall hammers and flame vents. |
| Garden Yard | Shallow pools cut grip and slow you down. No timed traps. |
| Molten Foundry | Lava burns tires. Crucibles give cover and flame vents fire between them. Scorch is immune to the heat. |
| Frost Dock | Black ice takes away most of your steering. Containers block the lanes and hammers guard two walls. |
| Neon Circuit | Boost pads throw you forward. Bumpers bounce robots back. No timed traps. |
| Scrap Canyon | Deep sand slows every wheel. Containers and tires give cover, and hammers guard two walls. |
| Orbital Relay | Hold a cyan pad with your wheels on the ground for three times the normal power recharge. Pads respect the host’s power setting, including Off. |
| Tidal Mill | The striped belts pull toward their arrows. Hold Brake to stop the drift, then use the drums for cover and watch the saws. |

Timed traps flash yellow before they strike and turn red while active. The host can switch them off. Belts and other floor surfaces stay active.

## Watch a highlight

After a fight with a metal impact, press **Watch best hit** on the scorecard. The replay tracks the hardest impact from a moving camera. It slows the approach, holds briefly at contact and follows the recoil and any parts that break off. Use **Back to scores** or **Esc** to skip. Otherwise the scorecard returns automatically. The replay stays available until you leave or start another round.

Each device keeps up to about 1.3 seconds before and 1.7 seconds after the hit in memory. Online guests see a reconstruction from their received snapshots. A room reset or host departure ends playback. There is no video upload or video file saved.

## Customize a robot

Press **Customize** under your robot, or inside a room. Drag to turn it and use the wheel to zoom. Each of the ten robots keeps its own design:

- 13 paints, 6 trim colors, 8 patterns, 4 finishes, underglow and a race number
- A tuning kit that trades one strength for another. A host can switch kits off for an even fight.

**Random** rolls a design and **Reset** returns to stock. Other drivers in a room see your design.

![Warhammer in the workshop](docs/inspection.png)

## Graphics settings

Press the monitor icon on the selection screen, choose a preset, then press **Apply & reload**. The browser saves the setting locally. Touch devices with a coarse primary pointer, Intel HD and UHD graphics and software renderers default to Medium. Other devices start on High when floating-point render targets are available.

| Preset | Lighting and detail | Maximum pixel ratio |
| --- | --- | --- |
| Low | HDR lighting, Steel Box baked diffuse light, physical materials and contact shadows | 1 |
| Medium | Adds soft shadow mapping and parallax depth for the floor seams and fasteners | 1.35 |
| High | Adds two shadow cascades, a local reflection probe, ground-truth ambient occlusion (GTAO) and screen-space floor reflections | 1.5 |
| Ultra | Uses three higher-resolution shadow cascades, more occlusion and reflection samples and a larger reflection probe | 2 |

High and Ultra need WebGL 2 with floating-point render targets. Reflections on the floor fade near the edges of the frame and use a lower-resolution probe for off-screen detail. The probe updates a face at a time, so rapidly moving objects can leave brief reflection artifacts. Choose Medium to switch off the extra screen passes. The four choices use the same physics and match rules.

All settings use ACES tone mapping. High and Ultra also add SMAA, a color lookup table, bloom, lens effects, heat shimmer, light shafts and per-object motion blur. Depth of field is active only during replays on these two presets. Enable reduced motion on your device to disable the live camera shake, hit pause and velocity blur. Physics and network input continue during a visual hit pause.

To limit GPU load on large or high-density screens, Low, Medium, High and Ultra cap the drawing buffer at about 1.05, 1.85, 2.7 and 5.4 million pixels respectively. The renderer lowers its internal resolution during sustained slow frames, then raises it when performance recovers. Robot meshes share compressed vertex buffers between detail levels. Distant parts omit small hardware. Pool waves use a bounded set of expanding ripples, the refracted paving is sampled from the floor map and the water reflects the garden panorama. Smoke and fire use small ray-marched volumes. These are real-time approximations, so the pools do not reflect every moving part or simulate displaced water.

## Pick a robot

Press the robot's name to see all ten, or use the arrows. The button above **Start fight** opens the match settings, where you choose the mode and one to seven computer drivers.

| Robot | Weapon | Strength | Charged power |
| --- | --- | --- | --- |
| Sweeper | Horizontal bar | Longest reach, drives upside down | **Overspin**: the bar passes its limit for 5 seconds |
| Roller | Drum | Fastest turning, drives upside down | **Turbo**: 55% more speed and harder launches for 4 seconds |
| Chopper | Vertical bar | Forks and 18% more traction | **Uppercut**: the next hit launches much harder |
| Buzzsaw | Vertical disc | Rapid spin-up, rights itself | **Shredder**: the disc bites repeatedly for 5 seconds |
| Flipjack | Pneumatic flipper | Throws robots high, flips itself back | **Rocket leap**: jump forward and slam the ground |
| Warhammer | Overhead hammer | Blows go straight through armor | **Quake**: a ground shock hits rivals within 4.5 m |
| Scorch | Flamethrower | Burns from range, immune to fire and lava | **Inferno**: a ring of fire burns for 4 seconds |
| Mantis | Hydraulic claw | Grabs, holds and crushes | **Harpoon**: reels in a rival up to 9 m ahead |
| Bulwark | Armored ram | Heaviest, takes half damage from the front | **Fortress**: blocks 75% of damage for 6 seconds |
| Cyclone | Full-body spinner | Hits on every side | **Static burst**: shuts down weapons within 5 m |

Powers charge with match time. The first charge takes about 20 seconds, and by the final bell they fill twice as fast. Press **X** or left click when the meter glows.

The [Stage 8 tests](tests/stage8.test.ts) check what each power does. In 270 duels between computer drivers, every robot won between 41% and 57%.

## Play with friends

![A room with a team battle set up](docs/room.png)

1. Open **Multiplayer**, type your driver name and press **Create room**.
2. Press **Copy invite** and send the link, or read out the six-character code. Up to eight drivers can join.
3. Each guest picks and customizes a robot, then presses **Ready up**. Everyone can chat in the room and during the fight.
4. The host presses **Start fight** when all drivers are ready. After the fight the host returns everyone to the room, where wins are counted.

### Host settings

Only the host can change these. Guests see every change at once.

| Setting | Choices |
| --- | --- |
| Arena | Any of the eight |
| Mode | Last bot standing, Team battle, Deathmatch, King of the hill, Moving hill |
| Match length | 1 to 10 minutes |
| Score to win | 5, 10 or 20 knockouts, or 30, 60 or 120 seconds on the hill |
| Damage | 50% to 200% |
| Power charging | Off, slow, normal, double |
| Arena traps, tuning kits, friendly fire | On or off |
| Computer drivers | 0 to 7, with three skill levels, filling empty seats |

Changing arenas clears every guest’s Ready status. Opening the robot picker or workshop clears your own Ready status. The host can also remove a driver. Someone who joins during a fight waits for the next one.

### If a connection drops

A driver who loses the connection has 20 seconds to come back to the same seat. In a fight, autopilot drives the robot until then. Closing the tab or choosing **Leave match** gives up the seat right away. If the host leaves, the room closes. The host can send a missed scorecard when a connection resumes before the room resets.

**Use a shared HTTPS address for invite links.** An address beginning with `localhost` or `127.0.0.1` only reaches the computer that opens it. Everyone needs the same game version.

The game uses the public PeerJS broker to set up WebRTC connections, then the host's browser runs the match. Some school, office and mobile networks block direct connections and would need a TURN relay, which this project does not include. Try another network if joining times out. To use your own PeerServer, set `VITE_PEER_SERVER` to its public base URL before building.

## Sound

Click or tap a button to enable audio. The speaker icon opens the mixer for master volume, music, effects and crowd. Press **M** to mute or restore the mix. The browser remembers the settings on this device when site storage is available. Headphones make it easier to locate an opponent by its motors or spinner.

The original three-minute industrial score, [Redline](public/audio/Redline.mp3), builds to a faster final minute that always lands on the final bell, whatever the match length. Pausing a solo fight brings back the filtered menu loop. Resuming picks up at the match clock. Every weapon type, charged power and floor surface has its own sound. Heavy hits briefly lower the music and bring up the crowd. Each robot has a different rotor pitch driven by its actual angular velocity. Weapon damage, detached wheels, arena traps and the knockout count have their own cues. In Garden Yard, each robot has a spatial spray sound that follows its speed through the shallows. Replays drop the pitch of the motors and impacts.

## Controls

| Action | Mouse and keyboard | Gamepad | Touch |
| --- | --- | --- | --- |
| Look around | Click the arena, then move the mouse | Right stick | Drag the arena |
| Zoom | Wheel | — | — |
| Center the view | Middle click or V | Press right stick | — |
| Drive and turn | W A S D or arrow keys | Left stick or triggers | Stick |
| Brake | Hold Space | Hold A | Hold Brake |
| Use the charged power | Left click or X | LB | Power button |
| Weapon on or off | Right click or E | B | Weapon |
| Self-right, on robots that can | Q | RB | Right |
| Change camera | C | X | Camera |
| Watch the next driver after a knockout | N | LB | — |
| Chat online | Enter | — | — |
| Pause, or match menu online | Esc or P | Start | Pause |
| Reset free drive | R | Y | Reset |
| Mute, help, fullscreen | M, H, F | — | Header icons |

**Esc** gives the mouse pointer back. The pause menu has mouse speed, inverted look, automatic centering while you drive, and a drag mode that never captures the pointer.

The four cameras are Chase, High chase, Overhead and Broadcast. An arrow points toward the nearest opponent outside the frame, and name tags show every driver's health.

## Damage and match rules

- The top bars show chassis integrity. Damaged tires lose grip, a damaged weapon loses top speed and broken parts come off. You can still drive and push after losing a weapon.
- The referee counts **10 seconds** without mobility, or 2.5 seconds in modes with respawns. A failed chassis, loss of every drive wheel, landing upside down or a stall in open space starts the count. Moving again cancels it. A healthy parked robot is safe.
- **Last bot standing:** one life each. If time runs out, judges split 5 points for damage, 3 for aggression and 3 for control among the survivors.
- **Team battle:** gold against blue. The last team with a working robot wins.
- **Deathmatch:** robots return after 4 seconds. The most knockouts wins.
- **King of the hill:** score by staying in the center circle. Sharing it splits the points. Robots return after 4 seconds.
- **Moving hill** uses the same shared scoring and respawns. The ring moves every 15 seconds from the center to north, east, south and west, then repeats. The clock shows the next destination and time to move. On the radar, the solid ring scores now and the dashed ring shows the next location. The chase camera points to the hill when it goes off-screen.

## Share a build

Send friends [the play link](https://torque-arena.amplify.app/) for solo play or create a room and send its invite link to fight together. `npm.cmd run release` also writes a ZIP that includes the game, music, arenas and licenses. To host your own copy, extract it and serve its contents over HTTP or HTTPS with `index.html` at the top level. Opening it with `file://` can block the game scripts.

### Update AWS Amplify

The [Amplify Gen 3 configuration](amplify.jsonc) enables verified email sign-in. [Database migrations](migrations/) set up private garages, match records and a view of career totals. Row policies use the authenticated player ID. The host browser runs the match and PeerJS connects the drivers. Pushing to GitHub and deploying to AWS are separate operations.

Run `aws amplifygen3 deploy --app torque-arena -e preview` after local checks. Amplify builds the game with the environment's backend URL and publishable key. Use the printed preview URL to test sign-in, a second driver, a cross-device save and an invite. After testing and approval, run `aws amplifygen3 deploy --app torque-arena -e production`. Each environment has separate accounts and data. Keep credentials out of Vite and add each database change as a new migration.

### Update the GitHub Pages site

Run the checks below before publishing. `npm.cmd run release` creates a clean guest build and verifies every file in `releases/torque-arena-0.10.0.zip`. The same archive is available under `dist/downloads` for local preview.

With push access to this repository, run `npm.cmd run pages` to publish the verified contents and ZIP to the `gh-pages` branch of `origin`. The site serves [the root of that branch](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site). Changes to `main` alone leave the live game unchanged.

### Host another copy on Cloudflare Pages

Cloudflare Pages can host this static build on its Free plan. The build includes the game, fonts, sound, textures and both lighting environments. Invite links use the URL of the current site.

1. From the project folder, run `npm.cmd run build`. This checks the TypeScript and creates the `dist` folder.
2. To check that folder locally, run `npm.cmd run preview` and open the URL it prints. Use Ctrl+C to stop the preview.
3. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/) and open **Workers & Pages**. Choose **Create application**, then the Pages **Get started** option for dragging and dropping files.
4. Pick a project name. Upload only the **dist** folder, with `index.html`, `licenses.txt`, `audio`, `materials` and `assets` at its top level. Choose **Deploy site** and complete the deployment.
5. Open the resulting `https://<your-project>.pages.dev` address and share it. To publish an update, rebuild locally and choose **Create a new deployment** for the same Pages project. Select production and upload the new `dist` folder.

Cloudflare documents [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and its [free plan limits](https://developers.cloudflare.com/pages/platform/limits/). A Direct Upload project cannot later be converted to Git integration. If you want automatic deployment on every push, choose a Git-connected Pages project from the start and use `npm run build` with output directory `dist`.

## Verify the build

```powershell
npm.cmd test
npm.cmd run release
npm.cmd run test:release
npm.cmd run test:browser
npm.cmd run test:desktop
npm.cmd run test:graphics
npm.cmd run test:rooms
npm.cmd run test:simulate -- --all
```

`npm.cmd test` covers physics, combat, the ten powers, arena floors, careers, the five modes, host rules and invalid network packets. The browser suites use installed Chrome.

- **browser** checks a full fight, replay, sound output, keyboard, simulated gamepad and touch.
- **desktop** checks the mouse camera, galleries, workshop, match settings and an eight-robot fight.
- **graphics** checks all four presets, eight arenas and ten robots for WebGL errors.
- **rooms** connects eight isolated browser sessions over WebRTC with a local broker. It covers simultaneous joins, a ninth driver, host settings, removal, chat, steering, powers, delayed Ready messages, interrupted connections, late joiners, recovered scorecards, matching scores, teams, computer drivers and room closure.
- **simulate** runs eight computer drivers in each mode on both new maps. Add `-- --all` to cover every arena. A guest receives delayed, unevenly spaced binary snapshots. The test compares events, lives, final poses, winners and scores to the host.
- **release** serves the built ZIP from a subfolder and checks phone-sized screens in portrait and landscape.

The rooms test defaults to Direct3D 11 on Windows to run nine browser contexts together. Use `$env:ANGLE = 'swiftshader'` for software rendering or `$env:ANGLE = 'd3d11'` for the Windows GPU in the gameplay and graphics tests. Set `$env:BROWSER_CHANNEL = 'msedge'` to use Edge. Screenshots go to `.validation`.

## Project guide

- [Simulation](src/simulation.ts) runs Rapier with continuous collision detection at a fixed 60 Hz. Each [robot](src/robot.ts) weighs 104 to 146 kg. Differential impulses act at the tire contact points.
- [Weapon sweeps](src/weapons.ts) trace successive positions of sample spheres along the rotating cutters in the moving opponent's local frame. The [combat simulation](src/combat.ts) converts stored energy `E = ½ I ω²` into separation impulses, recoil and damage. The geometry, component hit zones, energy transfer factors and assisted recovery impulse are gameplay approximations. The CPU uses the same drive commands as the player.
- [Input](src/input.ts) maps devices to throttle, steering and brake. [The game loop](src/main.ts) advances the simulation and handles pause, resume and reset.
- [Networking](src/net/room.ts) accepts guests’ controls, sends host state about 20 times per second and keeps seats through short dropouts. [Packets](src/net/packets.ts) are validated and state travels in a [binary format](src/net/codec.ts), about 700 bytes for eight robots. [The guest simulation](src/net/state.ts) interpolates other drivers with a 75 ms buffer and replays unacknowledged inputs after each correction.
- [Audio](src/audio.ts) uses Web Audio for motor synthesis, spatial positioning, impact layering and mixing. The original score, steel sounds and crowd recordings were generated for Torque Arena with Sound and encoded as MP3.
- [Rendering](src/graphics/view.ts) interpolates physics poses for Three.js. [Robot bodies](src/graphics/rig.ts) and [weapons](src/graphics/equipment.ts) are modeled in meters. Rigid geometry is merged per material and moving parts keep separate pivots. Hits deform the [access panel](src/graphics/deck.ts) and leave marks in its paint. Restarting restores the saved surface.
- [Arena layouts](src/venue.ts), [match rules](src/rules.ts) and [designs](src/looks.ts) are plain data. The four newest arenas are built in [stages](src/graphics/stages.ts). Run `node scripts/thumbs.mjs` to redraw the cards after changing a robot or arena.
- [Garden Yard](src/graphics/garden.ts) shares its pool layout with [wheel contact and audio](src/venue.ts). [Particles](src/graphics/particles.ts) simulate sparks, plumes and trails. [Replays](src/replay.ts) reuse the multiplayer pose format and play in a separate Rapier world.
- [Finishes](src/graphics/finish.ts) combine clearcoat, flake normals, triplanar wear, anisotropic metal and iridescent cutting surfaces. The [floor](src/graphics/floor.ts) uses a height field for seams and bolt sockets. [Lighting](src/graphics/lighting.ts) combines image-based lighting, shadow maps and cube captures with [screen-space passes](src/graphics/screen.ts).
- The [offline bake](scripts/bake.mjs) captures the empty Steel Box at 72 grid positions, projects the light onto spherical harmonics and runs a bounce pass. Run `npm.cmd run bake` with Chrome after editing the permanent arena lighting or geometry. Commit the updated `public/materials/steel-box.sh.bin` before building. The checked-in atlas is ready to use.
- The production build includes the licenses for Three.js, Rapier, PeerJS, its dependencies and the bundled fonts in `dist/licenses.txt`.

## Material credits

The game ships local copies of Poly Haven’s [Studio Small 09](https://polyhaven.com/a/studio_small_09) HDRI by Sergej Majboroda and [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) color and OpenGL normal maps by Rob Tuytel, plus the normal and roughness maps from [Metal 032 by ambientCG](https://ambientcg.com/view?id=Metal032). Garden Yard uses Poly Haven’s [Garden Nook](https://polyhaven.com/a/garden_nook) HDRI by Dimitrios Savva and Jarod Guest and [Concrete Pavers 02](https://polyhaven.com/a/concrete_pavers_02) color and OpenGL normal maps by Amal Kumar. The source assets are CC0 under the [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://docs.ambientcg.com/license/) licenses. The robot designs, liveries, stadium markings and shader code were made for this game.

The 60 Hz simulation rate is independent of display frame rate. Actual graphics performance depends on the browser and GPU. If the arena fails to start, check that WebGL 2 is available and hardware acceleration is enabled. Use the Vite or HTTPS address to load the game. Opening the HTML file directly can block module loading.

## Licence

The game's code is under the [MIT licence](LICENSE). The materials listed above are CC0, and the bundled libraries and fonts keep their own licences.
