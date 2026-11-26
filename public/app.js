import { renderQrSvg } from './qr.js?v=6';
import { sound } from './audio.js?v=6';

const TAB_SESSION_KEY = 'goviral_tab_session_v2';
const FALLBACK_SESSION_KEY = 'goviral_last_session_v2';
const LAST_HANDLE_KEY = 'goviral_last_handle_v1';

// Exact background colors sampled directly from all 6 character illustrations!
const CHARACTERS = [
  { id: 'fitness', index: '01', name: 'Fitness', color: '#D90000', fg: '#FFFFFF', textOnWhite: '#D90000', image: '/assets/characters/fitness.jpg', avatarPos: '50% 24%' },
  { id: 'food', index: '02', name: 'Food', color: '#E78000', fg: '#FFFFFF', textOnWhite: '#D47300', image: '/assets/characters/food.jpg', avatarPos: '56% 24%' },
  { id: 'gaming', index: '03', name: 'Gaming', color: '#7301D5', fg: '#FFFFFF', textOnWhite: '#7301D5', image: '/assets/characters/gaming.jpg', avatarPos: '60% 26%' },
  { id: 'travel', index: '04', name: 'Travel', color: '#6A9DFA', fg: '#FFFFFF', textOnWhite: '#4A82EA', image: '/assets/characters/travel.jpg', avatarPos: '62% 22%' },
  { id: 'beauty', index: '05', name: 'Beauty', color: '#FFA1FA', fg: '#262528', textOnWhite: '#C94AC0', image: '/assets/characters/beauty.jpg', avatarPos: '46% 24%' },
  { id: 'culture', index: '06', name: 'Culture', color: '#27B900', fg: '#FFFFFF', textOnWhite: '#229E00', image: '/assets/characters/culture.jpg', avatarPos: '62% 28%' },
];

const CHAR_BY_ID = Object.fromEntries(CHARACTERS.map((c) => [c.id, c]));

const state = {
  publicOrigin: null,
  lanOrigin: null,
  session: loadSavedSession(),
  room: null,
  ws: null,
  wsReconnectTimer: null,
  pollTimer: null,
  pollInFlight: false,
  eventSource: null,
  lastSeenEventId: null,
  lastRenderedOrder: '',
  lastRenderedMySubs: null,
  deltaTimer: null,
  toastTimer: null,
  confirmResolver: null,
};

const themeMeta = document.querySelector('meta[name="theme-color"]');

const els = {
  views: {
    home: document.getElementById('view-home'),
    lobby: document.getElementById('view-lobby'),
    game: document.getElementById('view-game'),
    podium: document.getElementById('view-podium'),
  },
  brandHomeBtn: document.getElementById('brand-home-btn'),
  headerLogoImg: document.getElementById('header-logo-img'),
  gameRoomChip: document.getElementById('game-room-chip'),
  gameRoomCode: document.getElementById('game-room-code'),
  roomPillBtn: document.getElementById('room-pill-btn'),
  topbarRoomCode: document.getElementById('topbar-room-code'),
  finishGameBtn: document.getElementById('finish-game-btn'),
  soundToggleBtn: document.getElementById('sound-toggle-btn'),
  soundIconOn: document.getElementById('sound-icon-on'),
  soundIconOff: document.getElementById('sound-icon-off'),
  eventToast: document.getElementById('event-toast'),

  // Home
  resumeBanner: document.getElementById('resume-banner'),
  resumeRoomLabel: document.getElementById('resume-room-label'),
  resumeBtn: document.getElementById('resume-btn'),
  dismissResumeBtn: document.getElementById('dismiss-resume-btn'),
  createRoomForm: document.getElementById('create-room-form'),
  hostNameInput: document.getElementById('host-name-input'),
  joinRoomForm: document.getElementById('join-room-form'),
  joinCodeInput: document.getElementById('join-code-input'),
  joinNameInput: document.getElementById('join-name-input'),

  // Lobby
  lobbyRoomCode: document.getElementById('lobby-room-code'),
  lobbyPlayerCount: document.getElementById('lobby-player-count'),
  openQrBtn: document.getElementById('open-qr-btn'),
  leaveLobbyBtn: document.getElementById('leave-lobby-btn'),
  lobbyHandleInput: document.getElementById('lobby-handle-input'),
  saveHandleBtn: document.getElementById('save-handle-btn'),
  characterGrid: document.getElementById('character-grid'),
  hostBotControls: document.getElementById('host-bot-controls'),
  addBotBtn: document.getElementById('add-bot-btn'),
  lobbyRosterList: document.getElementById('lobby-roster-list'),
  lobbyHostFooter: document.getElementById('lobby-host-footer'),
  lobbyReadyHint: document.getElementById('lobby-ready-hint'),
  startGameBtn: document.getElementById('start-game-btn'),
  lobbyGuestFooter: document.getElementById('lobby-guest-footer'),

  // Game
  myCreatorCard: document.getElementById('my-creator-card'),
  myAvatarWrap: document.getElementById('my-avatar-wrap'),
  myArchetypePill: document.getElementById('my-archetype-pill'),
  myChannelTitle: document.getElementById('my-channel-title'),
  myRankBadge: document.getElementById('my-rank-badge'),
  deltaPop: document.getElementById('delta-pop'),
  odometerDisplay: document.getElementById('odometer-display'),
  currentTrophyLabel: document.getElementById('current-trophy-label'),
  nextTrophyLabel: document.getElementById('next-trophy-label'),
  milestoneProgressbar: document.getElementById('milestone-progressbar'),
  milestoneFill: document.getElementById('milestone-fill'),
  controlsPanel: document.getElementById('controls-panel'),
  milestonesPanel: document.getElementById('milestones-panel'),
  historyPanel: document.getElementById('history-panel'),
  openCustomDeltaBtn: document.getElementById('open-custom-delta-btn'),
  undoBtn: document.getElementById('undo-btn'),
  leaderboardList: document.getElementById('leaderboard-list'),
  trophyCountLabel: document.getElementById('trophy-count-label'),
  trophiesList: document.getElementById('trophies-list'),
  historyList: document.getElementById('history-list'),

  // Podium
  winnerHeadline: document.getElementById('winner-headline'),
  winnerSubline: document.getElementById('winner-subline'),
  podiumTop3: document.getElementById('podium-top3'),
  finalStandingsList: document.getElementById('final-standings-list'),
  awardsStrip: document.getElementById('awards-strip'),
  rematchBtn: document.getElementById('rematch-btn'),
  exitToHomeBtn: document.getElementById('exit-to-home-btn'),

  // Dialogs
  qrDialog: document.getElementById('qr-dialog'),
  qrSvgTarget: document.getElementById('qr-svg-target'),
  qrRoomCode: document.getElementById('qr-room-code'),
  qrUrlDisplay: document.getElementById('qr-url-display'),
  copyLinkBtn: document.getElementById('copy-link-btn'),
  nativeShareBtn: document.getElementById('native-share-btn'),

  customModalCard: document.getElementById('custom-modal-card'),
  customDeltaDialog: document.getElementById('custom-delta-dialog'),
  customDeltaForm: document.getElementById('custom-delta-form'),
  customAmountInput: document.getElementById('custom-amount-input'),
  customNoteInput: document.getElementById('custom-note-input'),
  applyCustomLossBtn: document.getElementById('apply-custom-loss-btn'),
  applyCustomGainBtn: document.getElementById('apply-custom-gain-btn'),

  confirmDialog: document.getElementById('confirm-dialog'),
  confirmDialogTitle: document.getElementById('confirm-dialog-title'),
  confirmDialogMessage: document.getElementById('confirm-dialog-message'),
  confirmDialogOk: document.getElementById('confirm-dialog-ok'),
};

