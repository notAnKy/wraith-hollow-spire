# Asset credits

All third-party assets are from [Poly Haven](https://polyhaven.com/license), released under CC0.

## Surfaces (2K)
church_bricks_02, castle_brick_07, brick_wall_10, brushed_concrete, chipped_concrete, asphalt_02, cobblestone_02, brick_pavement, box_profile_metal_sheet

## Sky
modern_buildings_night (HDRI, 2K), no longer loaded by the game

## Models (1K)
fire_hydrant, metal_trash_can, exterior_aircon_unit, street_lamp_02, gothic_statue, modular_industrial_pipes_01, security_light
(also downloaded, not yet used: modular_electric_cables, modular_metal_gutter)

Rendering approach informed by [norio/tokyo-platform](https://github.com/norio/tokyo-platform) (MIT).

## Hero base (Quaternius, CC0)
- Universal Base Characters [Standard], Superhero_Male_FullBody (quaternius.itch.io/universal-base-characters)
- Universal Animation Library [Standard], UAL1_Standard.glb, 43 animations on the same rig (quaternius.itch.io/universal-animation-library)
Original zips kept in downloads/quaternius/.

## Movement
- The swing line and grip picking (src/move/swing.js) follow the approach of
  [earthtojake/swingverse](https://github.com/earthtojake/swingverse) (MIT, © earthtojake):
  a one-way rope constraint, and grips scored and forecast for the pendulum rather than taken
  from the crosshair. Rewritten for this game's box collider; no assets taken.
