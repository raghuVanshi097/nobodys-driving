import { joinRoom, roles } from 'trystero';
import { createScene } from './scene.js';
import { createRaceState, isValidRaceState, MAX_PLAYERS, RACE_DISTANCE, startRaceState, stepRace, EMPTY_INPUT } from './sim.js';
import { interpolateSnapshots, predictLocalSteering } from './netcode.js';

const APP_ID = 'nobodys-driving.friend-group.v2';
const SNAPSHOT_INTERVAL_MS = 50;
const SNAPSHOT_INTERPOLATION_MS = 100;
const MAX_REMOTE_SNAPSHOTS = 12;
const STATE_CHECKPOINT_INTERVAL_MS = 2000;
const PLAYER_COLORS = ['#a6f0cf', '#ffd66b', '#ff9878', '#b5a6ff', '#81cfff', '#fa8bc0'];
const $ = (selector) => document.querySelector(selector);

const els = {
  home: $('#home-screen'),
  lobby: $('#lobby-screen'),
  race: $('#race-screen'),
  name: $('#player-name'),
  create: $('#create-room'),
  inviteJoinWrap: $('#invite-join-wrap'),
  inviteCopy: $('#invite-copy'),
  join: $('#join-room'),
  homeError: $('#home-error'),
  lobbyError: $('#lobby-error'),
  playerList: $('#player-list'),
  playerCount: $('#player-count'),
  lobbyStatus: $('#lobby-status'),
  inviteLink: $('#invite-link'),
  copyInvite: $('#copy-invite'),
  start: $('#start-race'),
  leave: $('#leave-room'),
  raceAgain: $('#race-again'),
  backToLobby: $('#back-to-lobby'),
  result: $('#race-result'),
  resultTitle: $('#result-title'),
  resultCopy: $('#result-copy'),
  controlDeck: $('#control-deck'),
  networkLabel: $('#network-label'),
  networkDot: document.querySelector('.live-dot'),
  distance: $('#distance-value'),
  cake: $('#cake-value'),
  score: $('#score-value'),
  progress: $('#race-progress'),
  boost: $('#boost-meter-fill'),
  boostLabel: $('#boost-meter-label'),
  raceMessage: $('#race-message'),
  raceRoomLabel: $('#race-room-label'),
  toast: $('#toast'),
};

const scene = createScene($('#world'));
let room = null;
let roomState = null;
let profileState = null;
let inputAction = null;
let snapshotAction = null;
let myId = null;
let hostId = null;
let isHost = false;
let inviteUrl = '';
let localName = '';
let remoteState = createRaceState();
let hostState = null;
let inputsByUser = new Map();
let localInput = { ...EMPTY_INPUT };
let localInputHistory = [];
let remoteSnapshots = [];
let nextSnapshotSeq = 0;
let lastReceivedSnapshotSeq = -1;
let lastSnapshotReceivedAt = 0;
let lastSnapshotSentAt = 0;
let lastStateCheckpointAt = 0;
let lastUiEventId = -1;
let toastTimer = 0;
let inputHeartbeat = 0;
let rafPrevious = performance.now();

const inviteRoom = new URLSearchParams(location.search).get('room');
if (inviteRoom) {
  els.inviteJoinWrap.classList.remove('hidden');
  els.inviteCopy.textContent = 'Your friend sent you a party invite. Pick a name and jump in.';
  els.create.querySelector('span').textContent = 'CREATE MY OWN PARTY';
}

function showScreen(which) {
  els.home.classList.toggle('hidden', which !== 'home');
  els.lobby.classList.toggle('hidden', which !== 'lobby');
  els.race.classList.toggle('hidden', which !== 'race');
}

function showToast(message) {
  els.toast.textContent = message;
  els.toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => els.toast.classList.remove('visible'), 2600);
}

function setError(element, message = '') {
  element.textContent = message;
}

function randomToken(length = 12) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

function getColor(userId) {
  let hash = 0;
  for (let i = 0; i < userId.length; i += 1) hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  return PLAYER_COLORS[Math.abs(hash) % PLAYER_COLORS.length];
}

const INPUT_FLAGS = ['left', 'right', 'brace', 'boost', 'catch'];

function encodeInput(input) {
  return INPUT_FLAGS.reduce((bits, control, index) => bits | (input[control] ? 1 << index : 0), 0);
}

