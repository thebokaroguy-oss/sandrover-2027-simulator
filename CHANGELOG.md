# Changelog

All notable changes to the **Sandrover 2027 — Arena & Physics Simulator** are documented in this file.

## [1.2.0] - 2026-12-26

### Changed
- **Manual Steering Physics**: Removed automatic left/right steering, lane-centering, and passive curve-following in Manual mode. The rover now tracks an independent world heading (`headingYaw`) and only turns when the driver presses **Left** or **Right** (on-screen buttons or `A`/`D` / `←`/`→`). Automatic centerline tracking and bank-slope correction remain active strictly in **Auto-Pilot** mode.
- **Lateral Sloshing on Turns**: Computed turning lateral acceleration (`v × dYaw/dt`) during manual steering so sharp turns realistically slosh aggregate inside the 10 × 10 × 5 cm carrier box.

### Fixed
- Declared `accelLat` outside the autopilot branch in the physics step so lateral acceleration is cleanly shared across both Auto-Pilot and Manual modes.

## [1.1.0] - 2026-12-26

### Added
- **On-Screen Steering & Drive Controls**: Added pointer- and touch-friendly **Left**, **Right**, **Forward**, **Reverse**, and **Brake** buttons inside the **Drive & Hurdles** dock tab.
- **Collapsed Dock Touch Pads**: Added compact floating bottom-left (**Left / Right**) and bottom-right (**Forward / Reverse**) pads when the control dock is collapsed for unobstructed driving.
- **Auto-Engage Manual Drive**: Pressing any directional key (`WASD` / Arrow keys) or on-screen steering/drive button now automatically switches out of Auto-Pilot and starts the simulation if paused.

### Fixed
- Corrected front-wheel steering pivot sign so steering left visibly turns the front wheels and rover heading toward the left edge of the track, and steering right turns toward the right.

## [1.0.0] - 2026-12-25

### Added
- **3D Kshitij 2027 Sandrover Arena**: Real-scale Three.js arena built from the official PDF rulebook specifications (60 cm wide):
  1. **Deep Sand** (250 cm) with loose dune ripples, timber trough, scattered pebbles, wheel sinkage, and sand dust kick-up.
  2. **Rollers** (250 cm) with 28 free-spinning uneven galvanized steel rollers and bearing shafts.
  3. **Sea-Saw** (250 cm, ±15°) with dynamic fulcrum hinge, torque tipping, and slam jolt physics.
  4. **Inclined Circular Path** (250 cm, ~15° banked curve) with swept lofted deck and structural supports.
  5. **Hanging Bridge** (100 cm, 25°) with twin gantry towers, catenary suspension cables, vertical drop hangers, and 16 sagging/swaying slats.
- **Composite Articulated Rover & Sand Box**: Multi-part procedural rover supporting `4WD` and `6WD Rocker-Bogie` layouts, Plywood/PVC/Composite chassis materials, Rubber/Knobby/Silicone tires, exact **10 × 10 × 5 cm** wooden aggregate carrier box, removable Round 1 lid, and live Round 2 open-lid sand sloshing and particle spilling.
- **Procedural PBR Assets**: Canvas-generated textures for sand, plywood, PVC, concrete engineering grid, brushed steel, knobby tire tread, checkered start/finish zones, and hurdle placards with `RoomEnvironment` studio reflections.
- **Collapsible Bottom Control Dock**: Five tabs covering **Drive & Hurdles**, **Camera & Overlays**, **Bot Designer** (with `localStorage` saved presets), **Physics & Telemetry**, and **PDF Rules & Score** (`A + B + C` scoring formula and live limit compliance checks).
