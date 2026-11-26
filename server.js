import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const PORT = Number(process.env.PORT || 3456);

export const CHARACTERS = [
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

/** @type {Map<string, any>} */
const rooms = new Map();

// Clean up stale rooms older than 12 hours
setInterval(() => {
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.updatedAt < cutoff) {
      for (const client of room.clients) {
        try { client.res.end(); } catch {}
      }
      if (room.wsClients) {
        for (const wsClient of room.wsClients) {
          try { wsClient.socket.destroy(); } catch {}
        }
      }
      rooms.delete(code);
    }
  }
}, 30 * 60 * 1000).unref();

function getLanAddress() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const net of list) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return null;
}

function generateRoomCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // unambiguous characters
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(2).toString('hex').toUpperCase();
}

function sanitizeName(raw, fallback = 'Creator') {
  const trimmed = String(raw ?? '').trim().replace(/\s+/g, ' ').slice(0, 20);
  return trimmed || fallback;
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
    status: room.status, // 'lobby' | 'playing' | 'finished'
    round: room.round,
    totalRounds: room.totalRounds, // 0 = open rounds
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

function encodeWsFrame(opcode, payloadBuffer) {
  const len = payloadBuffer.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeUInt32BE(0, 2);
    header.writeUInt32BE(len, 6);
  }
  return Buffer.concat([header, payloadBuffer]);
}

function sendWsText(socket, text) {
  const payload = Buffer.from(text, 'utf8');
  socket.write(encodeWsFrame(0x1, payload));
}

const SSE_FLUSH_PAD = `: ${' '.repeat(2048)}\n\n`;

function broadcastRoom(room) {
  room.version = (room.version || 1) + 1;
  room.updatedAt = Date.now();

  for (const client of [...room.clients]) {
    try {
      const payload = JSON.stringify(serializeRoom(room, client.token));
      client.res.write(`event: room\ndata: ${payload}\n\n${SSE_FLUSH_PAD}`);
    } catch {
      room.clients.delete(client);
    }
  }

  if (room.wsClients) {
    for (const wsClient of [...room.wsClients]) {
      try {
        const msg = JSON.stringify({ type: 'room', room: serializeRoom(room, wsClient.token) });
        sendWsText(wsClient.socket, msg);
      } catch {
        room.wsClients.delete(wsClient);
      }
    }
  }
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
    id: crypto.randomBytes(6).toString('hex'),
    token: crypto.randomBytes(16).toString('hex'),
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
    id: crypto.randomBytes(4).toString('hex'),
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
      id: crypto.randomBytes(4).toString('hex'),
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
      id: crypto.randomBytes(4).toString('hex'),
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

function parseJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 64 * 1024) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = url.pathname;

