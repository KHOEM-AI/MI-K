# People Studio

Tab **ស្ទូឌីយោ · Studio** inside KHOEM-AI 3D (next to Vehicles, People and Models).

- One person per model file: woman = `public/characters/fashion-model.glb`, man = `public/characters/man.glb`.
- A missing or non-rigged file is reported as `NOT FOUND`; no stand-in figure is drawn.
- **Import .glb** adds a rigged person for the session (needs a skeleton, not made by three.js GLTFExporter).
- Every person plays the selected clip (for example `SambaDance`), each starting at a different point.
- A person without the clip borrows the rotations of another person's clip when the bone names match
  (with or without the `mixamorig` prefix). Hips and scale are not borrowed, so the person dances on the spot.
- Camera presets (front, 3/4, side, rear, top), auto-turn, pause.

Files: `src/vehicles3d/PeopleStudio.tsx` (view), `peopleStudio.mjs` (pure helpers, tested), `realPerson.mjs`
(real person vs placeholder), `tests/peopleStudio.test.mjs`, `tests/realPerson.test.mjs`.