function sanitizeInput(input) {
  if (Number.isSafeInteger(input)) {
    return Object.fromEntries(INPUT_FLAGS.map((control, index) => [control, Boolean(input & (1 << index))]));
  }
  return Object.fromEntries(INPUT_FLAGS.map((control) => [control, Boolean(input?.[control])]));
}

function resetLocalInputHistory(at = performance.now()) {
  localInputHistory = [{ at, input: { ...localInput } }];
}

function publishInput() {
  if (!room || !myId) return;
  const clean = sanitizeInput(localInput);
  if (isHost) inputsByUser.set(myId, clean);
  else if (inputAction && hostId) inputAction.send(encodeInput(clean), { target: hostId }).catch(() => {});
}

function renderPlayers() {
  if (!profileState) return;
  const profiles = profileState.getAll() || {};
  const entries = Object.entries(profiles).map(([userId, profile]) => ({
    userId,
    name: profile?.name || 'Driver',
  }));
  if (myId && !entries.some((player) => player.userId === myId)) entries.unshift({ userId: myId, name: localName || 'Driver' });
  entries.sort((a, b) => (a.userId === hostId ? -1 : b.userId === hostId ? 1 : a.name.localeCompare(b.name)));

  els.playerList.replaceChildren();
  for (const player of entries) {
    const li = document.createElement('li');
    li.className = 'player-item';
    li.style.setProperty('--player-color', getColor(player.userId));
    const dot = document.createElement('span');
    dot.className = 'player-dot';
    const name = document.createElement('span');
    name.className = 'player-name';
    name.textContent = player.userId === myId ? `${player.name} (you)` : player.name;
    li.append(dot, name);
    if (player.userId === hostId) {
      const hostTag = document.createElement('span');
      hostTag.className = 'host-tag';
      hostTag.textContent = 'HOST';
      li.append(hostTag);
    }
    els.playerList.append(li);
  }
  if (entries.length < MAX_PLAYERS) {
    const waiting = document.createElement('li');
    waiting.className = 'waiting-item';
    waiting.textContent = entries.length === 1 ? 'Waiting for the rest of the crew…' : `${MAX_PLAYERS - entries.length} open seats. Send the invite!`;
    els.playerList.append(waiting);
  }
  els.playerCount.textContent = `${entries.length} / ${MAX_PLAYERS}`;
  els.lobbyStatus.textContent = entries.length > 1 ? `${entries.length} drivers connected. The cart is wobbling.` : 'Gather your crew. The cart is already wobbling.';
  els.start.disabled = !isHost;
  els.start.style.opacity = isHost ? '1' : '.46';
  els.start.title = isHost ? 'Start a race' : 'Only the party host can start the race';
  els.inviteLink.value = inviteUrl;
  els.raceRoomLabel.textContent = `PARTY RUN · ${entries.length} DRIVER${entries.length === 1 ? '' : 'S'}`;
}

function displayGameState(state, { updateScene = true } = {}) {
  if (!state) return;
  remoteState = state;
  if (updateScene) scene.setState(state);
  els.distance.textContent = Math.floor(state.distance || 0).toString();
  els.cake.textContent = state.cakeLayers > 0 ? Array.from({ length: 3 }, (_, index) => index < state.cakeLayers ? '♥' : '♡').join(' ') : '—';
  els.score.textContent = String(Math.floor(state.score || 0)).padStart(4, '0');
  els.progress.style.width = `${Math.max(0, Math.min(100, ((state.distance || 0) / RACE_DISTANCE) * 100))}%`;
  els.boost.style.width = `${Math.max(0, Math.min(100, (state.boostMeter || 0) * 100))}%`;
  els.boostLabel.textContent = state.isBoosting ? 'BURNING' : state.boostMeter > 0.94 ? 'READY' : `${Math.round((state.boostMeter || 0) * 100)}%`;

  const eventId = state.lastEvent?.id ?? -1;
  if (eventId !== lastUiEventId) {
    lastUiEventId = eventId;
    if (state.lastEvent?.text) els.raceMessage.textContent = state.lastEvent.text;
    else if (state.phase === 'playing') els.raceMessage.textContent = 'HOLD ON TO YOUR ICING';
  }

  const playing = state.phase === 'playing';
  els.controlDeck.classList.toggle('disabled', !playing);
  els.result.classList.toggle('hidden', state.phase !== 'finished');
  els.race.classList.toggle('has-result', state.phase === 'finished');
  els.raceAgain.disabled = !isHost;
  els.raceAgain.querySelector('span').textContent = isHost ? 'RUN IT BACK' : 'WAITING FOR HOST';
  els.backToLobby.classList.toggle('hidden', !isHost);

  if (state.phase === 'lobby') showScreen('lobby');
  else showScreen('race');

  if (state.phase === 'finished') {
    const delivered = state.distance >= RACE_DISTANCE;
    els.resultTitle.textContent = delivered ? 'CAKE DELIVERED!' : 'A DELICIOUS DISASTER';
    els.resultCopy.textContent = `${Math.floor(state.distance)} metres · ${state.cakeLayers} cake layer${state.cakeLayers === 1 ? '' : 's'} left · ${Math.floor(state.score)} points`;
  }
}

