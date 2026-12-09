# Animal generators (Python)

Needs: python3, numpy, scipy, scikit-image.

Rigged quadrupeds (tiger, dog, cow): one smooth skin (blended shapes + marching cubes),
34-joint (with jaw) skeleton, skin weights, and clips Idle, Walk, Run, Jump, TurnHead, LookAround, Eat, Sleep + Roar (tiger), Bark (dog), Chew (cow).

    python3 scripts/gen/rig_animals.py tiger 1.2   # writes tiger_rig.glb
    python3 scripts/gen/rig_animals.py dog   1.15
    python3 scripts/gen/rig_animals.py cow   1.2
    python3 scripts/gen/check_all.py               # validates every clip (loops, ground) and renders previews

The number is a mesh-detail multiplier (bigger = lighter file).
Elephant and fish: `elephant.py`, `fish.py` (static, not rigged).
`scripts/make-animals.mjs` must not be used for tiger, dog or cow any more.
