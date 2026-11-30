export type Coordinate = [number, number];
export type Network = {
  nodes: Coordinate[];
  edges: { a: number; b: number; stairs?: boolean }[];
};
export type WalkingRoute = {
  coordinates: Coordinate[];
  distance: number;
  startOffset: number;
  endOffset: number;
  hasSteps: boolean;
};

export function distance(a: Coordinate, b: Coordinate): number {
  const rad = Math.PI / 180;
  const x = (b[0] - a[0]) * rad * Math.cos((a[1] + b[1]) * rad / 2);
  const y = (b[1] - a[1]) * rad;
  return Math.hypot(x, y) * 6371000;
}

function snap(network: Network, point: Coordinate) {
  let best: { edge: number; point: Coordinate; offset: number } | undefined;
  network.edges.forEach((edge, index) => {
    const a = network.nodes[edge.a], b = network.nodes[edge.b];
    const scale = Math.cos(point[1] * Math.PI / 180);
    const dx = (b[0] - a[0]) * scale, dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, (((point[0] - a[0]) * scale * dx) + (point[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    const projected: Coordinate = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    const offset = distance(point, projected);
    if (!best || offset < best.offset) best = { edge: index, point: projected, offset };
  });
  if (!best || best.offset > 70) throw new Error('Não há caminho mapeado perto deste local. Escolha outro ponto de partida.');
  return best;
}

// Each endpoint is projected onto a mapped segment. No connections are invented
// between disconnected paths, buildings or opposite banks of the river.
export function findRoute(network: Network, from: Coordinate, to: Coordinate): WalkingRoute {
  if (distance(from, to) < 2) throw new Error('A origem e o destino estão no mesmo local.');
  const start = snap(network, from), end = snap(network, to);
  const points = [...network.nodes, start.point, end.point];
  const s = points.length - 2, target = points.length - 1;
  const adj: { to: number; cost: number; stairs: boolean }[][] = points.map(() => []);
  const link = (a: number, b: number, stairs = false) => {
    const cost = distance(points[a], points[b]);
    adj[a].push({ to: b, cost, stairs });
    adj[b].push({ to: a, cost, stairs });
  };
  network.edges.forEach(e => link(e.a, e.b, e.stairs));
  for (const [id, endpoint] of [[s, start], [target, end]] as const) {
    const edge = network.edges[endpoint.edge];
    link(id, edge.a, edge.stairs);
    link(id, edge.b, edge.stairs);
  }
  if (start.edge === end.edge) link(s, target, network.edges[start.edge].stairs);
  const costs = points.map(() => Infinity);
  const previous = points.map(() => -1);
  const steps = points.map(() => false);
  const visited = new Set<number>();
  costs[s] = 0;
  while (true) {
    let current = -1;
    for (let i = 0; i < points.length; i++) {
      if (!visited.has(i) && Number.isFinite(costs[i]) && (current < 0 || costs[i] < costs[current])) current = i;
    }
    if (current < 0) throw new Error('Não há conexão entre esses lugares nos caminhos mapeados. Tente outra origem.');
    if (current === target) break;
    visited.add(current);
    for (const next of adj[current]) {
      const cost = costs[current] + next.cost;
      if (cost < costs[next.to]) {
        costs[next.to] = cost;
        previous[next.to] = current;
        steps[next.to] = steps[current] || next.stairs;
      }
    }
  }
  const coordinates: Coordinate[] = [];
  for (let i = target; i !== -1; i = previous[i]) coordinates.unshift(points[i]);
  return { coordinates, distance: costs[target], startOffset: start.offset, endOffset: end.offset, hasSteps: steps[target] };
}
