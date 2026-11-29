# Animal generators (Python)

Hand-tuned animals that are NOT built by `scripts/make-animals.mjs`: elephant, tiger, cow, fish.
Needs: python3, numpy, scikit-image (`pip install numpy scikit-image`).

    python3 scripts/gen/elephant.py public/models/animals/elephant.glb
    python3 scripts/gen/tiger.py    public/models/animals/tiger.glb
    python3 scripts/gen/cow.py      public/models/animals/cow.glb
    python3 scripts/gen/fish.py     public/models/animals/fish.glb   # fish needs only numpy

Elephant, tiger and cow are one smooth skin made from blended shapes (signed distance fields)
and meshed with marching cubes, so legs, neck and head join without seams.