function loadSavedSession() {
  try {
    // Isolate sessions per tab via sessionStorage so multi-tab local testing never collides!
    const raw = sessionStorage.getItem(TAB_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function loadFallbackRecentSession() {
  try {
    const raw = localStorage.getItem(FALLBACK_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  state.session = session;
  try {
    if (session) {
      const serialized = JSON.stringify(session);
      sessionStorage.setItem(TAB_SESSION_KEY, serialized);
      localStorage.setItem(FALLBACK_SESSION_KEY, serialized);
      if (session.name) localStorage.setItem(LAST_HANDLE_KEY, session.name);
    } else {
      sessionStorage.removeItem(TAB_SESSION_KEY);
      localStorage.removeItem(FALLBACK_SESSION_KEY);
    }
  } catch {}
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function normalizeHandle(input) {
  const clean = String(input || '').trim();
  if (!clean) return '';
  return clean.startsWith('@') ? clean : `@${clean}`;
}

function setupDialogFallbacks() {
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = e.target === dialog && outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && e.target === dialog && outside(e, dialog)) {
          dialog.close();
        }
        pressedOutside = false;
      });
    }
  }

  els.confirmDialog.addEventListener('close', () => {
    const choice = els.confirmDialog.returnValue;
    els.confirmDialog.returnValue = '';
    if (state.confirmResolver) {
      const resolve = state.confirmResolver;
      state.confirmResolver = null;
      resolve(choice === 'confirm');
    }
  });

  els.qrDialog.addEventListener('close', () => {
    els.qrDialog.returnValue = '';
  });

  els.customDeltaDialog.addEventListener('close', () => {
    els.customDeltaDialog.returnValue = '';
  });
}

function askConfirmation({ title, message, okLabel = 'Confirm' }) {
  els.confirmDialogTitle.textContent = title;
  els.confirmDialogMessage.textContent = message;
  els.confirmDialogOk.textContent = okLabel;
  els.confirmDialog.showModal();
  return new Promise((resolve) => {
    state.confirmResolver = resolve;
  });
}

function showToast(text, duration = 3000) {
  clearTimeout(state.toastTimer);
  els.eventToast.textContent = text;
  els.eventToast.hidden = false;
  state.toastTimer = setTimeout(() => {
    els.eventToast.hidden = true;
  }, duration);
}

function updateSoundIcon() {
  const muted = sound.muted;
  els.soundToggleBtn.dataset.muted = String(muted);
  els.soundToggleBtn.setAttribute('aria-label', muted ? 'Unmute sound effects' : 'Mute sound effects');
  els.soundIconOn.hidden = muted;
  els.soundIconOff.hidden = !muted;
}

function showView(viewName) {
  document.body.dataset.stage = viewName;
  for (const [key, node] of Object.entries(els.views)) {
    node.hidden = key !== viewName;
  }

  const isGame = viewName === 'game';
  const isPodium = viewName === 'podium';

  // In Gameplay, hide the colored logo header so ONLY your character's color commands the screen
  els.brandHomeBtn.hidden = isGame;
  els.gameRoomChip.hidden = !isGame;
  els.roomPillBtn.hidden = isGame || viewName === 'home' || !state.room;

  if (!isGame) {
    els.headerLogoImg.src = isPodium ? '/assets/logo-pink.png' : '/assets/logo-sky.png';
  }

  if (themeMeta) {
    themeMeta.content = isGame ? '#FAF9F7' : isPodium ? '#B06DA6' : '#5BA6D6';
  }

  const isHostInGame =
    isGame &&
    state.room &&
    state.room.meId &&
    state.room.meId === state.room.hostId;
  els.finishGameBtn.hidden = !isHostInGame;
}

// ============================================================================
// API & REAL-TIME STREAM
// ============================================================================

async function apiPost(url, payload) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.code = data.code;
    err.status = res.status;
    throw err;
  }
  return data;
}