function getPublicOrigin() {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  try {
    const p = path.join(__dirname, '.public-url');
    if (fs.existsSync(p)) {
      const val = fs.readFileSync(p, 'utf8').trim().replace(/\/+$/, '');
      if (val.startsWith('https://') || val.startsWith('http://')) return val;
    }
  } catch {}
  return null;
}

    // Meta endpoint (provides public tunnel URL or LAN IP when running on localhost for QR codes)
    if (req.method === 'GET' && pathname === '/api/meta') {
      const lanIp = getLanAddress();
      const publicOrigin = getPublicOrigin();
      return sendJson(res, 200, {
        publicOrigin,
        lanOrigin: lanIp ? `http://${lanIp}:${PORT}` : null,
        characters: CHARACTERS,
        defaultMilestones: DEFAULT_MILESTONES,
      });
    }

    // Create a new room
    if (req.method === 'POST' && pathname === '/api/rooms') {
      const body = await parseJsonBody(req);
      const totalRounds = Math.max(0, Math.min(30, Math.trunc(Number(body.totalRounds ?? 10))));
      const startingSubs = Math.max(0, Math.min(100000, Math.trunc(Number(body.startingSubs ?? 1000))));
      const hostName = sanitizeName(body.name, 'Creator 1');
      const preferredChar = CHARACTERS.some((c) => c.id === body.characterId) ? body.characterId : null;

      const code = generateRoomCode();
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
        clients: new Set(),
        wsClients: new Set(),
      };

      rooms.set(code, room);
      return sendJson(res, 201, {
        token: host.token,
        playerId: host.id,
        room: serializeRoom(room, host.token),
      });
    }

    // Match /api/rooms/:code...
    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})(?:\/([a-z-]+))?$/);
    if (roomMatch) {
      const code = roomMatch[1].toUpperCase();
      const subroute = roomMatch[2] || '';
      const room = rooms.get(code);

      if (!room) {
        return sendJson(res, 404, { error: `Room "${code}" not found. Check the 4-letter code.` });
      }

      // GET room snapshot (supports ?v=<version> for zero-cost 204 delta polling)
      if (req.method === 'GET' && !subroute) {
        const token = url.searchParams.get('token') || req.headers['x-player-token'] || null;
        const knownVersion = Number(url.searchParams.get('v') || 0);
        if (knownVersion > 0 && knownVersion >= (room.version || 1)) {
          res.writeHead(204, { 'Cache-Control': 'no-store' });
          return res.end();
        }
        return sendJson(res, 200, { room: serializeRoom(room, token) });
      }

      // SSE live stream (hardened against HTTP/2 & Cloudflare proxy buffering)
      if (req.method === 'GET' && subroute === 'stream') {
        const token = url.searchParams.get('token') || null;
        req.socket?.setNoDelay(true);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, no-transform',
          'Content-Encoding': 'identity',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.flushHeaders?.();

        const client = { res, token };
        room.clients.add(client);

        res.write(`retry: 1500\n${SSE_FLUSH_PAD}event: room\ndata: ${JSON.stringify(serializeRoom(room, token))}\n\n`);

        const heartbeat = setInterval(() => {
          try {
            res.write(`: ping\n\n`);
          } catch {
            clearInterval(heartbeat);
            room.clients.delete(client);
          }
        }, 15000);

        req.on('close', () => {
          clearInterval(heartbeat);
          room.clients.delete(client);
        });
        return;
      }

      // Join room
      if (req.method === 'POST' && subroute === 'join') {
        const body = await parseJsonBody(req);
        const existingToken = body.token ? String(body.token) : null;

        if (existingToken) {
          const existing = room.players.find((p) => p.token === existingToken);
          if (existing) {
            if (body.name) existing.name = sanitizeName(body.name, existing.name);
            broadcastRoom(room);
            return sendJson(res, 200, {
              token: existing.token,
              playerId: existing.id,
              room: serializeRoom(room, existing.token),
            });
          }
        }

        if (room.players.length >= 6) {
          return sendJson(res, 400, { error: 'This room is full (maximum 6 players).' });
        }

        const takenChars = new Set(room.players.map((p) => p.characterId).filter(Boolean));
        let charId = null;
        if (body.characterId && CHARACTERS.some((c) => c.id === body.characterId) && !takenChars.has(body.characterId)) {
          charId = body.characterId;
        } else if (room.status === 'playing') {
          // Auto-assign first free archetype if joining mid-game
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
        broadcastRoom(room);
        return sendJson(res, 200, {
          token: player.token,
          playerId: player.id,
          room: serializeRoom(room, player.token),
        });
      }

      // Authenticated player/host actions
      if (req.method === 'POST' && subroute === 'action') {
        const body = await parseJsonBody(req);
        const token = body.token || req.headers['x-player-token'];
        const actor = room.players.find((p) => p.token === token);
        if (!actor) {
          return sendJson(res, 401, { error: 'Session expired. Please rejoin the room.' });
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
                if (!valid) return sendJson(res, 400, { error: 'Unknown character.' });
                const takenByOther = room.players.find(
                  (p) => p.id !== actor.id && p.characterId === targetChar
                );
                if (takenByOther) {
                  return sendJson(res, 409, {
                    error: `${CHARACTERS.find((c) => c.id === targetChar)?.name} is already taken by ${takenByOther.name}.`,
                  });
                }
                actor.characterId = targetChar;
              }
            }
            break;
          }

          case 'updateSettings': {
            if (!isHost) return sendJson(res, 403, { error: 'Only the host can change room settings.' });
            if (room.status !== 'lobby') {
              return sendJson(res, 400, { error: 'Settings can only be changed in the lobby.' });
            }
            if (body.totalRounds !== undefined) {
              room.totalRounds = Math.max(0, Math.min(30, Math.trunc(Number(body.totalRounds))));
            }
            if (body.startingSubs !== undefined) {
              const s = Math.max(0, Math.min(100000, Math.trunc(Number(body.startingSubs))));
              room.startingSubs = s;
              for (const p of room.players) {
                p.subs = s;
                p.peakSubs = s;
              }
            }
            break;
          }

          case 'addBot': {
            if (!isHost) return sendJson(res, 403, { error: 'Only the host can add bots.' });
            if (room.players.length >= 6) {
              return sendJson(res, 400, { error: 'Maximum 6 players reached.' });
            }
            const taken = new Set(room.players.map((p) => p.characterId).filter(Boolean));
            const freeChar = CHARACTERS.find((c) => !taken.has(c.id));
            if (!freeChar) return sendJson(res, 400, { error: 'No free characters left.' });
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
            if (idx === -1) return sendJson(res, 404, { error: 'Player not found.' });
            const target = room.players[idx];
            if (!isHost && target.id !== actor.id) {
              return sendJson(res, 403, { error: 'Not allowed.' });
            }
            room.players.splice(idx, 1);
            if (room.players.length === 0) {
              rooms.delete(room.code);
              return sendJson(res, 200, { deleted: true });
            }
            if (room.hostId === target.id) {
              const nextHuman = room.players.find((p) => !p.isBot) || room.players[0];
              room.hostId = nextHuman.id;
            }
            break;
          }

          case 'startGame': {
            if (!isHost) return sendJson(res, 403, { error: 'Only the host can start the game.' });
            const unpicked = room.players.filter((p) => !p.characterId);
            if (unpicked.length > 0) {
              return sendJson(res, 400, {
                error: `Every player must choose a creator archetype before starting (${unpicked.map((p) => p.name).join(', ')}).`,
              });
            }
            if (room.players.length < 3 && !body.allowFewerPlayers) {
              return sendJson(res, 400, {
                error: 'Go Viral plays with 3 to 6 creators. Add more players (or add bots / confirm solo test).',
                code: 'MIN_PLAYERS',
              });
            }
            room.status = 'playing';
            room.round = 1;
            room.lastEvent = {
              id: crypto.randomBytes(4).toString('hex'),
              type: 'start',
              timestamp: Date.now(),
            };
            break;
          }

          case 'adjustSubs': {
            if (room.status !== 'playing') {
              return sendJson(res, 400, { error: 'The game is not currently active.' });
            }
            // Allow host to adjust bots if playtesting
            let target = actor;
            if (body.playerId && body.playerId !== actor.id) {
              const candidate = room.players.find((p) => p.id === body.playerId);
              if (!candidate || (!candidate.isBot && !isHost)) {
                return sendJson(res, 403, { error: 'You can only edit your own followers.' });
              }
              target = candidate;
            }
            try {
              applySubDelta(room, target, body.delta, body.note);
            } catch (err) {
              return sendJson(res, 400, { error: err.message });
            }
            break;
          }

          case 'undo': {
            if (room.status !== 'playing') {
              return sendJson(res, 400, { error: 'Cannot undo outside an active game.' });
            }
            const last = actor.history.pop();
            if (!last) {
              return sendJson(res, 400, { error: 'Nothing left to undo.' });
            }
            actor.subs = last.prevSubs;
            actor.unlockedMilestones = last.prevUnlocked;
            actor.peakSubs = last.prevPeakSubs;
            actor.biggestGain = last.prevBiggestGain;
            actor.totalMoves = Math.max(0, actor.totalMoves - 1);
            room.lastEvent = {
              id: crypto.randomBytes(4).toString('hex'),
              type: 'undo',
              playerId: actor.id,
              playerName: actor.name,
              subs: actor.subs,
              timestamp: Date.now(),
            };
            break;
          }

          case 'advanceRound': {
            if (!isHost) return sendJson(res, 403, { error: 'Only the host can change rounds.' });
            const dir = Number(body.step ?? 1);
            room.round = Math.max(1, room.round + (dir >= 0 ? 1 : -1));
            // Optional: simulate bot swings when advancing round if bots exist!
            const swings = [-100, 100, 100, 300, 300, 500];
            if (dir > 0) {
              for (const p of room.players) {
                if (p.isBot) {
                  const pick = swings[Math.floor(Math.random() * swings.length)];
                  applySubDelta(room, p, pick, `Round ${room.round - 1} bot turn`);
                }
              }
            }
            room.lastEvent = {
              id: crypto.randomBytes(4).toString('hex'),
              type: 'round',
              round: room.round,
              timestamp: Date.now(),
            };
            break;
          }

          case 'finishGame': {
            if (!isHost) return sendJson(res, 403, { error: 'Only the host can end the game.' });
            room.status = 'finished';
            room.lastEvent = {
              id: crypto.randomBytes(4).toString('hex'),
              type: 'finish',
              timestamp: Date.now(),
            };
            break;
          }

          case 'resetToLobby': {
            if (!isHost) return sendJson(res, 403, { error: 'Only the host can start a rematch.' });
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
            return sendJson(res, 400, { error: `Unknown action "${type}".` });
        }

        broadcastRoom(room);
        return sendJson(res, 200, { room: serializeRoom(room, actor.token) });
      }
    }

    // Serve static files from /public
    let safeRelPath = pathname === '/' ? '/index.html' : pathname;
    safeRelPath = path.posix.normalize(safeRelPath).replace(/^(\.\.(\/|\\|$))+/, '');
    let filePath = path.join(PUBLIC_DIR, safeRelPath);

    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const isMediaAsset = ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.woff2';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isMediaAsset
        ? 'public, max-age=300'
        : 'no-store, no-cache, must-revalidate, proxy-revalidate',
      Pragma: isMediaAsset ? '' : 'no-cache',
      Expires: isMediaAsset ? '' : '0',
    });
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: 'Internal server error' });
    }
  }
});

