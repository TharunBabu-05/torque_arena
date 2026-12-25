# Torque Arena

**[Play Torque Arena](https://tharunbabu-05.github.io/torque_arena/)** · [Download the game ZIP](https://tharunbabu-05.github.io/torque_arena/downloads/torque-arena-0.6.0.zip)

Stage 6 brings customizable touch controls, smaller initial downloads and a shareable build for phones and computers.

Host a two-to-four-player match with friends, fight the CPU, or take the untimed free drive course. Both arenas measure 18 m × 18 m. A round lasts up to three minutes. Win by knockout or on the judges’ scorecard.

![Choosing Chopper against Roller in Steel Box](docs/practice.png)

## Play on a phone

Open [the game](https://tharunbabu-05.github.io/torque_arena/) in a browser with WebGL 2. Turn the phone sideways for a wider view. Drag the stick to drive and hold **Brake** with your other thumb. The controls release when you rotate the screen or leave the tab.

Open **Pause** during a match or free drive to put the stick on either side. Choose **Precise** for small corrections, **Balanced** for normal steering or **Quick** for tighter turns with less thumb movement. The browser remembers these choices. On supported phones, you can add the game to your home screen. You still need a connection to load the site.

![Garden Yard on a phone with the steering stick on the right](docs/mobile.png)

## Play locally

Use Node.js 24 and a recent browser with WebGL 2. Dependencies are already installed in the original workspace. On a fresh copy, run `npm.cmd ci` once from the project folder.

```powershell
Set-Location 'C:\Users\tharu\battle_bots'
npm.cmd run dev
```

Open the local address that Vite prints, usually [http://localhost:5173](http://localhost:5173). Keep the terminal open while playing. Press Ctrl+C there to stop the server. On macOS or Linux use `npm` in place of `npm.cmd`.

## Choose an arena

Pick **Steel Box** or **Garden Yard** above the robots. This choice also applies to **Free drive** and to new multiplayer rooms you host. Your browser saves your preference. The game fetches the selected arena’s materials first. Choosing the other arena or joining a room there loads the additional scenery. If the download fails, go back and select the arena again.

- **Steel Box** has a metal floor and timed saws, hammers and flame vents. Follow the yellow warning lights and keep an escape route open.
- **Garden Yard** has sunlit paving, trees and shallow pools. Blue patches on the map mark water. Grip drops at each wet tire and the water slows the robot. Stay on the dry outside lanes for a faster approach or try to push the other driver into a pool. The outdoor court has no timed traps.

![Garden Yard with shallow pools and two starting robots](docs/garden.png)

## Watch a highlight

After a fight with a metal impact, press **Watch best hit** on the scorecard. The replay tracks the hardest impact from a moving camera. It slows the approach, holds briefly at contact and follows the recoil and any parts that break off. Use **Back to scores** or **Esc** to skip. Otherwise the scorecard returns automatically. The replay stays available until you leave or start another round.

Each device keeps up to about 1.3 seconds before and 1.7 seconds after the hit in memory. Online guests see a reconstruction from their received snapshots. A room reset or host departure ends playback. There is no video upload or video file saved.

## Inspect a robot

Press **Inspect** under either machine in the selection screen. Drag to orbit the camera. Use the wheel or the **−** and **+** buttons to zoom. The circular arrow or **R** restores the initial view. Use **Back** or **Esc** to return to the lineup. The figures show the undamaged machine’s design ratings. The simulation tracks the actual wheel contact, weapon speed and accumulated damage during a fight.

![Buzzsaw inspection with its toothed disc, self-righting arm and drive wheels](docs/inspection.png)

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

## Practice against the computer

Use the arrows beside each robot to choose your yellow machine and the red CPU opponent. Press **Start fight**. Both weapons start spinning up. Turn toward your opponent, let your spinner gain speed, then attack from the side. Back away after impact to let the weapon recharge. Press C twice for an overhead view. Use the pause menu to restart or change robots.

| Robot | Drive | Weapon | How to use it |
| --- | --- | --- | --- |
| Sweeper | 2WD | Horizontal bar | Use its reach and high impact energy. Allow room for recoil and guard the exposed wheels. |
| Roller | 2WD | Drum | Turn quickly to flank the opponent. At full spin a fast pivot lifts a tire. Avoid Chopper's forks. |
| Chopper | 4WD | Vertical bar | Use the low forks and strong traction to lift or pin. An inverted Chopper has no recovery arm. |
| Buzzsaw | 4WD | Vertical disc | Attack frequently with fast spin-up. The taller nose gives up leverage. Use the arm if tipped. |

## Play with friends

![Four drivers ready in a sample Steel Box room](docs/room.png)

1. Pick an arena, then open **Multiplayer → Create room**. Guests get the host’s arena for the room. Everyone needs the same game version. The host is player 1. Choose your robot in the room.
2. Use **Copy invite** or the **Share invite** icon on supported devices to share the link or the six-character code with up to three friends. A link opens the game with the code filled in. Each guest presses **Join**, selects a robot and presses **Ready up**. Changing the robot clears that guest’s ready status.
3. When everyone is ready, the host presses **Start fight**. Drive after the three-second countdown. The left bar is yours, the right bar tracks the closest opponent and the short roster shows everyone in a larger fight.
4. After the match, the host can choose **Return to room**. Players can switch robots and ready up again. If the host leaves, the room closes.

**Use a shared HTTPS address for invite links.** An address beginning with `localhost` or `127.0.0.1` only reaches the computer that opens it. For a local test, use a second browser window on the same computer. Friends running their own copy of the same version can enter the code directly.

Keep the host tab visible during play. In an online game the menu brakes your robot while the fight continues. Leaving forfeits your place. After a knockout you can watch the remaining drivers from overhead. The last mobile robot wins. In a three- or four-driver decision, the judges divide each category proportionally among survivors, rounding to hundredths. Equal top totals produce a draw.

The game uses the public PeerJS broker to set up WebRTC connections. The host simulates the match. There is no host migration. To use your own PeerServer, set `VITE_PEER_SERVER` to its public base URL before building or starting Vite. Use HTTPS for a hosted game. A private signaling server alone cannot fix every restricted network. Some connections require a TURN relay. Try a different connection if joining times out.

## Sound

Click or tap a button to enable audio. The speaker icon opens the mixer for master volume, music, effects and crowd. Press **M** to mute or restore the mix. The browser remembers the settings on this device when site storage is available. Headphones make it easier to locate an opponent by its motors or spinner.

The original three-minute industrial score, [Redline](public/audio/Redline.mp3), starts with the fight and builds to a faster final minute. Pausing a solo fight brings back the filtered menu loop. Resuming picks up at the match clock. Heavy hits briefly lower the music and bring up the crowd. Each robot has a different rotor pitch driven by its actual angular velocity. Weapon damage, detached wheels, arena traps and the knockout count have their own cues. In Garden Yard, each robot has a spatial spray sound that follows its speed through the shallows. Replays drop the pitch of the motors and impacts.

## Controls

| Action | Keyboard | Standard gamepad | Touch |
| --- | --- | --- | --- |
| Inspect from setup | Focus Inspect and press Enter | — | Inspect, then drag and zoom |
| Choose your robot | A / D | D-pad left / right | Yellow side arrows |
| Choose the opponent | ← / → | D-pad up / down | Red side arrows |
| Start a fight | Enter | A | Start fight |
| Forward / reverse | W / S or ↑ / ↓ | Left stick up / down or RT / LT | Drag stick up / down |
| Turn left / right | A / D or ← / → | Left stick left / right | Drag stick left / right |
| Brake | Hold Space | Hold A | Hold Brake |
| Toggle spinner | E | B | Spin |
| Self-right Buzzsaw when tipped | Q | RB | Right |
| Change view | C | X | Camera |
| Reset free drive | R | Y | Reset |
| Mute / unmute | M | — | Speaker → Mute |
| Pause / resume (solo) or match menu (online) | Esc or P | Start | Pause / Resume |
| View controls | H | — | Gamepad icon |
| Fullscreen, where supported | F | — | Fullscreen icon |

The four cameras are Chase, High chase, Overhead and Broadcast. Broadcast frames the action from the arena perimeter. The chase camera rises near walls and obstacles. An arrow points toward an opponent outside the frame. On the map P1 is yellow, P2 red, P3 blue and P4 green. White squares mark crates. The speed display uses km/h. D, R, N and B indicate drive, reverse, neutral and brake input.

If a controller is unresponsive, focus the game and press one of its buttons. Use a controller exposed by the browser with the standard Gamepad API layout.

## Damage and match rules

- The top bars show chassis integrity. The smaller readouts track spin speed, armor panels and wheels. Damaged tires lose grip, a damaged weapon loses top speed and broken parts come off. You can still drive and push after losing a weapon.
- In Steel Box, avoid flashing traps. A yellow flash warns that a saw, hammer or flame vent is about to activate. Red means it is active. Striking a wall with a charged weapon causes recoil and wear.
- The referee counts **10 continuous seconds** without mobility. A failed chassis, loss of every drive wheel, lack of tire contact or a persistent driving stall in open space can start the count. Recovering traction and mobility cancels it. A healthy parked robot is safe. A simultaneous count-out is a draw.
- In a duel, if both machines survive **3 minutes**, the scorecard splits **5 points for damage, 3 for aggression and 3 for control**. Damage uses actual chassis and component losses inflicted by your weapon. Aggression rewards advancing and connecting hits. Control rewards lifts and close pushes, with extra credit near the wall. Each category is divided proportionally and rounded to whole points. Equal performances split the category evenly. Equal totals are a draw. A knockout takes precedence over points.
- Choose **Rematch** to restore all parts and fight again. Choose **Change robots** to pick another pairing, or **Free drive** to practice moving crates without combat.

## Share a build

Send friends [the play link](https://tharunbabu-05.github.io/torque_arena/) for solo play or create a room and send its invite link to fight together. The [release ZIP](https://tharunbabu-05.github.io/torque_arena/downloads/torque-arena-0.6.0.zip) includes the game, music, arenas and licenses. To host your own copy, extract the archive and serve its contents over HTTP or HTTPS with `index.html` at the top level. Opening it with `file://` can block the game scripts.

### Update the GitHub Pages site

Run the checks below before publishing. `npm.cmd run release` creates a clean production build and verifies every file in `releases/torque-arena-0.6.0.zip`. The same archive is available under `dist/downloads` for local preview.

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
npm.cmd run test:graphics
npm.cmd run test:rooms
```

The tests check driving, contact and sleep, weapon energy and sweeps, component loss, recoil, gyro tilt, self-righting, hazards, a computer attack, the full time limit and the knockout count. They also verify water drag, trap exclusion, bounded replays, score preservation, multiplayer elimination, scoring, packet validation, remote interpolation, local prediction, reconciliation and debris replication. The browser suite starts a temporary local preview of `dist`, then uses installed Chrome and Playwright to test robot selection, a knockout, pause, replay, rematch, free drive, keyboard input, simulated gamepad input and touch gestures. It measures the final audio output and checks muting and the saved mixer level. It writes screenshots to `.validation`. To use installed Edge instead, set `$env:BROWSER_CHANNEL = 'msedge'` before launching the browser suite.

The release suite serves the built ZIP at the GitHub Pages project path in Chrome. It checks the initial download, two simultaneous touches, steering preferences, rotation, cancelled gestures, retrying an interrupted arena download and opening a room invite.

The graphics suite opens the production build, switches between the four presets and both venues, checks for rendering errors and exercises inspection, zoom, touch and a live match. The gameplay and graphics suites run with software WebGL for reproducibility. They do not benchmark a physical GPU.

The room suite creates its own temporary PeerServer on the loopback interface, builds into `.validation` and connects four isolated Chrome sessions over real WebRTC data channels. It checks invites, host arena selection, restoration of guest preferences, seat assignments, host-side steering, disconnects, forfeits and lobby reset. This test runs on Garden Yard with a local broker. To repeat it in Steel Box in PowerShell, run `$env:VENUE='Steel Box'` before `npm.cmd run test:rooms`. Clear the override with `Remove-Item Env:VENUE`.

## Project guide

- [Simulation](src/simulation.ts) runs Rapier with continuous collision detection at a fixed 60 Hz. Each [robot](src/robot.ts) starts at 108 kg. Differential impulses act at the tire contact points.
- [Weapon sweeps](src/weapons.ts) trace successive positions of sample spheres along the rotating cutters in the moving opponent's local frame. The [combat simulation](src/combat.ts) converts stored energy `E = ½ I ω²` into separation impulses, recoil and damage. The geometry, component hit zones, energy transfer factors and assisted recovery impulse are gameplay approximations. The CPU uses the same drive commands as the player.
- [Input](src/input.ts) maps devices to throttle, steering and brake. [The game loop](src/main.ts) advances the simulation and handles pause, resume and reset.
- [Networking](src/net/room.ts) accepts guests’ controls, sends host state about 20 times per second and keeps the room alive. [The guest simulation](src/net/state.ts) interpolates other drivers with a 75 ms buffer and replays unacknowledged inputs after each correction.
- [Audio](src/audio.ts) uses Web Audio for motor synthesis, spatial positioning, impact layering and mixing. The original score, steel sounds and crowd recordings were generated for Torque Arena with Sound and encoded as MP3.
- [Rendering](src/graphics/view.ts) interpolates physics poses for Three.js. [Robot bodies](src/graphics/rig.ts) and [weapons](src/graphics/equipment.ts) are modeled in meters. Rigid geometry is merged per material and moving parts keep separate pivots. Hits deform the [access panel](src/graphics/deck.ts) and leave marks in its paint. Restarting restores the saved surface.
- [Garden Yard](src/graphics/garden.ts) shares its pool layout with [wheel contact and audio](src/venue.ts). [Particles](src/graphics/particles.ts) simulate sparks, plumes and trails. [Replays](src/replay.ts) reuse the multiplayer pose format and play in a separate Rapier world.
- [Finishes](src/graphics/finish.ts) combine clearcoat, flake normals, triplanar wear, anisotropic metal and iridescent cutting surfaces. The [floor](src/graphics/floor.ts) uses a height field for seams and bolt sockets. [Lighting](src/graphics/lighting.ts) combines image-based lighting, shadow maps and cube captures with [screen-space passes](src/graphics/screen.ts).
- The [offline bake](scripts/bake.mjs) captures the empty Steel Box at 72 grid positions, projects the light onto spherical harmonics and runs a bounce pass. Run `npm.cmd run bake` with Chrome after editing the permanent arena lighting or geometry. Commit the updated `public/materials/steel-box.sh.bin` before building. The checked-in atlas is ready to use.
- The production build includes the licenses for Three.js, Rapier, PeerJS, its dependencies and the bundled fonts in `dist/licenses.txt`.

## Material credits

The game ships local copies of Poly Haven’s [Studio Small 09](https://polyhaven.com/a/studio_small_09) HDRI by Sergej Majboroda and [Blue Metal Plate](https://polyhaven.com/a/blue_metal_plate) color and OpenGL normal maps by Rob Tuytel, plus the normal and roughness maps from [Metal 032 by ambientCG](https://ambientcg.com/view?id=Metal032). Garden Yard uses Poly Haven’s [Garden Nook](https://polyhaven.com/a/garden_nook) HDRI by Dimitrios Savva and Jarod Guest and [Concrete Pavers 02](https://polyhaven.com/a/concrete_pavers_02) color and OpenGL normal maps by Amal Kumar. The source assets are CC0 under the [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://docs.ambientcg.com/license/) licenses. The robot designs, liveries, stadium markings and shader code were made for this game.

The 60 Hz simulation rate is independent of display frame rate. Actual graphics performance depends on the browser and GPU. If the arena fails to start, check that WebGL 2 is available and hardware acceleration is enabled. Use the Vite or HTTPS address to load the game. Opening the HTML file directly can block module loading.