async function sendAction(type, extra = {}) {
  if (!state.room || !state.session) return null;
  const data = await apiPost(`/api/rooms/${state.room.code}/action`, {
    token: state.session.token,
    type,
    ...extra,
  });
  if (data.deleted) {
    disconnectStream();
    saveSession(null);
    state.room = null;
    showView('home');
    return null;
  }
  applyRoomSnapshot(data.room);
  return data.room;
}

function disconnectStream() {
  clearTimeout(state.wsReconnectTimer);
  state.wsReconnectTimer = null;

  if (state.pollTimer) {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }

  if (state.ws) {
    const sock = state.ws;
    state.ws = null;
    sock.onclose = null;
    try { sock.close(); } catch {}
  }

  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
}

function openRoomWebSocket(code, token) {
  if (!state.session || state.session.code !== code) return;
  try {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/api/rooms/${encodeURIComponent(code)}/ws?token=${encodeURIComponent(token)}`;
    const ws = new WebSocket(wsUrl);
    state.ws = ws;

    ws.addEventListener('message', (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'room' && msg.room) {
          applyRoomSnapshot(msg.room);
        }
      } catch {}
    });

    ws.onclose = () => {
      if (state.ws === ws) state.ws = null;
      if (state.session && state.session.code === code) {
        clearTimeout(state.wsReconnectTimer);
        state.wsReconnectTimer = setTimeout(() => openRoomWebSocket(code, token), 1800);
      }
    };

    ws.onerror = () => {
      try { ws.close(); } catch {}
    };
  } catch {}
}

async function pollRoomDelta() {
  if (state.pollInFlight || !state.session?.code || !state.session?.token) return;

  state.pollInFlight = true;
  try {
    const knownVersion = state.room?.code === state.session.code ? (state.room.version || 0) : 0;
    const res = await fetch(
      `/api/rooms/${encodeURIComponent(state.session.code)}?token=${encodeURIComponent(state.session.token)}&v=${knownVersion}&t=${Date.now()}`,
      { cache: 'no-store' }
    );
    if (res.status === 200) {
      const data = await res.json();
      if (data.room) applyRoomSnapshot(data.room);
    }
  } catch {
  } finally {
    state.pollInFlight = false;
  }
}

function connectStream(code, token) {
  disconnectStream();
  openRoomWebSocket(code, token);
  // Continuous 800ms delta sync works even across background/side-by-side local browser windows
  state.pollTimer = setInterval(pollRoomDelta, 800);
}

async function refreshRoomSnapshot() {
  if (!state.session?.code || !state.session?.token) return;
  try {
    const res = await fetch(
      `/api/rooms/${encodeURIComponent(state.session.code)}?token=${encodeURIComponent(state.session.token)}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return;
    const data = await res.json();
    if (data.room) applyRoomSnapshot(data.room);
  } catch {}
}

// ============================================================================
// ODOMETER
// ============================================================================

function renderOdometer(subs) {
  const formatted = formatNumber(Math.max(0, subs));
  els.odometerDisplay.setAttribute('aria-label', `${formatted} followers`);

  const chars = [...formatted];
  const totalLen = chars.length;

  const descriptors = chars.map((ch, idx) => {
    const fromRight = totalLen - 1 - idx;
    if (ch === ',') return { key: `sep-${fromRight}`, isDigit: false };
    return { key: `d-${fromRight}`, isDigit: true, value: Number(ch) };
  });

  const existingByKey = new Map();
  for (const child of [...els.odometerDisplay.children]) {
    if (child.dataset.key) existingByKey.set(child.dataset.key, child);
  }

  const nextNodes = descriptors.map((desc) => {
    let node = existingByKey.get(desc.key);
    existingByKey.delete(desc.key);

    if (!desc.isDigit) {
      if (!node) {
        node = document.createElement('span');
        node.className = 'odo-sep';
        node.dataset.key = desc.key;
        node.setAttribute('aria-hidden', 'true');
        node.textContent = ',';
      }
      return node;
    }

    if (!node) {
      node = document.createElement('span');
      node.className = 'odo-digit-slot';
      node.dataset.key = desc.key;
      node.setAttribute('aria-hidden', 'true');
      const reel = document.createElement('span');
      reel.className = 'odo-digit-reel';
      for (let d = 0; d <= 9; d++) {
        const cell = document.createElement('span');
        cell.className = 'odo-digit-cell';
        cell.textContent = String(d);
        reel.appendChild(cell);
      }
      reel.style.setProperty('--digit', String(desc.value));
      node.appendChild(reel);
    } else {
      node.firstElementChild.style.setProperty('--digit', String(desc.value));
    }
    return node;
  });

  for (const stale of existingByKey.values()) {
    stale.remove();
  }

  nextNodes.forEach((node, idx) => {
    if (els.odometerDisplay.children[idx] !== node) {
      els.odometerDisplay.insertBefore(node, els.odometerDisplay.children[idx] || null);
    }
  });
}

