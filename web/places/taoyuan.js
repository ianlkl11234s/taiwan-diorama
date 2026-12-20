// Taoyuan-specific terminal and ground-service detail.
import * as T from 'three';
import { shapes, bake } from './shapes.js';

function serviceVehicle(group, color, kind, night) {
  const { box, cyl } = shapes(group, night);
  const bus = kind === 'bus';
  box(color, 0, 1.05, 0, bus ? 6.8 : 4.2, bus ? 1.8 : 1.35, 2.2);
  box(0x324e62, bus ? 1.25 : 0.8, 1.55, 0, bus ? 3.1 : 1.25, 0.64, 2.24);
  if (kind === 'fuel') cyl(0xe9e5da, -0.65, 2.05, 0, 0.86, 2.5, 12).rotation.z = Math.PI / 2;
  for (const x of [-1.25, 1.25])
    for (const z of [-0.83, 0.83]) cyl(0x222a31, x, 0.39, z, 0.32, 0.22, 10).rotation.x = Math.PI / 2;
  return bake(group);
}

// The two named halls retain their mapped footprints; these roof ribs make their distinct profiles legible at airport scale.
function terminalRoof(group, terminal, first, night) {
  const roof = new T.Group();
  roof.position.set(terminal.position[0], 0, terminal.position[1]);
  roof.rotation.y = -terminal.angle;
  const { face, rod } = shapes(roof, night);
  // Match the sampled vault exactly, including the upturned eaves at T1.
  const point = (x, u) => [
    x,
    23.87 + (first ? 16 * u * u : 12 * Math.cos((u * Math.PI) / 2)),
    terminal.depth * 0.52 * u,
  ];
  const count = first ? 7 : 5;
  for (let i = -count; i <= count; i++) {
    const x = (i * terminal.width) / (2 * count + 1);
    for (let j = -10; j < 10; j++) {
      const a = j / 10,
        b = (j + 1) / 10;
      rod(0xf2f1e9, point(x, a), point(x, b), first ? 0.52 : 0.75);
      if (i % 2 === 0 && Math.abs(a) < 0.69 && Math.abs(a) > 0.11)
        face(first ? 0x738f99 : 0x537281, point(x - 2, a), point(x + 2, a), point(x + 2, b), point(x - 2, b));
    }
  }
  group.add(bake(roof));
}

export function taoyuanDetails(root, field, night) {
  const first = field.terminals.find((terminal) => terminal.name === '第一航廈');
  const second = field.terminals.find((terminal) => terminal.name === '第二航廈');
  if (first) terminalRoof(root, first, true, night);
  if (second) terminalRoof(root, second, false, night);

  const service = new T.Group();
  root.add(service);
  service.rotation.y = 0.713;
  const lanes = new T.Group();
  const { box } = shapes(lanes, night);
  const vehicles = [
    ['bus', 0xd4d5ce, 485, 244],
    ['fuel', 0xe6e1d3, -225, 241],
    ['tug', 0xa7bbbd, -305, -351],
  ].map(([kind, color, x, z]) => {
    for (const sign of [-1, 1]) {
      box(0x8d8981, x, 0.157, z + sign * 11, 124, 0.024, 5);
      for (let i = -56; i < 60; i += 8)
        box(0xeee7d3, x + i, 0.18, z + sign * 13, 0.25, 0.025, 1.2).rotation.y = Math.PI / 2;
    }
    const vehicle = serviceVehicle(new T.Group(), color, kind, night);
    vehicle.name = 'apron-' + kind;
    service.add(vehicle);
    const points = [];
    for (const side of [1, -1])
      for (let j = 0; j <= 10; j++) {
        const a = (side * Math.PI) / 2 - (j * Math.PI) / 10;
        points.push(new T.Vector3(x + side * 62 + 11 * Math.cos(a), 0.1, z + 11 * Math.sin(a)));
      }
    // Rounded ends, straight tangents and arc-length parameterization.
    const curve = new T.CatmullRomCurve3(points, true);
    curve.arcLengthDivisions = 4096;
    return { vehicle, curve };
  });
  service.add(bake(lanes));
  return (seconds) => {
    vehicles.forEach(({ vehicle, curve }, index) => {
      const u = T.MathUtils.euclideanModulo(seconds / 48 + index * 0.37, 1);
      vehicle.position.copy(curve.getPointAt(u));
      const dir = curve.getTangentAt(u);
      vehicle.rotation.y = -Math.atan2(dir.z, dir.x);
    });
  };
}
