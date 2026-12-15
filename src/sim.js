export const MAX_PLAYERS = 6;
export const RACE_DISTANCE = 210;
export const RACE_SECONDS = 58;

export const EMPTY_INPUT = Object.freeze({ left: false, right: false, brace: false, boost: false, catch: false });

export function createRaceState() {
  return {
    phase: 'lobby',
    distance: 0,
    lane: 0,
    speed: 0,
    wobble: 0,
    cakeLayers: 3,
    score: 0,
    bonusScore: 0,
    boostMeter: 1,
    catchCharges: 2,
    elapsed: 0,
    secondsLeft: RACE_SECONDS,
    obstacles: [],
    nextHazardAt: 22,
    rng: 18347,
    lastEvent: null,
    eventSeq: 0,
    isBoosting: false,
  };
}

export function startRaceState(previous = createRaceState()) {
  return {
    ...createRaceState(),
    phase: 'playing',
    round: (previous.round || 0) + 1,
  };
}

function random(state) {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
  return state.rng / 4294967296;
}

function event(state, type, text) {
  state.eventSeq += 1;
  state.lastEvent = { id: state.eventSeq, type, text };
}

function addHazard(state) {
  const roll = random(state);
  let kind;
  if (roll < 0.42) kind = 'cone';
  else if (roll < 0.7) kind = 'puddle';
  else if (roll < 0.88) kind = 'ramp';
  else kind = 'treat';

  const lanes = [-2.4, 0, 2.4];
  const lane = lanes[Math.floor(random(state) * lanes.length)];
  state.obstacles.push({ id: state.eventSeq + 1000 + Math.round(state.nextHazardAt * 10), at: state.nextHazardAt, lane, kind, hit: false });
  state.nextHazardAt += 15 + random(state) * 8;
}

export function stepRace(state, inputValues, dt) {
  if (state.phase !== 'playing') return state;
  const delta = Math.min(0.06, Math.max(0, dt));
  if (!delta) return state;

  const inputs = inputValues?.length ? inputValues : [EMPTY_INPUT];
  let steer = 0;
  let braceCount = 0;
  let boosting = false;
  let catching = false;
  for (const input of inputs) {
    steer += (input?.right ? 1 : 0) - (input?.left ? 1 : 0);
    if (input?.brace) braceCount += 1;
    if (input?.boost) boosting = true;
    if (input?.catch) catching = true;
  }
  steer = Math.max(-1, Math.min(1, steer));

  state.elapsed += delta;
  state.secondsLeft = Math.max(0, RACE_SECONDS - state.elapsed);
  state.lane = Math.max(-2.55, Math.min(2.55, state.lane + steer * 3.15 * delta));
  const bracing = braceCount > 0;
  state.wobble = Math.max(0, Math.min(1.35, state.wobble + Math.abs(steer) * delta * 0.46 - (bracing ? delta * 1.1 : delta * 0.12)));

  state.isBoosting = boosting && state.boostMeter > 0.02;
  if (state.isBoosting) state.boostMeter = Math.max(0, state.boostMeter - delta * 0.42);
  else state.boostMeter = Math.min(1, state.boostMeter + delta * 0.11);
  const baseSpeed = 8.3 + Math.min(state.distance / 36, 1.25);
  state.speed = baseSpeed + (state.isBoosting ? 6.1 : 0) - (state.wobble > 1 ? 1.2 : 0);
  state.distance += state.speed * delta;
  state.score = Math.max(0, Math.floor(state.distance * 18) + (state.bonusScore || 0));

  while (state.nextHazardAt < state.distance + 48 && state.nextHazardAt < RACE_DISTANCE + 6) addHazard(state);

  for (const obstacle of state.obstacles) {
    if (obstacle.hit) continue;
    const crossed = Math.abs(obstacle.at - state.distance) <= state.speed * delta + 0.28;
    const aligned = Math.abs(obstacle.lane - state.lane) < 1.05;
    if (!crossed || !aligned) continue;

    obstacle.hit = true;
    if (obstacle.kind === 'treat') {
      state.bonusScore = (state.bonusScore || 0) + 250;
      state.score = Math.floor(state.distance * 18) + state.bonusScore;
      state.boostMeter = Math.min(1, state.boostMeter + 0.22);
      state.catchCharges = Math.min(3, state.catchCharges + 1);
      event(state, 'pickup', 'SNACK SECURED  +250');
    } else if (catching && state.catchCharges > 0) {
      state.catchCharges -= 1;
      state.bonusScore = (state.bonusScore || 0) + 100;
      state.score = Math.floor(state.distance * 18) + state.bonusScore;
      event(state, 'save', 'CATCH! CAKE SAVED');
    } else {
      state.cakeLayers = Math.max(0, state.cakeLayers - 1);
      state.wobble = Math.min(1.35, state.wobble + 0.55);
      event(state, 'hit', obstacle.kind === 'puddle' ? 'ICING SLIDE!' : obstacle.kind === 'ramp' ? 'ROUGH LANDING!' : 'CONE! CONE! CONE!');
    }
  }

  state.obstacles = state.obstacles.filter((obstacle) => obstacle.at > state.distance - 8);
  if (state.distance >= RACE_DISTANCE) {
    state.distance = RACE_DISTANCE;
    state.phase = 'finished';
    event(state, 'finish', 'CAKE DELIVERED!');
  } else if (state.cakeLayers <= 0 || state.secondsLeft <= 0) {
    state.phase = 'finished';
    event(state, 'finish', state.cakeLayers <= 0 ? 'THE CAKE DID NOT SURVIVE' : 'TIME IS UP!');
  }
  return state;
}

export function isValidRaceState(value) {
  return Boolean(
    value &&
    ['lobby', 'playing', 'finished'].includes(value.phase) &&
    Number.isFinite(value.distance) &&
    Number.isFinite(value.lane) &&
    Number.isFinite(value.score) &&
    Array.isArray(value.obstacles)
  );
}