function makeInviteUrl(roomId, password) {
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('room', roomId);
  url.hash = password;
  return url.href;
}

async function connectToRoom({ host, invitedRoomId = '', password = '' }) {
  if (room) await disconnectRoom();
  localName = (els.name.value || '').trim().slice(0, 18) || `Driver ${Math.floor(Math.random() * 90 + 10)}`;
  remoteSnapshots = [];
  nextSnapshotSeq = 0;
  localInput = { ...EMPTY_INPUT };
  resetLocalInputHistory();
  lastReceivedSnapshotSeq = -1;
  lastSnapshotReceivedAt = 0;
  lastSnapshotSentAt = 0;
  lastStateCheckpointAt = 0;
  setError(els.homeError);
  setError(els.lobbyError);
  els.create.disabled = true;
  els.join.disabled = true;
  els.networkLabel.textContent = 'CONNECTING TO CREW';
  els.networkDot.classList.add('offline');

  try {
    const roomName = host ? `party-${randomToken(9)}` : invitedRoomId;
    const plugin = host ? roles({ selfAsAdmin: true }) : roles();
    room = joinRoom({
      appId: APP_ID,
      password,
      maxUsers: MAX_PLAYERS,
      use: [plugin],
    }, roomName);
    isHost = host;
    const self = await room.getSelf();
    myId = self.userId;
    hostId = host ? myId : (self.roomId.slice(self.roomId.lastIndexOf('~') + 1) || '');

    profileState = room.makeUserState('profile', { name: 'Driver' });
    profileState.set({ name: localName });
    profileState.onChange(renderPlayers, { replay: true });

    roomState = room.makeState('race', createRaceState(), { validate: isValidRaceState });
    roomState.onChange((next) => {
      if (isHost || !next || !isValidRaceState(next)) return;
      const sameRound = next.phase === 'playing' && remoteState.phase === 'playing' && next.round === remoteState.round;
      if (sameRound) {
        // Persistent state is a recovery checkpoint, not the live animation stream.
        if (performance.now() - lastSnapshotReceivedAt > 750 && next.elapsed >= remoteState.elapsed) {
          remoteSnapshots = [];
          displayGameState(next);
        }
        return;
      }
      remoteSnapshots = [];
      displayGameState(next);
    }, { replay: true });

    snapshotAction = room.makeAction('race-tick', { roles: ['admin'] });
    snapshotAction.onMessage((packet, context) => {
      if (isHost || context?.userId !== hostId || !packet || !Number.isSafeInteger(packet.seq)) return;
      if (packet.seq <= lastReceivedSnapshotSeq || !isValidRaceState(packet.state)) return;
      lastReceivedSnapshotSeq = packet.seq;
      const receivedAt = performance.now();
      lastSnapshotReceivedAt = receivedAt;
      remoteSnapshots.push({ state: packet.state, receivedAt });
      if (remoteSnapshots.length > MAX_REMOTE_SNAPSHOTS) remoteSnapshots.shift();
      // Keep the UI current, but let the render loop consume the buffered state.
      // Setting the scene directly here caused a visible snap on every packet.
      displayGameState(packet.state, { updateScene: false });
    });

    inputAction = room.makeAction('inputs');
    inputAction.onMessage((data, context) => {
      if (!isHost || !context?.userId || context.userId === myId) return;
      const input = sanitizeInput(data);
      inputsByUser.set(context.userId, input);
    });

    room.onUserJoin(({ userId }) => {
      renderPlayers();
      if (userId !== myId) showToast(`${profileState.get(userId)?.name || 'A driver'} joined the party`);
    });
    room.onUserLeave(({ userId }) => {
      inputsByUser.delete(userId);
      renderPlayers();
      showToast(`${profileState.get(userId)?.name || 'A driver'} bailed out`);
    });
    room.onError((error) => {
      console.warn('Trystero room error:', error.code, error.message);
      if (error.code === 'peer-connect-failed') showToast('A player could not connect directly. Try another network or reconnect.');
      else if (error.code === 'relay-failed') showToast('Could not reach the room-discovery relays. Try again in a moment.');
      else if (error.code === 'room-full') showToast('This party is full.');
      else if (error.code === 'decrypt-failed') showToast('That invite link is invalid or incomplete.');
    });

    if (host) {
      const reset = createRaceState();
      hostState = reset;
      await roomState.set(reset);
      lastStateCheckpointAt = performance.now();
      inviteUrl = makeInviteUrl(self.roomId, password);
    } else {
      inviteUrl = location.href;
    }

    els.networkLabel.textContent = 'P2P PARTY · LIVE';
    els.networkDot.classList.remove('offline');
    showScreen('lobby');
    renderPlayers();
    displayGameState(hostState || remoteState);
    if (host) showToast('Party created. Copy the invite link for your crew.');
    window.clearInterval(inputHeartbeat);
    inputHeartbeat = window.setInterval(() => {
      if (room && !isHost && remoteState.phase === 'playing') publishInput();
    }, 250);
  } catch (error) {
    console.error(error);
    if (room) {
      try { await room.leave(); } catch { /* ignore cleanup errors */ }
    }
    room = null;
    isHost = false;
    els.networkLabel.textContent = 'SOLO TEST DRIVE';
    els.networkDot.classList.add('offline');
    setError(els.homeError, error?.message || 'Could not join that room. Check the invite and try again.');
    showScreen('home');
  } finally {
    els.create.disabled = false;
    els.join.disabled = false;
  }
}

