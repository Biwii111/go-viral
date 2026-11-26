import { DurableObject } from 'cloudflare:workers';

const CHARACTERS = [
  { id: 'fitness', name: 'Fitness', color: '#D90000', ink: '#FFFFFF' },
  { id: 'food', name: 'Food', color: '#E78000', ink: '#FFFFFF' },
  { id: 'gaming', name: 'Gaming', color: '#7301D5', ink: '#FFFFFF' },
  { id: 'travel', name: 'Travel', color: '#6A9DFA', ink: '#FFFFFF' },
  { id: 'beauty', name: 'Beauty', color: '#FFA1FA', ink: '#262528' },
  { id: 'culture', name: 'Culture', color: '#27B900', ink: '#FFFFFF' },
];

const DEFAULT_MILESTONES = [
  { id: 'bronze', label: 'Bronze Button', threshold: 2500 },
  { id: 'silver', label: 'Silver Button', threshold: 5000 },
  { id: 'gold', label: 'Gold Button', threshold: 7500 },
  { id: 'diamond', label: 'Diamond Button', threshold: 10000 },
  { id: 'ruby', label: 'Ruby Legend', threshold: 15000 },
];

const BOT_HANDLES = {
  fitness: '@IronPulse',
  food: '@CrispyBite',
  gaming: '@PixelClutch',
  travel: '@NomadJet',
  beauty: '@VelvetGlow',
  culture: '@CinemaLore',
};

function randomHex(bytes = 8) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return [...arr].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function generateRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function sanitizeName(raw, fallback = 'Creator') {
  const trimmed = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 20);
  return trimmed || fallback;
}

function jsonResponse(status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function serializeRoom(room, viewerToken = null) {
  const sortedBySubs = [...room.players].sort((a, b) => {
    if (b.subs !== a.subs) return b.subs - a.subs;
    return a.joinedAt - b.joinedAt;
  });

  const rankMap = new Map();
  let currentRank = 1;
  sortedBySubs.forEach((p, idx) => {
    if (idx > 0 && p.subs < sortedBySubs[idx - 1].subs) {
      currentRank = idx + 1;
    }
    rankMap.set(p.id, currentRank);
  });

  const leaderSubs = sortedBySubs[0]?.subs ?? room.startingSubs;

  return {
    code: room.code,
    version: room.version || 1,
    status: room.status,
    round: room.round,
    totalRounds: room.totalRounds,
    startingSubs: room.startingSubs,
    milestones: room.milestones,
    hostId: room.hostId,
    lastEvent: room.lastEvent,
    updatedAt: room.updatedAt,
    meId: viewerToken ? (room.players.find((p) => p.token === viewerToken)?.id ?? null) : null,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      characterId: p.characterId,
      isBot: Boolean(p.isBot),
      subs: p.subs,
      peakSubs: p.peakSubs,
      biggestGain: p.biggestGain,
      totalMoves: p.totalMoves,
      unlockedMilestones: p.unlockedMilestones,
      rank: rankMap.get(p.id) ?? 1,
      gapToLeader: p.subs - leaderSubs,
      canUndo: p.history.length > 0,
      history: p.history.slice(-15).reverse(),
      joinedAt: p.joinedAt,
    })),
  };
}

function computeUnlockedMilestones(subs, existing, milestones) {
  const set = new Set(existing);
  const newlyUnlocked = [];
  for (const m of milestones) {
    if (subs >= m.threshold && !set.has(m.id)) {
      set.add(m.id);
      newlyUnlocked.push(m);
    }
  }
  return { all: [...set], newlyUnlocked };
}

function createPlayer({ name, characterId = null, startingSubs = 1000, isBot = false }) {
  return {
    id: randomHex(6),
    token: randomHex(16),
    name: sanitizeName(name, 'Creator'),
    characterId,
    isBot,
    subs: startingSubs,
    peakSubs: startingSubs,
    biggestGain: 0,
    totalMoves: 0,
    unlockedMilestones: [],
    history: [],
    joinedAt: Date.now(),
  };
}

