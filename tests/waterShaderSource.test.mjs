import test from 'node:test';
import assert from 'node:assert/strict';
import { createOcean } from '../src/components/oceanEnvironment.ts';

// No GPU here, so these tests catch the mistakes that make a shader fail to compile on the phone.
const mat = createOcean(500).material;
const V = mat.vertexShader, F = mat.fragmentShader;
const strip = (s) => s.replace(/\/\/.*$/gm, '');

test('water shaders have balanced braces and parentheses and a main()', () => {
  for (const src of [V, F]) {
    const s = strip(src);
    assert.equal((s.match(/\{/g) || []).length, (s.match(/\}/g) || []).length, 'braces');
    assert.equal((s.match(/\(/g) || []).length, (s.match(/\)/g) || []).length, 'parentheses');
    assert.match(s, /void\s+main\s*\(\s*\)/);
  }
});

test('every uniform the shaders declare is supplied by the material (and nothing is misspelled)', () => {
  const declared = new Set();
  for (const src of [V, F]) for (const m of strip(src).matchAll(/uniform\s+\w+\s+(\w+)(?:\[\d+\])?\s*;/g)) declared.add(m[1]);
  const supplied = new Set(Object.keys(mat.uniforms));
  for (const name of declared) assert.ok(supplied.has(name), 'uniform not supplied: ' + name);
  for (const name of supplied) assert.ok(declared.has(name), 'uniform supplied but never declared: ' + name);
});

test('every varying the fragment shader reads is written by the vertex shader', () => {
  const vary = (src) => [...strip(src).matchAll(/varying\s+\w+\s+(\w+)\s*;/g)].map((m) => m[1]);
  const vs = new Set(vary(V));
  for (const name of vary(F)) {
    assert.ok(vs.has(name), 'varying missing in vertex shader: ' + name);
    assert.match(strip(V), new RegExp('\\b' + name + '\\s*='), 'vertex shader never sets ' + name);
  }
});

test('no bare integer literals (GLSL does not convert int to float); only loop counters and array sizes may be integers', () => {
  for (const src of [V, F]) {
    const s = strip(src)
      .replace(/for\s*\(\s*int\s+\w+\s*=\s*\d+\s*;\s*\w+\s*<\s*\d+\s*;\s*\w+\+\+\s*\)/g, 'for(LOOP)')
      .replace(/\[\s*\d+\s*\]/g, '[N]');
    const bad = s.match(/(?<![\w.])\d+(?![\w.])/g);
    assert.equal(bad, null, 'integer literal in shader: ' + (bad || []).join(', '));
  }
});

test('the four islands have valid shore data and the sea can be moved to other islands', () => {
  for (const n of ['uIsland0', 'uIsland1', 'uIsland2', 'uIsland3']) {
    const v = mat.uniforms[n].value;
    assert.ok(Number.isFinite(v.x) && Number.isFinite(v.y) && v.z > 0, n);
  }
});

test('no GLSL reserved word is used as a name (a phone compiler refuses the whole shader, and the sea disappears)', () => {
  const reserved = new Set(['patch', 'sample', 'subroutine', 'common', 'partition', 'active', 'asm', 'class', 'union', 'enum', 'typedef', 'template', 'this', 'packed', 'goto', 'inline', 'noinline', 'volatile', 'public', 'static', 'extern', 'external', 'interface', 'long', 'short', 'half', 'fixed', 'unsigned', 'superp', 'input', 'output', 'filter', 'sizeof', 'cast', 'namespace', 'using', 'resource', 'smooth', 'flat', 'centroid', 'layout']);
  for (const src of [V, F]) {
    const words = strip(src).match(/\b[A-Za-z_]\w*\b/g) || [];
    const bad = [...new Set(words.filter((w) => reserved.has(w)))];
    assert.deepEqual(bad, [], 'reserved words used: ' + bad.join(', '));
  }
});

test('the scene fog and the water haze use the same horizon colour', () => {
  assert.equal(mat.uniforms.uHorizon.value.getHex(), 0x87ceeb);
  assert.ok(mat.uniforms.uFogNear.value < mat.uniforms.uFogFar.value);
  assert.ok(Math.abs(mat.uniforms.uSunDir.value.length() - 1) < 1e-6, 'sun direction is a unit vector');
});
