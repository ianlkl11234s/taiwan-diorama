// Terminal-specific details for the two larger regional airports.  Footprints,
// taxiways and aircraft remain owned by airfields.js / airfields.json.
import * as T from 'three';
import { bake, shapes } from './shapes.js';
import { palette } from './materials.js';

const { ceramic: ivory, glass, concrete, light: amber, roof } = palette;

function local(root, terminal) {
  const group = new T.Group();
  group.position.set(terminal.position[0], 0, terminal.position[1]);
  group.rotation.y = -terminal.angle;
  root.add(group);
  return group;
}

function awning(s, x, z, width, depth, height, color = ivory) {
  const { box, rod } = s;
  box(color, x, height, z, width, 0.75, depth);
  for (const dx of [-width * 0.43, 0, width * 0.43]) {
    rod(ivory, [x + dx, 0.3, z + depth * 0.38], [x + dx, height - 0.2, z + depth * 0.38], 0.32);
  }
}

function taichung(root, field, night) {
  const domestic = field.terminals.find((t) => t.name.includes('國內'));
  const international = field.terminals.find((t) => t.name.includes('國際'));
  for (const [terminal, internationalHall] of [
    [domestic, false],
    [international, true],
  ]) {
    if (!terminal) continue;
    const group = local(root, terminal);
    const s = shapes(group, night);
    const { box, face, rod, cyl } = s;
    const w = terminal.width;
    // A low, swept "gray-faced buzzard" roof: the real international hall's
    // published design cue, kept above its OSM footprint rather than replacing it.
    const span = internationalHall ? 7 : 5;
    const back = internationalHall ? -26 : -20;
    const front = internationalHall ? 29 : 23;
    const eave = internationalHall ? 13.5 : 11.5;
    const crown = internationalHall ? 23 : 19;
    for (let i = -span; i < span; i++) {
      const a = (i * w) / (span * 2),
        b = ((i + 1) * w) / (span * 2);
      face(0x91a9b0, [a, eave, back], [a, eave, front], [b, eave, front], [b, eave, back]);
      face(roof, [a, eave, back], [b, eave, back], [b, crown, 0], [a, crown, 0]);
      face(0xa8bbc0, [a, crown, 0], [b, crown, 0], [b, eave, front], [a, eave, front]);
    }
    for (let i = -6; i <= 6; i++) {
      const x = (i * w) / 14;
      rod(ivory, [x, eave, back], [x, crown, 0], 0.34);
      rod(ivory, [x, crown, 0], [x, eave, front], 0.34);
      box(glass, x, 7.1, front + 0.7, w / 18, 7.7, 0.7);
    }
    awning(s, 0, front + 9, w * 0.8, 13, 8.6);
    for (const x of [-w * 0.36, w * 0.36]) {
      box(0x64757a, x, 1.2, front + 17, 13, 2.1, 4.4);
      box(glass, x, 3.1, front + 17, 9.6, 1.2, 0.35);
    }
    // Roadside sign pylons and the compact forecourt; all are outside apron-side flow.
    for (const x of [-w * 0.47, w * 0.47]) {
      cyl(concrete, x, 3.4, front + 20, 0.75, 6.8, 8);
      box(night ? amber : 0x315768, x, 7.1, front + 20, 4.5, 2.3, 0.36);
    }
    bake(group);
  }
}

function kaohsiung(root, field, night) {
  const international = field.terminals.find((t) => t.name.includes('國際'));
  const domestic = field.terminals.find((t) => t.name.includes('國內'));
  if (international) {
    const group = local(root, international);
    const s = shapes(group, night);
    const { box, face, rod, cyl } = s;
    const w = international.width;
    // The existing terminal's exposed-steel, aircraft-wing character: broad
    // arrival canopy, repeated ribs and circular skylight drums.
    for (let i = -8; i < 8; i++) {
      const a = (i * w) / 16,
        b = ((i + 1) * w) / 16;
      const liftA = 19 + 2.6 * Math.cos((a / w) * Math.PI * 1.55);
      const liftB = 19 + 2.6 * Math.cos((b / w) * Math.PI * 1.55);
      face(0xb8c7c8, [a, liftA, -45], [b, liftB, -45], [b, liftB + 1.5, 43], [a, liftA + 1.5, 43]);
      if (i % 2 === 0) rod(ivory, [a, 8, -42], [a, liftA + 1.2, 40], 0.48);
    }
    for (let i = -6; i <= 6; i++) {
      const x = (i * w) / 14;
      box(glass, x, 8.2, 46, w / 20, 10.5, 0.8);
      cyl(0x385c68, x, 21.4, 2, 4.4, 0.48, 20).rotation.x = Math.PI / 2;
    }
    awning(s, 0, 62, w * 0.94, 18, 10.2, 0xe8e2d1);
    for (let i = -5; i <= 5; i++) {
      const x = (i * w) / 12;
      rod(ivory, [x, 0.4, 68], [x + 5, 9.8, 59], 0.48);
    }
    box(0x4b6470, -w * 0.36, 2, 77, 20, 3.2, 5.5);
    box(glass, -w * 0.36, 4.1, 77, 16, 1.2, 0.38);
    bake(group);
  }
  if (domestic) {
    const group = local(root, domestic);
    const s = shapes(group, night);
    const { box, rod } = s;
    const w = domestic.width;
    // Lower domestic wing: sawtooth clerestory and a continuous land-side drop-off canopy.
    for (let i = -9; i < 9; i++) {
      const a = (i * w) / 18,
        b = ((i + 1) * w) / 18;
      box(i % 2 ? 0xaeb9b7 : 0x91a5aa, (a + b) / 2, 15, 2, w / 18 - 0.7, 1.1, 25);
      box(glass, (a + b) / 2, 12.1, 24, w / 22, 4.2, 0.7);
    }
    awning(s, 0, 35, w * 0.94, 11, 7.6);
    for (let i = -5; i <= 5; i++) rod(ivory, [(i * w) / 12, 0.4, 38], [(i * w) / 12, 7.2, 31], 0.3);
    bake(group);
  }
}

export function regionalDetails(group, field, id, night) {
  if (id === 'RCMQ') taichung(group, field, night);
  if (id === 'RCKH') kaohsiung(group, field, night);
}
