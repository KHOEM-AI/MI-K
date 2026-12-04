# Animal generators (Python)

Hand-tuned animals that are NOT built by `scripts/make-animals.mjs`: elephant, tiger, cow, dog, fish.
Needs: python3, numpy, scikit-image (`pip install numpy scikit-image`); fish needs only numpy.

    python3 scripts/gen/elephant.py public/models/animals/elephant.glb
    python3 scripts/gen/tiger.py    public/models/animals/tiger.glb
    python3 scripts/gen/cow.py      public/models/animals/cow.glb
    python3 scripts/gen/dog.py      public/models/animals/dog.glb
    python3 scripts/gen/fish.py     public/models/animals/fish.glb

Elephant, tiger, cow and dog are one smooth skin made from blended shapes (signed distance fields)
meshed with marching cubes, so legs, neck and head join without seams.