// Native RFC 6455 WebSocket upgrade for instant zero-buffering push over 4G / Cloudflare Tunnel
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

server.on('upgrade', (req, socket) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const m = url.pathname.match(/^\/api\/rooms\/([A-Za-z0-9]{4})\/ws$/);
    const key = req.headers['sec-websocket-key'];
    if (!m || !key) {
      socket.destroy();
      return;
    }

    const code = m[1].toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }

    const token = url.searchParams.get('token') || null;
    const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');

    socket.setNoDelay(true);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );

    const wsClient = { socket, token };
    room.wsClients.add(wsClient);

    // Send initial snapshot immediately
    sendWsText(socket, JSON.stringify({ type: 'room', room: serializeRoom(room, token) }));

    const pingInterval = setInterval(() => {
      try {
        socket.write(encodeWsFrame(0x9, Buffer.alloc(0)));
      } catch {
        clearInterval(pingInterval);
        room.wsClients.delete(wsClient);
      }
    }, 20000);

    socket.on('data', (buf) => {
      if (buf.length < 2) return;
      const opcode = buf[0] & 0x0f;
      if (opcode === 0x8) {
        // Client close frame
        clearInterval(pingInterval);
        room.wsClients.delete(wsClient);
        try { socket.end(); } catch {}
      } else if (opcode === 0x9) {
        // Client ping -> reply pong
        try { socket.write(encodeWsFrame(0xa, Buffer.alloc(0))); } catch {}
      }
    });

    const cleanup = () => {
      clearInterval(pingInterval);
      room.wsClients.delete(wsClient);
    };
    socket.on('close', cleanup);
    socket.on('error', cleanup);
  } catch {
    try { socket.destroy(); } catch {}
  }
});

server.listen(PORT, '0.0.0.0', () => {
  const lan = getLanAddress();
  console.log(`\n  GO VIRAL — Subscriber Counter Companion`);
  console.log(`  Local:   http://localhost:${PORT}`);
  if (lan) {
    console.log(`  Network: http://${lan}:${PORT}  (scan QR code from phones on Wi-Fi)`);
  }
  console.log('');
});
