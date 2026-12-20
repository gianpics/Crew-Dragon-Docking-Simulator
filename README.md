# Crew Dragon Docking Simulator

Built for the Computer Graphics course at the University of Bologna (a.y. 2025/2026). 

An interactive 3D WebGL docking simulator inspired by SpaceX's [ISS Docking Simulator](https://iss-sim.spacex.com/). Pilot a Crew Dragon spacecraft in low Earth orbit and dock with the International Space Station while respecting position, attitude, and distance constraints.

Built with HTML5, CSS, JavaScript, and custom GLSL shaders without additional external runtime frameworks.

![Start screen](resources/doc/start_screen.png)

## Features

- **6-DOF Inertial Flight Model:** Simulates Reaction Control System (RCS) thrusters in microgravity, impulses accumulate linear and angular velocities.
- **Dual Camera Modes:**
  - **Cockpit View:** Locked to the spacecraft's nosecone with a full 2D HUD overlay.
  - **Free View:** Roaming camera with mouse and keyboard on desktop or drag-to-look on touchscreen devices.
- **Real-Time Telemetry & Docking Evaluation:** Computes closing range, lateral offsets, pitch/yaw attitude errors, and hatch configuration.
- **Responsive Desktop & Mobile UI:** Automatically adapts via CSS to render multi-touch control pads and fullscreen toggles on mobile devices.

![Cockpit view](resources/doc/cockpit_view.png)

## Technical Highlights

### Rendering & Shaders
- **Two-Pass Shader Pipeline:**
  - **Skydome Program:** Renders an inverted cube at maximum depth sampling an equirectangular star map via spherical UV mapping.
  - **Scene Entity Program:** Evaluates directional solar + constant ambient Lambertian lighting using inverse-transpose normal matrices and UV-mapped textures.
- **Billboard Docking Marker:** Drawn as a simple `gl.LINE_LOOP` primitive whose model matrix is rebuilt every frame via `m4.lookAt` toward the active eye position, with normals aligned to the sun vector for constant visibility.
- **Dual-Canvas HUD:** A transparent 2D `<canvas>` layered over the WebGL viewport renders the SpaceX-inspired docking rings, attitude readouts, hatch state, and a real-time debug telemetry overlay.

### Docking Math & Simulation State
- **Corridor Reference Frame:** At startup, orthonormal basis vectors (`targetForward`, `targetUp`, `targetRight`) are derived from the stationary ISS docking port.
- **Threshold Validation:** Lateral error is evaluated independently along `targetUp` and `targetRight` (`< 0.3 m`), alongside pitch/yaw errors (`< 0.3°`), closing velocity (`<= 0.3 m/s`), and open-hatch proximity checks (`< 4.0 m`).

### 3D Asset Pipeline
- Original high-poly models were processed using Blender: scaled to real-world dimensions, cleaned of internal/redundant geometry, decimated, and UV-unwrapped into single texture atlases.
- **Pivot Setup:** The Crew Dragon was split into body and nosecone meshes with the nosecone pivot placed directly on the hinge axis; the ISS origin was aligned to the docking port center to simplify range and alignment math.

![Hatch opening during approach](resources/doc/docking_demo.gif)

## Controls

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| **Translate** (Back / Forward) | `Q` / `E` | Left cluster pair (`▼▼` / `▲▲`) |
| **Translate** (Up / Down / Left / Right) | `W` / `S` / `A` / `D` | Left directional pad |
| **Pitch** (Up / Down) | `Numpad 8` / `2` or `I` / `K` | Right pad (`▲` / `▼`) |
| **Yaw** (Left / Right) | `Numpad 4` / `6` or `J` / `L` | Right pad (`◀` / `▶`) |
| **Roll** (Left / Right) | `Numpad 7` / `9` or `←` / `→` | Right cluster pair (`↺` / `↻`) |
| **Toggle Camera** (Cockpit / Free) | `C` | Top-right button |
| **Toggle Nosecone Hatch** | `O` | Top-left button |
| **Toggle Help / Debug Overlay** | `-` / `1` | — |
| **Reload Simulation** | `R` | — |

In Free View on desktop, click the canvas to capture the pointer and use `WASD`/`QE` + mouse to roam the scene.

## Running Locally

Because models (`.obj`) and textures are loaded asynchronously via `fetch()`, serve the project through a local HTTP server:

```bash
# Using Python
python3 -m http.server 8000

# Or using Node.js
npx serve .
```

Then open `http://localhost:8000/docking_simulator.html` in a WebGL-enabled browser.

## Known Limitations

- Attitude integration uses Euler angles and can encounter gimbal lock at extreme orientations.
- Collision detection is threshold-based along the docking corridor rather than full rigid-body physics.
- Free View on touchscreen devices supports look rotation via drag gestures without full 3D positional roaming.

## Attributions

- **SpaceX Dragon 2** - [Original model](https://sketchfab.com/3d-models/spacex-dragon-2-1b125e30a2cb442288580290536fbe5d), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **International Space Station** - [Original model](https://sketchfab.com/3d-models/international-space-station-6e289a99dfaa4de3852637696ddaea54), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- **Deep Star Map 2020 (4K)** - [NASA Scientific Visualization Studio](https://svs.gsfc.nasa.gov/4851).
- **Utilities** - `webgl-utils.js`, `m4.js`, `glm_utils.js`, and `mesh_utils.js` provided by the Computer Graphics course.
- **Design Reference** - SpaceX [ISS Docking Simulator](https://iss-sim.spacex.com/).