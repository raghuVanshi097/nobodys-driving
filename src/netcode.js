const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function interpolateSnapshots(snapshots, now, delayMs) {
  if (!snapshots.length) return null;

  const renderAt = now - delayMs;
  const first = snapshots[0];
  if (renderAt <= first.receivedAt) return first.state;

  for (let index = 1; index < snapshots.length; index += 1) {
    const before = snapshots[index - 1];
    const after = snapshots[index];
    if (renderAt > after.receivedAt) continue;

    const span = Math.max(1, after.receivedAt - before.receivedAt);
    const amount = clamp((renderAt - before.receivedAt) / span, 0, 1);
    const mix = (key) => before.state[key] + (after.state[key] - before.state[key]) * amount;
    return {
      ...after.state,
      distance: mix('distance'),
      lane: mix('lane'),
      speed: mix('speed'),
      wobble: mix('wobble'),
      boostMeter: mix('boostMeter'),
      elapsed: mix('elapsed'),
    };
  }

  const latest = snapshots[snapshots.length - 1];
  const extraSeconds = clamp((renderAt - latest.receivedAt) / 1000, 0, 0.12);
  return {
    ...latest.state,
    distance: latest.state.distance + latest.state.speed * extraSeconds,
  };
}

// Predict only this guest's steering over the interpolation buffer. The host
// remains authoritative; this is a temporary visual lead, not a network state.
export function predictLocalSteering(state, inputHistory, fromTime, toTime) {
  if (!state || toTime <= fromTime) return state;

  let input = {};
  for (const change of inputHistory) {
    if (change.at > fromTime) break;
    input = change.input;
  }

  let lane = state.lane;
  let cursor = fromTime;
  const applyUntil = (at) => {
    const steer = Number(Boolean(input.right)) - Number(Boolean(input.left));
    lane += steer * 3.15 * ((at - cursor) / 1000);
    cursor = at;
  };

  for (const change of inputHistory) {
    if (change.at <= fromTime) continue;
    if (change.at >= toTime) break;
    applyUntil(change.at);
    input = change.input;
  }
  applyUntil(toTime);

  return { ...state, lane: clamp(lane, -2.55, 2.55) };
}