async function disconnectRoom() {
  window.clearInterval(inputHeartbeat);
  inputHeartbeat = 0;
  if (room) {
    try { await room.leave(); } catch { /* the peer may already be gone */ }
  }
  room = null;
  roomState = null;
  profileState = null;
  inputAction = null;
  snapshotAction = null;
  remoteSnapshots = [];
  lastReceivedSnapshotSeq = -1;
  lastSnapshotReceivedAt = 0;
  myId = null;
  hostId = null;
  isHost = false;
  inviteUrl = '';
  hostState = null;
  inputsByUser.clear();
  localInput = { ...EMPTY_INPUT };
  resetLocalInputHistory();
  remoteState = createRaceState();
  els.networkLabel.textContent = 'SOLO TEST DRIVE';
  els.networkDot.classList.add('offline');
  history.replaceState(null, '', location.pathname);
  showScreen('home');
}

function startRace() {
  if (!isHost || !roomState) return;
  inputsByUser.clear();
  localInput = { ...EMPTY_INPUT };
  resetLocalInputHistory();
  hostState = startRaceState(hostState || createRaceState());
  lastSnapshotSentAt = 0;
  lastStateCheckpointAt = performance.now();
  lastUiEventId = -2;
  for (const control of Object.keys(localInput)) updateControlButton(control, false);
  displayGameState(hostState);
  roomState.set(hostState).catch((error) => showToast(`Could not start race: ${error.message}`));
  showToast('Three… two… try not to steer into each other!');
}

function goToLobby() {
  if (!isHost || !roomState) return;
  hostState = createRaceState();
  displayGameState(hostState);
  roomState.set(hostState).catch(() => {});
}

function updateControlButton(control, pressed) {
  document.querySelectorAll(`[data-control="${control}"]`).forEach((button) => {
    button.classList.toggle('pressed', pressed);
    button.setAttribute('aria-pressed', String(pressed));
  });
}

function setControl(control, pressed) {
  if (localInput[control] === pressed) return;
  localInput[control] = pressed;
  const now = performance.now();
  localInputHistory.push({ at: now, input: { ...localInput } });
  while (localInputHistory.length > 32 || (localInputHistory.length > 1 && localInputHistory[0].at < now - 2000)) {
    localInputHistory.shift();
  }
  updateControlButton(control, pressed);
  publishInput();
}

for (const button of document.querySelectorAll('[data-control]')) {
  const control = button.dataset.control;
  button.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    try { button.setPointerCapture(event.pointerId); } catch { /* capture can fail on old browsers */ }
    setControl(control, true);
  });
  const release = (event) => {
    if (event) event.preventDefault();
    setControl(control, false);
  };
  button.addEventListener('pointerup', release);
  button.addEventListener('pointercancel', release);
  button.addEventListener('lostpointercapture', release);
  button.addEventListener('contextmenu', (event) => event.preventDefault());
}

