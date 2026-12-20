// A visual cue for an aggregate historical campus pass, not a trajectory replay.
// `event` comes from flight-profile campus_flyovers and has already been rounded.
const POSITION = {
  N: [0, -1],
  NE: [1, -1],
  E: [1, 0],
  SE: [1, 1],
  S: [0, 1],
  SW: [-1, 1],
  W: [-1, 0],
  NW: [-1, -1],
};

export function flyoverAt(event, seconds) {
  if (!event || !Number.isFinite(event.heading_deg)) return null;
  const localSeconds = ((seconds % 48) + 48) % 48;
  const speed = Number.isFinite(event.speed_bin) ? event.speed_bin : 65;
  // Faster aggregate bins cross the cue window sooner; every event remains
  // centered on 24 s so the surrounding scene has a stable timing contract.
  const duration = Math.max(18, Math.min(42, (36 * 65) / speed));
  const visible = Math.abs(localSeconds - 24) <= duration / 2;
  const [rx, rz] = POSITION[event.relative_position] || [0, 0];
  const radians = (event.heading_deg * Math.PI) / 180;
  const dx = Math.sin(radians),
    dz = -Math.cos(radians);
  const lateral = (rx * dz - rz * dx) * 0.22;
  const progress = (localSeconds - (24 - duration / 2)) / duration;
  const distance = (progress - 0.5) * 2.5;
  const height = event.altitude_bin === '150–999' ? 0.46 : event.altitude_bin === '1000–2499' ? 0.7 : 0.94;
  return {
    x: dx * distance + dz * lateral,
    y: height,
    z: dz * distance - dx * lateral,
    heading_rad: radians,
    progress,
    visible,
  };
}

export function createFlyover(event, apply) {
  if (typeof apply !== 'function') throw new TypeError('apply must be a function');
  return {
    seek(seconds) {
      const state = flyoverAt(event, seconds);
      if (state) apply(state);
      return state;
    },
  };
}

// Opt-in only. Compress the displayed altitude so the campus stays in frame.
// This aircraft is a visual marker, not an inferred make or registration.
export async function attachFlyover(layer, span, event, night) {
  if (!event || !Number.isFinite(event.heading_deg)) return;
  const { jet } = await import('./jet.js');
  const model = jet(night, 1, true);
  model.name = 'observed-pass';
  model.getObjectByName('gear').visible = false;
  model.visible = false;
  layer.group.add(model);
  const pass = createFlyover(event, ({ x, z, y, heading_rad, visible }) => {
    model.visible = visible;
    model.position.set(span * x, span * y * 0.21, span * z);
    model.rotation.y = Math.PI / 2 - heading_rad;
  });
  const original = layer.seek;
  layer.seek = (t) => {
    original(t);
    pass.seek(t);
  };
  layer.seek(0);
}
