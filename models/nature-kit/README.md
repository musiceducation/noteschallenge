# Kenney Nature Kit (wait-island rim)

Round trees, rocks, and the campfire on the world-3d **wait** island rim.

- Source: [Nature Kit 2.1](https://kenney.nl/assets/nature-kit) by Kenney (www.kenney.nl)
- License: Creative Commons Zero (CC0). See `LICENSE.txt`.
- Attribution is not required. This folder credits Kenney anyway.

Files used (official GLBs, unmodified):

- `tree_pineRoundA.glb`, `tree_pineRoundC.glb`, `tree_pineRoundE.glb`
- `rock_largeA.glb`, `rock_largeB.glb`, `rock_tallA.glb`, `rock_smallA.glb`
- `campfire_logs.glb`, `campfire_stones.glb`

The kit’s props are about 0.06–1.4 units tall. The wait scene applies one uniform scale (`KENNEY_RIM_SCALE`) so a round pine reads as a tree next to a ~2 m character. Props sit on the outer grass ring only. The middle stays open for the 50-player spawn rings (radius 16.8 and 20.6).

Kenney exports these materials with `metallicFactor: 1` and no environment map. The loader sets `metalness` to 0 and flat colors (green canopy, brown bark, grey rock, stone ring) so they stay readable in Three.js r128. Geometry is unchanged.
