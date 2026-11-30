import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findRoute, distance } from '../src/routing/router.ts';
import type { Network, Coordinate } from '../src/routing/router.ts';

const corner: Network = { nodes: [[0, 0], [.001, 0], [.001, .001]], edges: [{ a: 0, b: 1 }, { a: 1, b: 2, stairs: true }] };
test('follows connected paths around a corner instead of cutting diagonally', () => {
  const route = findRoute(corner, [0, 0], [.001, .001]);
  assert.ok(route.distance > distance([0, 0], [.001, .001]) * 1.3);
  assert.ok(route.coordinates.some(p => p[0] === .001 && p[1] === 0));
  assert.equal(route.hasSteps, true);
});
test('endpoints on one edge use only the intervening segment', () => {
  const route = findRoute(corner, [.0002, 0], [.0008, 0]);
  assert.ok(Math.abs(route.distance - 66.7) < 1);
  assert.equal(route.hasSteps, false);
});
test('disconnected components, remote points, identical places fail explicitly', () => {
  const disconnected: Network = { nodes: [[0, 0], [.001, 0], [0, .002], [.001, .002]], edges: [{a: 0, b: 1}, {a: 2, b: 3}] };
  assert.throws(() => findRoute(disconnected, [0, 0], [.001, .002]), /conexão/);
  assert.throws(() => findRoute(corner, [1, 1], [.001, .001]), /caminho mapeado/);
  assert.throws(() => findRoute(corner, [0, 0], [0, 0]), /mesmo local/);
  assert.throws(() => findRoute({nodes: [], edges: []}, [0, 0], [1, 1]), /caminho mapeado/);
});
test('all registered campus places have routes, with bounded approximate accesses', () => {
  const network: Network = JSON.parse(readFileSync(new URL('../src/routing/network.json', import.meta.url), 'utf8'));
  const places = JSON.parse(readFileSync(new URL('../public/pins.geojson', import.meta.url), 'utf8')).features;
  let pairs = 0;
  for (let i = 0; i < places.length; i++) for (let j = i + 1; j < places.length; j++) {
    const from = places[i].geometry.coordinates as Coordinate, to = places[j].geometry.coordinates as Coordinate;
    if (distance(from, to) < 2) continue;
    const forward = findRoute(network, from, to), back = findRoute(network, to, from);
    assert.ok(Number.isFinite(forward.distance));
    assert.ok(forward.startOffset <= 70 && forward.endOffset <= 70);
    assert.ok(Math.abs(forward.distance - back.distance) < .01);
    assert.ok(forward.coordinates.every(p => p.every(Number.isFinite)));
    pairs++;
  }
  assert.ok(pairs >= 190);
});