const keyControls = new Map([
  ['ArrowLeft', 'left'], ['a', 'left'], ['A', 'left'],
  ['ArrowRight', 'right'], ['d', 'right'], ['D', 'right'],
  [' ', 'brace'], ['Shift', 'boost'], ['c', 'catch'], ['C', 'catch'],
]);
window.addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement) return;
  const control = keyControls.get(event.key);
  if (!control) return;
  event.preventDefault();
  setControl(control, true);
});
window.addEventListener('keyup', (event) => {
  const control = keyControls.get(event.key);
  if (control) setControl(control, false);
});
window.addEventListener('blur', () => {
  for (const control of Object.keys(localInput)) setControl(control, false);
});

els.create.addEventListener('click', () => {
  const password = randomToken(24);
  connectToRoom({ host: true, password });
});
els.join.addEventListener('click', () => {
  if (!inviteRoom) return;
  connectToRoom({ host: false, invitedRoomId: inviteRoom, password: location.hash.slice(1) });
});
els.start.addEventListener('click', startRace);
els.raceAgain.addEventListener('click', startRace);
els.backToLobby.addEventListener('click', goToLobby);
els.leave.addEventListener('click', disconnectRoom);
els.copyInvite.addEventListener('click', async () => {
  if (!inviteUrl) return;
  try {
    await navigator.clipboard.writeText(inviteUrl);
    els.copyInvite.textContent = 'COPIED!';
  } catch {
    els.inviteLink.select();
    document.execCommand('copy');
    els.copyInvite.textContent = 'COPIED!';
  }
  window.setTimeout(() => { els.copyInvite.textContent = 'COPY'; }, 1600);
});
els.name.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    if (inviteRoom) els.join.click();
    else els.create.click();
  }
});

function cloneRaceState(state) {
  return {
    ...state,
    obstacles: (state.obstacles || []).map((obstacle) => ({ ...obstacle })),
    lastEvent: state.lastEvent ? { ...state.lastEvent } : null,
  };
}

function interpolateRemoteState(now) {
  return interpolateSnapshots(remoteSnapshots, now, SNAPSHOT_INTERPOLATION_MS) || remoteState;
}

function updateGuestSyncIndicator(now) {
  if (!room || isHost) return;
  const stale = remoteState.phase === 'playing' && (!lastSnapshotReceivedAt || now - lastSnapshotReceivedAt > 1000);
  els.networkLabel.textContent = stale ? 'P2P PARTY · SYNC DELAY' : 'P2P PARTY · LIVE';
  els.networkDot.classList.toggle('offline', stale);
}

function gameLoop(now) {
  const dt = Math.min(0.06, Math.max(0, (now - rafPrevious) / 1000));
  rafPrevious = now;
  if (isHost && hostState?.phase === 'playing' && roomState) {
    const users = profileState?.getAll() || {};
    const ids = new Set([myId, ...Object.keys(users)]);
    const activeInputs = Array.from(ids, (id) => inputsByUser.get(id) || EMPTY_INPUT);
    const previousPhase = hostState.phase;
    stepRace(hostState, activeInputs, dt);
    scene.setState(hostState);

    if (now - lastSnapshotSentAt >= SNAPSHOT_INTERVAL_MS || hostState.phase !== previousPhase) {
      lastSnapshotSentAt = now;
      const snapshot = cloneRaceState(hostState);
      displayGameState(hostState);
      if (snapshotAction) {
        snapshotAction.send({ seq: ++nextSnapshotSeq, state: snapshot }).catch((error) => {
          console.warn('Could not send race snapshot:', error);
        });
      }

      // Keep a durable recovery point for late joiners, but do not use it as the animation stream.
      if (hostState.phase !== 'playing' || now - lastStateCheckpointAt >= STATE_CHECKPOINT_INTERVAL_MS) {
        lastStateCheckpointAt = now;
        roomState.set(snapshot).catch((error) => console.warn('Could not checkpoint race state:', error));
      }
    }
  } else if (room && !isHost) {
    if (remoteState.phase === 'playing') {
      const renderState = interpolateRemoteState(now);
      const renderAt = now - SNAPSHOT_INTERPOLATION_MS;
      scene.setState(predictLocalSteering(renderState, localInputHistory, renderAt, now));
    }
    updateGuestSyncIndicator(now);
  }
  requestAnimationFrame(gameLoop);
}

window.addEventListener('beforeunload', () => {
  if (room) room.leave();
});

scene.setState(remoteState);
requestAnimationFrame(gameLoop);