function applySubDelta(room, player, delta, note = '') {
  const cleanDelta = Math.trunc(Number(delta));
  if (!Number.isFinite(cleanDelta) || cleanDelta === 0) {
    throw new Error('Delta must be a non-zero integer.');
  }
  const prevSubs = player.subs;
  const nextSubs = Math.max(0, prevSubs + cleanDelta);
  const actualDelta = nextSubs - prevSubs;

  const prevUnlocked = [...player.unlockedMilestones];
  const { all, newlyUnlocked } = computeUnlockedMilestones(nextSubs, prevUnlocked, room.milestones);

  const entry = {
    id: randomHex(4),
    prevSubs,
    nextSubs,
    delta: actualDelta,
    prevUnlocked,
    prevPeakSubs: player.peakSubs,
    prevBiggestGain: player.biggestGain,
    note: String(note || '').slice(0, 32),
    timestamp: Date.now(),
  };

  player.subs = nextSubs;
  player.peakSubs = Math.max(player.peakSubs, nextSubs);
  if (actualDelta > player.biggestGain) {
    player.biggestGain = actualDelta;
  }
  player.totalMoves += 1;
  player.unlockedMilestones = all;
  player.history.push(entry);
  if (player.history.length > 50) {
    player.history.shift();
  }

  if (newlyUnlocked.length > 0) {
    const topMilestone = newlyUnlocked[newlyUnlocked.length - 1];
    room.lastEvent = {
      id: randomHex(4),
      type: 'milestone',
      playerId: player.id,
      playerName: player.name,
      characterId: player.characterId,
      milestone: topMilestone,
      subs: nextSubs,
      timestamp: Date.now(),
    };
  } else {
    room.lastEvent = {
      id: randomHex(4),
      type: 'subs',
      playerId: player.id,
      playerName: player.name,
      characterId: player.characterId,
      delta: actualDelta,
      subs: nextSubs,
      timestamp: Date.now(),
    };
  }
}