function triggerDeltaPop(delta) {
  if (!delta) return;
  clearTimeout(state.deltaTimer);
  const sign = delta > 0 ? '+' : '–';
  els.deltaPop.textContent = `${sign}${formatNumber(Math.abs(delta))} followers`;
  els.deltaPop.dataset.sign = delta > 0 ? 'plus' : 'minus';
  state.deltaTimer = setTimeout(() => {
    els.deltaPop.dataset.sign = '';
    els.deltaPop.textContent = 'Live channel count';
  }, 2400);
}

// ============================================================================
// RENDERING ROOM STATE
// ============================================================================

function computeRoomSignature(room) {
  return JSON.stringify({
    code: room.code,
    status: room.status,
    meId: room.meId,
    hostId: room.hostId,
    eventId: room.lastEvent?.id || null,
    players: room.players.map((p) => [
      p.id,
      p.name,
      p.characterId,
      p.subs,
      p.rank,
      p.canUndo,
      p.history?.length || 0,
    ]),
  });
}

function applyRoomSnapshot(room) {
  if (
    state.room &&
    state.room.code === room.code &&
    room.version &&
    state.room.version &&
    room.version < state.room.version
  ) {
    return;
  }

  const nextSig = computeRoomSignature(room);
  if (state.lastRenderedSig === nextSig) {
    state.room = room;
    return;
  }
  state.lastRenderedSig = nextSig;

  const prevRoom = state.room;
  state.room = room;
  els.topbarRoomCode.textContent = room.code;
  els.gameRoomCode.textContent = room.code;

  const me = room.players.find((p) => p.id === room.meId) || null;
  if (me && state.session) {
    saveSession({ ...state.session, code: room.code, name: me.name });
  }

  if (room.lastEvent && room.lastEvent.id !== state.lastSeenEventId) {
    const isInitialLoad = state.lastSeenEventId === null && prevRoom === null;
    state.lastSeenEventId = room.lastEvent.id;

    if (!isInitialLoad) {
      const ev = room.lastEvent;
      if (ev.type === 'milestone') {
        sound.playMilestone();
        showToast(`${ev.playerName} unlocked ${ev.milestone.label} (${formatNumber(ev.milestone.threshold)})`, 4200);
      } else if (ev.type === 'finish') {
        sound.playFinish();
      } else if (ev.type === 'start') {
        sound.playMilestone();
        showToast('Game started — Go Viral!', 2500);
      }
    }
  }

  if (room.status === 'lobby') {
    showView('lobby');
    renderLobby(room, me);
  } else if (room.status === 'playing') {
    showView('game');
    renderGameplay(room, me);
  } else if (room.status === 'finished') {
    showView('podium');
    renderPodium(room, me);
  }
}

function renderAvatarContent(char) {
  if (!char) return '—';
  if (char.image) {
    return `<img src="${char.image}" alt="" width="96" height="96" style="--avatar-pos: ${char.avatarPos || '55% 24%'}">`;
  }
  return char.index;
}

