# Torque Arena

**Stage 2 • Steel Box practice fights**

Pick two robots and fight the computer in an enclosed 18 m × 18 m arena. A round lasts up to three minutes. Win by knockout or by scoring more points. **Free drive** retains the untimed driving course with seven movable crates.

![Choosing Chopper against Roller in Steel Box](docs/practice.png)

## Play locally

Use Node.js 24 and a recent browser with WebGL 2. Dependencies are already installed in the original workspace. On a fresh copy, run `npm.cmd ci` once from the project folder.

```powershell
Set-Location 'C:\Users\tharu\battle_bots'
npm.cmd run dev
```

Open the local address that Vite prints, usually [http://localhost:5173](http://localhost:5173). Keep the terminal open while playing. Press Ctrl+C there to stop the server. On macOS or Linux use `npm` in place of `npm.cmd`.

**First fight.** Use the arrows beside each robot to choose your yellow machine and the red CPU opponent. Press **Start fight**. Both weapons start spinning up. Turn toward your opponent, let your spinner gain speed, then attack from the side. Back away after impact to let the weapon recharge. Press C twice for an overhead view. Use the pause menu to restart or change robots.

| Robot | Drive | Weapon | How to use it |
| --- | --- | --- | --- |
| Sweeper | 2WD | Horizontal bar | Use its reach and high impact energy. Allow room for recoil and guard the exposed wheels. |
| Roller | 2WD | Drum | Turn quickly to flank the opponent. At full spin a fast pivot lifts a tire. Avoid Chopper's forks. |
| Chopper | 4WD | Vertical bar | Use the low forks and strong traction to lift or pin. An inverted Chopper has no recovery arm. |
| Buzzsaw | 4WD | Vertical disc | Attack frequently with fast spin-up. The taller nose gives up leverage. Use the arm if tipped. |

## Controls

| Action | Keyboard | Standard gamepad | Touch |
| --- | --- | --- | --- |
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
| Pause / resume | Esc or P | Start | Pause / Resume |
| View controls | H | — | Gamepad icon |
| Fullscreen, where supported | F | — | Fullscreen icon |

The three cameras are Chase, High chase and Overhead. The chase camera rises near walls and obstacles. A red CPU arrow points toward an opponent outside the frame. On the map, yellow marks your robot, red marks the opponent and white squares mark crates. The speed display uses km/h. D, R, N and B indicate drive, reverse, neutral and brake input.

If a controller is unresponsive, focus the game and press one of its buttons. Use a controller exposed by the browser with the standard Gamepad API layout. When testing on a phone, use the HTTPS link below. The touch stick and brake work together.

## Damage and match rules

- The top bars show chassis integrity. The smaller readouts track spin speed, armor panels and wheels. Damaged tires lose grip, a damaged weapon loses top speed and broken parts come off. You can still drive and push after losing a weapon.
- Avoid flashing traps. A yellow flash warns that a saw, hammer or flame vent is about to activate. Red means it is active. Striking a wall with a charged weapon causes recoil and wear.
- The referee counts **10 continuous seconds** without mobility. A failed chassis, loss of every drive wheel, lack of tire contact or a persistent driving stall in open space can start the count. Recovering traction and mobility cancels it. A healthy parked robot is safe. A simultaneous count-out is a draw.
- If both machines survive **3 minutes**, the scorecard splits **5 points for damage, 3 for aggression and 3 for control**. Damage uses actual chassis and component losses inflicted by your weapon. Aggression rewards advancing and connecting hits. Control rewards lifts and close pushes, with extra credit near the wall. Each category is divided proportionally and rounded to whole points. Equal performances split the category evenly. Equal totals are a draw. A knockout takes precedence over points.
- Choose **Rematch** to restore all parts and fight again. Choose **Change robots** to pick another pairing, or **Free drive** to practice moving crates without combat.

## Put the game online for free

Cloudflare Pages can host this static build on its Free plan. No separate game server or paid domain is needed for this stage. Anyone with the public URL can play an independent session. Room codes and shared matches are planned for Stage 3.

1. From the project folder, run `npm.cmd run build`. This checks the TypeScript and creates the `dist` folder.
2. To check that folder locally, run `npm.cmd run preview` and open the URL it prints. Use Ctrl+C to stop the preview.
3. Sign in to the [Cloudflare dashboard](https://dash.cloudflare.com/) and open **Workers & Pages**. Choose **Create application**, then the Pages **Get started** option for dragging and dropping files.
4. Pick a project name. Upload only the **dist** folder, with `index.html`, `licenses.txt` and `assets` at its top level. Choose **Deploy site** and complete the deployment.
5. Open the resulting `https://<your-project>.pages.dev` address and share it. To publish an update, rebuild locally and choose **Create a new deployment** for the same Pages project. Select production and upload the new `dist` folder.

Cloudflare documents [Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) and its [free plan limits](https://developers.cloudflare.com/pages/platform/limits/). A Direct Upload project cannot later be converted to Git integration. If you want automatic deployment on every push, choose a Git-connected Pages project from the start and use `npm run build` with output directory `dist`.

## Verify the build

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:browser
```

The tests check driving, contact and sleep, weapon energy and sweeps, component loss, recoil, gyro tilt, self-righting, hazards, a computer attack, the full time limit and the knockout count. The browser suite starts a temporary local preview of `dist`, then uses installed Chrome and Playwright to test robot selection, a knockout, pause, rematch, free drive, keyboard input, simulated gamepad input and touch gestures. It writes screenshots to `.validation`. To use installed Edge instead, set `$env:BROWSER_CHANNEL = 'msedge'` before launching the browser suite.

## Project guide

- [Simulation](src/simulation.ts) runs Rapier with continuous collision detection at a fixed 60 Hz. Each [robot](src/robot.ts) starts at 108 kg. Differential impulses act at the tire contact points.
- [Weapon sweeps](src/weapons.ts) trace successive positions of sample spheres along the rotating cutters in the moving opponent's local frame. The [combat simulation](src/combat.ts) converts stored energy `E = ½ I ω²` into separation impulses, recoil and damage. The geometry, component hit zones, energy transfer factors and assisted recovery impulse are gameplay approximations. The CPU uses the same drive commands as the player.
- [Input](src/input.ts) maps devices to throttle, steering and brake. [The game loop](src/main.ts) advances the simulation and handles pause, resume and reset.
- [Rendering](src/graphics/view.ts) interpolates physics poses for Three.js. [The arena](src/graphics/arena.ts), [floor](src/graphics/floor.ts) and [robot](src/graphics/rig.ts) use simple geometry and procedural textures. The fonts and physics runtime ship with the site.
- The production build includes the licenses for Three.js, Rapier and the bundled fonts in `dist/licenses.txt`.

The 60 Hz simulation rate is independent of display frame rate. Actual graphics performance depends on the browser and GPU. If the arena fails to start, check that WebGL 2 is available and hardware acceleration is enabled. Use the Vite or HTTPS address to load the game. Opening the HTML file directly can block module loading.