export class GameRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.room = null;
  }

  async loadRoom() {
    if (!this.room) {
      this.room = (await this.ctx.storage.get('room')) || null;
    }
    return this.room;
  }

  async saveAndBroadcast(room) {
    room.version = (room.version || 1) + 1;
    room.updatedAt = Date.now();
    this.room = room;
    await this.ctx.storage.put('room', room);
    await this.ctx.storage.setAlarm(Date.now() + 12 * 60 * 60 * 1000);

    for (const ws of this.ctx.getWebSockets()) {
      try {
        const tags = this.ctx.getTags(ws);
        const token = tags[0] === 'anon' ? null : tags[0];
        ws.send(JSON.stringify({ type: 'room', room: serializeRoom(room, token) }));
      } catch {}
    }
  }

  async alarm() {
    this.room = null;
    await this.ctx.storage.deleteAll();
  }

  async webSocketMessage(ws, message) {
    if (message === 'ping') {
      try { ws.send('pong'); } catch {}
    }
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch {}
  }

  async fetch(request) {
    const url = new URL(request.url);
    const routeMatch = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})(?:\/([a-z-]+))?$/);
    const subroute = routeMatch ? (routeMatch[2] || '') : (url.searchParams.get('_subroute') || '');

    // Initialize brand-new room
    if (request.method === 'POST' && subroute === 'init') {
      const existing = await this.loadRoom();
      if (existing) {
        return jsonResponse(409, { error: 'Room code collision' });
      }
      const body = await request.json().catch(() => ({}));
      const code = String(body.code || 'ABCD').toUpperCase();
      const totalRounds = Math.max(0, Math.min(30, Math.trunc(Number(body.totalRounds ?? 0))));
      const startingSubs = Math.max(0, Math.min(100000, Math.trunc(Number(body.startingSubs ?? 1000))));
      const hostName = sanitizeName(body.name, 'Creator 1');
      const preferredChar = CHARACTERS.some((c) => c.id === body.characterId) ? body.characterId : null;

      const host = createPlayer({
        name: hostName,
        characterId: preferredChar,
        startingSubs,
      });

      const room = {
        code,
        version: 1,
        status: 'lobby',
        round: 1,
        totalRounds,
        startingSubs,
        milestones: DEFAULT_MILESTONES.map((m) => ({ ...m })),
        hostId: host.id,
        players: [host],
        lastEvent: null,
        updatedAt: Date.now(),
      };

      this.room = room;
      await this.ctx.storage.put('room', room);
      await this.ctx.storage.setAlarm(Date.now() + 12 * 60 * 60 * 1000);

      return jsonResponse(201, {
        token: host.token,
        playerId: host.id,
        room: serializeRoom(room, host.token),
      });
    }

    const room = await this.loadRoom();
    if (!room) {
      return jsonResponse(404, { error: 'Room not found. Check the 4-letter code.' });
    }

    // WebSocket upgrade
    if (subroute === 'ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket Upgrade', { status: 426 });
      }
      const token = url.searchParams.get('token') || null;
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server, [token || 'anon']);
      server.send(JSON.stringify({ type: 'room', room: serializeRoom(room, token) }));
      return new Response(null, { status: 101, webSocket: client });
    }

    // GET room snapshot (with ?v=<version> 204 delta optimization)
    if (request.method === 'GET' && !subroute) {
      const token = url.searchParams.get('token') || request.headers.get('x-player-token') || null;
      const knownVersion = Number(url.searchParams.get('v') || 0);
      if (knownVersion > 0 && knownVersion >= (room.version || 1)) {
        return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
      }
      return jsonResponse(200, { room: serializeRoom(room, token) });
    }

    // POST join
    if (request.method === 'POST' && subroute === 'join') {
      const body = await request.json().catch(() => ({}));
      const existingToken = body.token ? String(body.token) : null;

      if (existingToken) {
        const existing = room.players.find((p) => p.token === existingToken);
        if (existing) {
          if (body.name) existing.name = sanitizeName(body.name, existing.name);
          await this.saveAndBroadcast(room);
          return jsonResponse(200, {
            token: existing.token,
            playerId: existing.id,
            room: serializeRoom(room, existing.token),
          });
        }
      }

      if (room.players.length >= 6) {
        return jsonResponse(400, { error: 'This room is full (maximum 6 players).' });
      }

      const takenChars = new Set(room.players.map((p) => p.characterId).filter(Boolean));
      let charId = null;
      if (body.characterId && CHARACTERS.some((c) => c.id === body.characterId) && !takenChars.has(body.characterId)) {
        charId = body.characterId;
      } else if (room.status === 'playing') {
        const free = CHARACTERS.find((c) => !takenChars.has(c.id));
        charId = free ? free.id : null;
      }

      const fallbackName = `Creator ${room.players.length + 1}`;
      const player = createPlayer({
        name: sanitizeName(body.name, fallbackName),
        characterId: charId,
        startingSubs: room.startingSubs,
      });

      room.players.push(player);
      await this.saveAndBroadcast(room);
      return jsonResponse(200, {
        token: player.token,
        playerId: player.id,
        room: serializeRoom(room, player.token),
      });
    }

    // POST action
    if (request.method === 'POST' && subroute === 'action') {
      const body = await request.json().catch(() => ({}));
      const token = body.token || request.headers.get('x-player-token');
      const actor = room.players.find((p) => p.token === token);
      if (!actor) {
        return jsonResponse(401, { error: 'Session expired. Please rejoin the room.' });
      }

      const isHost = actor.id === room.hostId;
      const type = String(body.type || '');

      switch (type) {
        case 'updateProfile': {
          if (typeof body.name === 'string') {
            actor.name = sanitizeName(body.name, actor.name);
          }
          if ('characterId' in body) {
            const targetChar = body.characterId;
            if (targetChar === null) {
              if (room.status === 'lobby') actor.characterId = null;
            } else {
              const valid = CHARACTERS.some((c) => c.id === targetChar);
              if (!valid) return jsonResponse(400, { error: 'Unknown character.' });
              const takenByOther = room.players.find(
                (p) => p.id !== actor.id && p.characterId === targetChar
              );
              if (takenByOther) {
                return jsonResponse(409, {
                  error: `${CHARACTERS.find((c) => c.id === targetChar)?.name} is already taken by ${takenByOther.name}.`,
                });
              }
              actor.characterId = targetChar;
            }
          }
          break;
        }

        case 'addBot': {
          if (!isHost) return jsonResponse(403, { error: 'Only the host can add bots.' });
          if (room.players.length >= 6) {
            return jsonResponse(400, { error: 'Maximum 6 players reached.' });
          }
          const taken = new Set(room.players.map((p) => p.characterId).filter(Boolean));
          const freeChar = CHARACTERS.find((c) => !taken.has(c.id));
          if (!freeChar) return jsonResponse(400, { error: 'No free characters left.' });
          const bot = createPlayer({
            name: BOT_HANDLES[freeChar.id] || `${freeChar.name} Bot`,
            characterId: freeChar.id,
            startingSubs: room.startingSubs,
            isBot: true,
          });
          room.players.push(bot);
          break;
        }

        case 'removePlayer': {
          const targetId = String(body.playerId || '');
          const idx = room.players.findIndex((p) => p.id === targetId);
          if (idx === -1) return jsonResponse(404, { error: 'Player not found.' });
          const target = room.players[idx];
          if (!isHost && target.id !== actor.id) {
            return jsonResponse(403, { error: 'Not allowed.' });
          }
          room.players.splice(idx, 1);
          if (room.players.length === 0) {
            this.room = null;
            await this.ctx.storage.deleteAll();
            return jsonResponse(200, { deleted: true });
          }
          if (room.hostId === target.id) {
            const nextHuman = room.players.find((p) => !p.isBot) || room.players[0];
            room.hostId = nextHuman.id;
          }
          break;
        }

        case 'startGame': {
          if (!isHost) return jsonResponse(403, { error: 'Only the host can start the game.' });
          const unpicked = room.players.filter((p) => !p.characterId);
          if (unpicked.length > 0) {
            return jsonResponse(400, {
              error: `Every player must choose a creator archetype before starting (${unpicked.map((p) => p.name).join(', ')}).`,
            });
          }
          if (room.players.length < 3 && !body.allowFewerPlayers) {
            return jsonResponse(400, {
              error: 'Go Viral plays with 3 to 6 creators. Add more players (or add bots / confirm solo test).',
              code: 'MIN_PLAYERS',
            });
          }
          room.status = 'playing';
          room.round = 1;
          room.lastEvent = {
            id: randomHex(4),
            type: 'start',
            timestamp: Date.now(),
          };
          break;
        }

        case 'adjustSubs': {
          if (room.status !== 'playing') {
            return jsonResponse(400, { error: 'The game is not currently active.' });
          }
          let target = actor;
          if (body.playerId && body.playerId !== actor.id) {
            const candidate = room.players.find((p) => p.id === body.playerId);
            if (!candidate || (!candidate.isBot && !isHost)) {
              return jsonResponse(403, { error: 'You can only edit your own followers.' });
            }
            target = candidate;
          }
          try {
            applySubDelta(room, target, body.delta, body.note);
          } catch (err) {
            return jsonResponse(400, { error: err.message });
          }
          break;
        }

        case 'undo': {
          if (room.status !== 'playing') {
            return jsonResponse(400, { error: 'Cannot undo outside an active game.' });
          }
          const last = actor.history.pop();
          if (!last) {
            return jsonResponse(400, { error: 'Nothing left to undo.' });
          }
          actor.subs = last.prevSubs;
          actor.unlockedMilestones = last.prevUnlocked;
          actor.peakSubs = last.prevPeakSubs;
          actor.biggestGain = last.prevBiggestGain;
          actor.totalMoves = Math.max(0, actor.totalMoves - 1);
          room.lastEvent = {
            id: randomHex(4),
            type: 'undo',
            playerId: actor.id,
            playerName: actor.name,
            subs: actor.subs,
            timestamp: Date.now(),
          };
          break;
        }

        case 'finishGame': {
          if (!isHost) return jsonResponse(403, { error: 'Only the host can end the game.' });
          room.status = 'finished';
          room.lastEvent = {
            id: randomHex(4),
            type: 'finish',
            timestamp: Date.now(),
          };
          break;
        }

        case 'resetToLobby': {
          if (!isHost) return jsonResponse(403, { error: 'Only the host can start a rematch.' });
          room.status = 'lobby';
          room.round = 1;
          room.lastEvent = null;
          for (const p of room.players) {
            p.subs = room.startingSubs;
            p.peakSubs = room.startingSubs;
            p.biggestGain = 0;
            p.totalMoves = 0;
            p.unlockedMilestones = [];
            p.history = [];
          }
          break;
        }

        default:
          return jsonResponse(400, { error: `Unknown action "${type}".` });
      }

      await this.saveAndBroadcast(room);
      return jsonResponse(200, { room: serializeRoom(room, actor.token) });
    }

    return jsonResponse(404, { error: 'Not found' });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (request.method === 'GET' && pathname === '/api/meta') {
      return jsonResponse(200, {
        publicOrigin: null,
        lanOrigin: null,
        characters: CHARACTERS,
        defaultMilestones: DEFAULT_MILESTONES,
      });
    }

    if (request.method === 'POST' && pathname === '/api/rooms') {
      const body = await request.json().catch(() => ({}));
      for (let attempt = 0; attempt < 10; attempt++) {
        const code = generateRoomCode();
        const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
        const initUrl = new URL(`/api/rooms/${code}/init`, request.url);
        const res = await stub.fetch(
          new Request(initUrl.toString(), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...body, code }),
          })
        );
        if (res.status !== 409) return res;
      }
      return jsonResponse(500, { error: 'Could not allocate room code.' });
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})(?:\/([a-z-]+))?$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const stub = env.ROOMS.get(env.ROOMS.idFromName(code));
      return stub.fetch(request);
    }

    // Serve static files from ./public
    return env.ASSETS.fetch(request);
  },
};