function renderLobby(room, me) {
  const isHost = Boolean(me && me.id === room.hostId);
  els.lobbyRoomCode.textContent = room.code;
  els.lobbyPlayerCount.textContent = `${room.players.length} / 6 creators`;

  if (me && document.activeElement !== els.lobbyHandleInput) {
    els.lobbyHandleInput.value = me.name;
  }

  els.characterGrid.innerHTML = '';
  for (const char of CHARACTERS) {
    const owner = room.players.find((p) => p.characterId === char.id);
    const isMine = Boolean(me && owner && owner.id === me.id);
    const isTakenByOther = Boolean(owner && (!me || owner.id !== me.id));

    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'char-card';
    card.style.setProperty('--char-color', char.color);
    card.style.setProperty('--char-fg', char.fg);
    card.dataset.hasImage = String(Boolean(char.image));
    card.dataset.selected = String(isMine);
    card.disabled = isTakenByOther;

    const stateLabel = isMine ? 'Selected' : isTakenByOther ? 'Unavailable' : 'Available';
    const artMarkup = char.image
      ? `<img src="${char.image}" alt="" width="480" height="334">`
      : `<span class="char-monogram">${char.index}</span>
         <span class="char-placeholder-caption">Illustration</span>`;

    card.innerHTML = `
      ${isTakenByOther ? `<span class="char-taken-badge">${escapeHtml(owner.name)}</span>` : ''}
      <div class="char-card-inner">
        <div class="char-card-art">
          ${artMarkup}
        </div>
        <div class="char-card-band">
          <span class="char-card-name">${char.name}</span>
          <span class="char-card-state">${stateLabel}</span>
        </div>
      </div>
    `;

    card.addEventListener('click', async () => {
      if (isTakenByOther) return;
      sound.playTap();
      try {
        await sendAction('updateProfile', {
          characterId: isMine ? null : char.id,
        });
      } catch (err) {
        showToast(err.message);
      }
    });

    els.characterGrid.appendChild(card);
  }

  // Roster
  els.hostBotControls.hidden = !isHost || room.players.length >= 6;
  els.lobbyRosterList.innerHTML = '';
  for (const p of room.players) {
    const char = CHAR_BY_ID[p.characterId] || null;
    const li = document.createElement('li');
    li.className = 'roster-item';
    if (char) {
      li.style.setProperty('--char-color', char.color);
    }

    const tags = [];
    if (p.id === room.hostId) tags.push('Host');
    if (me && p.id === me.id) tags.push('You');
    if (p.isBot) tags.push('Bot');

    const canRemove = isHost && p.id !== me?.id;

    li.innerHTML = `
      <div class="roster-item-left">
        <span class="roster-avatar" aria-hidden="true">${renderAvatarContent(char)}</span>
        <div>
          <div class="roster-name">${escapeHtml(p.name)} ${tags.length ? `<small>(${tags.join(' · ')})</small>` : ''}</div>
          <div class="roster-sub">${char ? char.name : 'Choosing creator…'}</div>
        </div>
      </div>
      ${canRemove ? `<button type="button" class="btn btn--neutral btn--xs" data-remove-id="${p.id}">Remove</button>` : ''}
    `;

    const removeBtn = li.querySelector('[data-remove-id]');
    if (removeBtn) {
      removeBtn.addEventListener('click', async () => {
        sound.playTap();
        try {
          await sendAction('removePlayer', { playerId: p.id });
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    els.lobbyRosterList.appendChild(li);
  }

  els.lobbyHostFooter.hidden = !isHost;
  els.lobbyGuestFooter.hidden = Boolean(isHost);

  if (isHost) {
    const missingChar = room.players.filter((p) => !p.characterId);
    if (missingChar.length > 0) {
      els.lobbyReadyHint.textContent = `Waiting for ${missingChar.map((p) => p.name).join(', ')} to pick a creator.`;
      els.startGameBtn.disabled = true;
    } else if (room.players.length < 3) {
      els.lobbyReadyHint.textContent = `${room.players.length} of 3 minimum creators in room.`;
      els.startGameBtn.disabled = false;
    } else {
      els.lobbyReadyHint.textContent = `${room.players.length} creators ready.`;
      els.startGameBtn.disabled = false;
    }
  }
}

function renderGameplay(room, me) {
  if (me) {
    const char = CHAR_BY_ID[me.characterId] || CHARACTERS[0];
    // Sync every accent on the Gameplay screen strictly to YOUR character's exact background color!
    els.myCreatorCard.style.setProperty('--char-color', char.color);
    els.myCreatorCard.style.setProperty('--char-fg', char.fg);
    els.myCreatorCard.style.setProperty('--char-text', char.textOnWhite);
    els.myCreatorCard.style.setProperty('--card-color', char.color);
    els.myCreatorCard.style.setProperty('--card-fg', char.fg);
    els.controlsPanel.style.setProperty('--char-color', char.color);
    els.controlsPanel.style.setProperty('--char-fg', char.fg);
    els.milestonesPanel.style.setProperty('--char-color', char.color);
    els.historyPanel.style.setProperty('--char-color', char.color);
    els.customModalCard.style.setProperty('--card-color', char.color);
    els.customModalCard.style.setProperty('--card-fg', char.fg);

    els.myArchetypePill.textContent = char.name;
    els.myAvatarWrap.innerHTML = renderAvatarContent(char);
    els.myChannelTitle.textContent = me.name;
    els.myRankBadge.textContent = me.rank === 1 ? '#1 Leader' : `#${me.rank}`;
    els.myRankBadge.dataset.leader = String(me.rank === 1);

    if (state.lastRenderedMySubs !== null && state.lastRenderedMySubs !== me.subs) {
      triggerDeltaPop(me.subs - state.lastRenderedMySubs);
    }
    state.lastRenderedMySubs = me.subs;
    renderOdometer(me.subs);

    renderMilestoneProgress(me, room.milestones);
    els.undoBtn.disabled = !me.canUndo;

    // Milestones list
    els.trophyCountLabel.textContent = `${me.unlockedMilestones.length} / ${room.milestones.length}`;
    els.trophiesList.innerHTML = '';
    for (const m of room.milestones) {
      const unlocked = me.unlockedMilestones.includes(m.id);
      const li = document.createElement('li');
      li.className = 'trophy-item';
      li.dataset.unlocked = String(unlocked);
      li.innerHTML = `
        <span class="trophy-name">${escapeHtml(m.label)}</span>
        <span class="trophy-req">${formatNumber(m.threshold)}</span>
      `;
      els.trophiesList.appendChild(li);
    }

    // History log
    els.historyList.innerHTML = '';
    if (!me.history || me.history.length === 0) {
      els.historyList.innerHTML = `<li class="history-empty">No changes yet.</li>`;
    } else {
      for (const h of me.history) {
        const li = document.createElement('li');
        li.className = 'history-item';
        const isPos = h.delta >= 0;
        const sign = isPos ? '+' : '–';
        const label = h.note ? escapeHtml(h.note) : `${formatNumber(h.nextSubs)} total`;
        li.innerHTML = `
          <span>${label}</span>
          <span class="history-delta" data-pos="${isPos}">${sign}${formatNumber(Math.abs(h.delta))}</span>
        `;
        els.historyList.appendChild(li);
      }
    }
  }

  // Live Ranking with View Transitions
  const sorted = [...room.players].sort((a, b) => {
    if (b.subs !== a.subs) return b.subs - a.subs;
    return a.joinedAt - b.joinedAt;
  });

  const nextOrder = sorted.map((p) => p.id).join(',');
  const doLeaderboardUpdate = () => {
    updateLeaderboardDom(els.leaderboardList, sorted, me?.id);
  };

  if (
    state.lastRenderedOrder &&
    state.lastRenderedOrder !== nextOrder &&
    document.visibilityState === 'visible' &&
    document.startViewTransition
  ) {
    try {
      document.startViewTransition(doLeaderboardUpdate);
    } catch {
      doLeaderboardUpdate();
    }
  } else {
    doLeaderboardUpdate();
  }
  state.lastRenderedOrder = nextOrder;
}

function updateLeaderboardDom(listEl, sorted, meId) {
  const existing = new Map();
  for (const li of [...listEl.children]) {
    if (li.dataset.playerId) existing.set(li.dataset.playerId, li);
  }

  sorted.forEach((p, index) => {
    const char = CHAR_BY_ID[p.characterId] || CHARACTERS[0];
    let li = existing.get(p.id);
    existing.delete(p.id);

    if (!li) {
      li = document.createElement('li');
      li.className = 'leaderboard-row';
      li.dataset.playerId = p.id;
      if (listEl === els.leaderboardList) {
        li.style.viewTransitionName = `lb-player-${p.id}`;
      }
    }

    li.dataset.me = String(p.id === meId);
    li.dataset.rank = String(p.rank);
    li.style.setProperty('--char-color', char.color);

    const gapText = p.rank === 1 ? 'Leader' : `${formatNumber(p.gapToLeader)}`;

    li.innerHTML = `
      <div class="lb-left">
        <span class="lb-rank">${p.rank}</span>
        <span class="lb-avatar" aria-hidden="true">${renderAvatarContent(char)}</span>
        <div>
          <div class="lb-name">
            <span>${escapeHtml(p.name)}</span>
            ${p.id === meId ? '<small>(You)</small>' : ''}
          </div>
          <div class="lb-meta">${char.name}</div>
        </div>
      </div>
      <div class="lb-right">
        <div class="lb-subs">${formatNumber(p.subs)}</div>
        <div class="lb-gap">${gapText}</div>
      </div>
    `;

    if (listEl.children[index] !== li) {
      listEl.insertBefore(li, listEl.children[index] || null);
    }
  });

  for (const stale of existing.values()) {
    stale.remove();
  }
}

function renderMilestoneProgress(me, milestones) {
  const subs = me.subs;
  let prevThreshold = 0;
  let currentLabel = 'Next milestone:';
  let nextMilestone = null;

  for (const m of milestones) {
    if (subs >= m.threshold) {
      prevThreshold = m.threshold;
      currentLabel = `${m.label}:`;
    } else {
      nextMilestone = m;
      break;
    }
  }

  els.currentTrophyLabel.textContent = currentLabel;
  if (!nextMilestone) {
    els.nextTrophyLabel.textContent = 'All milestones unlocked.';
    els.milestoneFill.style.setProperty('--progress', '100%');
    els.milestoneProgressbar.setAttribute('aria-valuenow', '100');
  } else {
    const remaining = Math.max(0, nextMilestone.threshold - subs);
    const span = Math.max(1, nextMilestone.threshold - prevThreshold);
    const pct = Math.max(0, Math.min(100, Math.round(((subs - prevThreshold) / span) * 100)));
    els.nextTrophyLabel.textContent = `${formatNumber(remaining)} followers to ${nextMilestone.label} (${formatNumber(nextMilestone.threshold)}).`;
    els.milestoneFill.style.setProperty('--progress', `${pct}%`);
    els.milestoneProgressbar.setAttribute('aria-valuenow', String(pct));
  }
}

function renderPodium(room, me) {
  const isHost = Boolean(me && me.id === room.hostId);
  const sorted = [...room.players].sort((a, b) => {
    if (b.subs !== a.subs) return b.subs - a.subs;
    return a.joinedAt - b.joinedAt;
  });

  const winner = sorted[0];
  if (winner) {
    const wChar = CHAR_BY_ID[winner.characterId] || CHARACTERS[0];
    els.winnerHeadline.textContent = `${winner.name} GOES VIRAL`;
    els.winnerSubline.textContent = `#1 ${wChar.name} Creator · ${formatNumber(winner.subs)} followers`;
  }

  els.podiumTop3.innerHTML = '';
  sorted.slice(0, 3).forEach((p) => {
    const char = CHAR_BY_ID[p.characterId] || CHARACTERS[0];
    const card = document.createElement('div');
    card.className = 'viral-card viral-card--featured';
    card.style.setProperty('--card-color', char.color);
    card.style.setProperty('--card-fg', char.fg);
    card.innerHTML = `
      <div class="viral-card-frame">
        <div class="viral-card-body viral-card-body--center" style="padding: 18px 14px;">
          <span class="podium-avatar" aria-hidden="true">${renderAvatarContent(char)}</span>
          <strong>${escapeHtml(p.name)}</strong>
          <div class="podium-spot-subs">${formatNumber(p.subs)}</div>
        </div>
        <div class="viral-card-band" style="padding: 8px 14px; text-align: center;">
          <strong>#${p.rank}</strong> ${char.name}
        </div>
      </div>
    `;
    els.podiumTop3.appendChild(card);
  });

  updateLeaderboardDom(els.finalStandingsList, sorted, me?.id);

  const biggestSpike = [...room.players].sort((a, b) => b.biggestGain - a.biggestGain)[0];
  const highestPeak = [...room.players].sort((a, b) => b.peakSubs - a.peakSubs)[0];

  els.awardsStrip.innerHTML = '';
  const awards = [];
  if (biggestSpike && biggestSpike.biggestGain > 0) {
    awards.push({
      title: 'Biggest Single Hit',
      value: `${biggestSpike.name} (+${formatNumber(biggestSpike.biggestGain)})`,
    });
  }
  if (highestPeak) {
    awards.push({
      title: 'Peak Followers',
      value: `${highestPeak.name} (${formatNumber(highestPeak.peakSubs)})`,
    });
  }

  for (const a of awards) {
    const div = document.createElement('div');
    div.className = 'award-pill';
    div.innerHTML = `
      <div class="award-title">${escapeHtml(a.title)}</div>
      <div class="award-holder">${escapeHtml(a.value)}</div>
    `;
    els.awardsStrip.appendChild(div);
  }

  els.rematchBtn.hidden = !isHost;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// ============================================================================
// QR INVITE MODAL
// ============================================================================

function getShareableRoomUrl(code) {
  const isLocalOrLan =
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(window.location.hostname);
  let baseOrigin = window.location.origin;
  if (isLocalOrLan) {
    if (state.publicOrigin) baseOrigin = state.publicOrigin;
    else if (state.lanOrigin) baseOrigin = state.lanOrigin;
  }
  return `${baseOrigin}/?room=${encodeURIComponent(code)}`;
}

async function openQrModal() {
  if (!state.room) return;
  sound.playTap();
  try {
    const metaRes = await fetch('/api/meta');
    if (metaRes.ok) {
      const meta = await metaRes.json();
      state.publicOrigin = meta.publicOrigin || state.publicOrigin;
      state.lanOrigin = meta.lanOrigin || state.lanOrigin;
    }
  } catch {}
  const joinUrl = getShareableRoomUrl(state.room.code);
  els.qrRoomCode.textContent = state.room.code;
  els.qrUrlDisplay.textContent = joinUrl;
  els.qrSvgTarget.innerHTML = renderQrSvg(joinUrl);
  els.nativeShareBtn.hidden = !navigator.share;
  els.qrDialog.showModal();
}

// ============================================================================
// EVENTS & INIT
// ============================================================================

async function applyFollowerSwing(delta, note = '') {
  if (!delta) return;
  if (delta > 0) sound.playGain(delta);
  else sound.playLoss();

  try {
    await sendAction('adjustSubs', { delta, note });
  } catch (err) {
    showToast(err.message);
  }
}

function bindEvents() {
  setupDialogFallbacks();
  updateSoundIcon();

  els.soundToggleBtn.addEventListener('click', () => {
    sound.toggleMute();
    updateSoundIcon();
  });

  els.brandHomeBtn.addEventListener('click', () => {
    if (!state.room) {
      showView('home');
      return;
    }
    openQrModal();
  });

  els.roomPillBtn.addEventListener('click', openQrModal);
  els.gameRoomChip.addEventListener('click', openQrModal);
  els.openQrBtn.addEventListener('click', openQrModal);

  els.copyLinkBtn.addEventListener('click', async () => {
    if (!state.room) return;
    const joinUrl = getShareableRoomUrl(state.room.code);
    try {
      await navigator.clipboard.writeText(joinUrl);
      sound.playTap();
      showToast('Invite link copied.');
    } catch {
      showToast(`Room code: ${state.room.code}`);
    }
  });

  els.nativeShareBtn.addEventListener('click', async () => {
    if (!state.room || !navigator.share) return;
    const joinUrl = getShareableRoomUrl(state.room.code);
    try {
      await navigator.share({
        title: `Go Viral (${state.room.code})`,
        text: `Join our Go Viral game! Code: ${state.room.code}`,
        url: joinUrl,
      });
    } catch {}
  });

  els.joinCodeInput.addEventListener('input', () => {
    els.joinCodeInput.value = els.joinCodeInput.value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 4);
  });

  els.createRoomForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    sound.playTap();
    const name = normalizeHandle(els.hostNameInput.value);
    try {
      const data = await apiPost('/api/rooms', { name, totalRounds: 0, startingSubs: 1000 });
      saveSession({ code: data.room.code, token: data.token, name });
      state.lastSeenEventId = null;
      state.lastRenderedMySubs = null;
      state.lastRenderedSig = null;
      applyRoomSnapshot(data.room);
      connectStream(data.room.code, data.token);
      window.history.replaceState({}, '', `/?room=${data.room.code}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  els.joinRoomForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    sound.playTap();
    const code = els.joinCodeInput.value.trim().toUpperCase();
    const name = normalizeHandle(els.joinNameInput.value);
    if (code.length !== 4) {
      showToast('Enter the 4-character room code.');
      return;
    }
    try {
      const data = await apiPost(`/api/rooms/${code}/join`, { name });
      saveSession({ code: data.room.code, token: data.token, name });
      state.lastSeenEventId = null;
      state.lastRenderedMySubs = null;
      state.lastRenderedSig = null;
      applyRoomSnapshot(data.room);
      connectStream(data.room.code, data.token);
      window.history.replaceState({}, '', `/?room=${data.room.code}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  els.saveHandleBtn.addEventListener('click', async () => {
    const name = normalizeHandle(els.lobbyHandleInput.value);
    if (!name) return;
    sound.playTap();
    try {
      await sendAction('updateProfile', { name });
      showToast('Channel name updated.');
    } catch (err) {
      showToast(err.message);
    }
  });

  els.lobbyHandleInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      els.saveHandleBtn.click();
    }
  });

  els.addBotBtn.addEventListener('click', async () => {
    sound.playTap();
    try {
      await sendAction('addBot');
    } catch (err) {
      showToast(err.message);
    }
  });

  els.leaveLobbyBtn.addEventListener('click', async () => {
    sound.playTap();
    const meId = state.room?.meId;
    try {
      if (meId) await sendAction('removePlayer', { playerId: meId });
    } catch {}
    disconnectStream();
    saveSession(null);
    state.room = null;
    state.lastRenderedSig = null;
    window.history.replaceState({}, '', '/');
    showView('home');
  });

  els.startGameBtn.addEventListener('click', async () => {
    sound.playTap();
    try {
      await sendAction('startGame');
    } catch (err) {
      if (err.code === 'MIN_PLAYERS') {
        const ok = await askConfirmation({
          title: 'FEWER THAN 3 PLAYERS',
          message: 'Go Viral plays with 3 to 6 creators. Start test mode anyway?',
          okLabel: 'Start Test',
        });
        if (ok) {
          await sendAction('startGame', { allowFewerPlayers: true });
        }
      } else {
        showToast(err.message);
      }
    }
  });

  for (const btn of document.querySelectorAll('.delta-btn[data-delta]')) {
    btn.addEventListener('click', () => {
      applyFollowerSwing(Number(btn.dataset.delta));
    });
  }

  els.openCustomDeltaBtn.addEventListener('click', () => {
    sound.playTap();
    els.customNoteInput.value = '';
    els.customDeltaDialog.showModal();
  });

  for (const chip of document.querySelectorAll('.chip-btn[data-preset]')) {
    chip.addEventListener('click', () => {
      sound.playTap();
      els.customAmountInput.value = chip.dataset.preset;
    });
  }

  els.customDeltaForm.addEventListener('submit', (e) => {
    e.preventDefault();
    els.applyCustomGainBtn.click();
  });

  els.applyCustomGainBtn.addEventListener('click', async () => {
    const val = Math.abs(Math.trunc(Number(els.customAmountInput.value)));
    if (!val) return;
    const note = els.customNoteInput.value.trim();
    els.customDeltaDialog.close();
    await applyFollowerSwing(val, note);
  });

  els.applyCustomLossBtn.addEventListener('click', async () => {
    const val = Math.abs(Math.trunc(Number(els.customAmountInput.value)));
    if (!val) return;
    const note = els.customNoteInput.value.trim();
    els.customDeltaDialog.close();
    await applyFollowerSwing(-val, note);
  });

  els.undoBtn.addEventListener('click', async () => {
    sound.playUndo();
    try {
      await sendAction('undo');
      showToast('Last change undone.');
    } catch (err) {
      showToast(err.message);
    }
  });

  els.finishGameBtn.addEventListener('click', async () => {
    sound.playTap();
    const ok = await askConfirmation({
      title: 'END GAME',
      message: 'Finish the game and display the final standings on every phone?',
      okLabel: 'End Game',
    });
    if (ok) {
      await sendAction('finishGame');
    }
  });

  els.rematchBtn.addEventListener('click', async () => {
    sound.playTap();
    try {
      await sendAction('resetToLobby');
    } catch (err) {
      showToast(err.message);
    }
  });

  els.exitToHomeBtn.addEventListener('click', () => {
    sound.playTap();
    disconnectStream();
    saveSession(null);
    state.room = null;
    state.lastRenderedSig = null;
    window.history.replaceState({}, '', '/');
    showView('home');
  });

  // Resume active session banner (can restore either tab session or recent closed-tab session)
  els.resumeBtn.addEventListener('click', async () => {
    const candidate = state.session || loadFallbackRecentSession();
    if (!candidate) return;
    sound.playTap();
    state.session = candidate;
    await tryRejoinSavedSession(true);
  });

  els.dismissResumeBtn.addEventListener('click', () => {
    saveSession(null);
    els.resumeBanner.hidden = true;
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.session?.code) {
      refreshRoomSnapshot();
    }
  });
}

async function tryRejoinSavedSession(showErrors = false) {
  if (!state.session?.code || !state.session?.token) return false;
  try {
    const data = await apiPost(`/api/rooms/${state.session.code}/join`, {
      token: state.session.token,
      name: state.session.name,
    });
    saveSession({ code: data.room.code, token: data.token, name: state.session.name });
    state.lastSeenEventId = null;
    state.lastRenderedMySubs = null;
    state.lastRenderedSig = null;
    applyRoomSnapshot(data.room);
    connectStream(data.room.code, data.token);
    return true;
  } catch (err) {
    if (showErrors) showToast(err.message);
    saveSession(null);
    els.resumeBanner.hidden = true;
    return false;
  }
}

async function init() {
  bindEvents();

  const savedHandle = localStorage.getItem(LAST_HANDLE_KEY) || '';
  if (savedHandle && !state.session) {
    // Only pre-fill handle if no active tab session, and leave Join handle clear when ?room= is opened in a second local tab
  }

  try {
    const metaRes = await fetch('/api/meta');
    if (metaRes.ok) {
      const meta = await metaRes.json();
      state.publicOrigin = meta.publicOrigin || null;
      state.lanOrigin = meta.lanOrigin || null;
    }
  } catch {}

  const params = new URLSearchParams(window.location.search);
  const urlRoom = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

  // Only auto-rejoin if THIS exact browser tab (sessionStorage) already owns a seat in urlRoom!
  if (urlRoom && state.session?.code === urlRoom) {
    const rejoined = await tryRejoinSavedSession(false);
    if (rejoined) return;
  }

  if (urlRoom) {
    els.joinCodeInput.value = urlRoom;
    els.joinNameInput.focus();
  }

  const candidateResume = state.session || (!urlRoom ? loadFallbackRecentSession() : null);
  if (candidateResume?.code && candidateResume?.token) {
    try {
      const check = await fetch(
        `/api/rooms/${candidateResume.code}?token=${encodeURIComponent(candidateResume.token)}`,
        { cache: 'no-store' }
      );
      if (check.ok) {
        els.resumeRoomLabel.textContent = `Room ${candidateResume.code} · ${candidateResume.name}`;
        els.resumeBanner.hidden = false;
      }
    } catch {}
  }
}

init();
