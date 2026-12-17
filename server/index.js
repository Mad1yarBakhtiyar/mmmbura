import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { SimpleWebSocketServer } from './ws.js';
import { BuraGame } from './engine.js';
import { chooseBotAction } from './bot.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing) {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += ROOM_CODE_CHARS[crypto.randomInt(0, ROOM_CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sanitizeName(raw) {
  const s = String(raw || '').trim().slice(0, 20);
  return s || 'Игрок';
}

export function createBuraServer(options = {}) {
  const trickDelayMs = options.trickDelayMs ?? 1450;
  const botDelayMs = options.botDelayMs ?? 800;

  const rooms = new Map(); // code -> Room
  const clientState = new Map(); // client -> { name, roomCode, seatIdx }

  const httpServer = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      let reqPath = decodeURIComponent(urlObj.pathname);
      if (reqPath === '/') reqPath = '/index.html';

      if (reqPath === '/api/health') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
        return;
      }

      const fullPath = path.resolve(PUBLIC_DIR, `.${reqPath}`);
      if (!fullPath.startsWith(PUBLIC_DIR)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      const stat = await fs.stat(fullPath).catch(() => null);
      if (!stat || !stat.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const ext = path.extname(fullPath).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const content = await fs.readFile(fullPath);
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': 'no-cache',
      });
      res.end(content);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });

  const wss = new SimpleWebSocketServer(httpServer);

  function getPublicRoomsList() {
    const list = [];
    for (const room of rooms.values()) {
      if (room.isPublic && !room.isBotRoom && room.seats[1] === null) {
        list.push({
          code: room.code,
          hostName: room.game.players[0].name,
          targetWins: room.game.options.targetWins,
          showScore: room.game.options.showScore,
          createdAt: room.createdAt,
        });
      }
    }
    return list.sort((a, b) => b.createdAt - a.createdAt);
  }

  function broadcastLobby() {
    const payload = {
      type: 'lobby_update',
      rooms: getPublicRoomsList(),
      onlineCount: wss.clients.size,
    };
    for (const [client, meta] of clientState.entries()) {
      if (!meta.roomCode && !client.closed) {
        client.sendJSON(payload);
      }
    }
  }

  function clearRoomTimers(room) {
    if (room.trickTimer) {
      clearTimeout(room.trickTimer);
      room.trickTimer = null;
    }
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }
  }

  function sendRoomState(room) {
    for (let idx = 0; idx < 2; idx++) {
      const client = room.seats[idx];
      if (client && !client.closed) {
        client.sendJSON({
          type: 'game_state',
          roomCode: room.code,
          isPublic: room.isPublic,
          isBotRoom: room.isBotRoom,
          state: room.game.getStateForPlayer(idx),
        });
      }
    }
  }

  function broadcastRoomMessage(room, payload) {
    for (const client of room.seats) {
      if (client && !client.closed) {
        client.sendJSON(payload);
      }
    }
  }

  function scheduleTrickAdvance(room) {
    if (room.trickTimer) clearTimeout(room.trickTimer);
    room.trickTimer = setTimeout(() => {
      room.trickTimer = null;
      if (!rooms.has(room.code)) return;
      if (room.game.phase !== 'trick_result') return;
      room.game.advanceAfterTrick();
      sendRoomState(room);
      maybeScheduleBotTurn(room);
    }, trickDelayMs);
  }

  function maybeScheduleBotTurn(room) {
    if (!room.isBotRoom) return;
    if (room.botTimer) {
      clearTimeout(room.botTimer);
      room.botTimer = null;
    }

    const game = room.game;
    const botIdx = 1;
    const isBotTurn =
      (game.phase === 'attack' && game.attackerIdx === botIdx) ||
      (game.phase === 'defend' && game.defenderIdx === botIdx);

    if (!isBotTurn) return;

    room.botTimer = setTimeout(() => {
      room.botTimer = null;
      if (!rooms.has(room.code)) return;
      try {
        const decision = chooseBotAction(game, botIdx);
        if (!decision) return;
        if (decision.action === 'declare_bura') {
          game.declareBura(botIdx);
        } else if (decision.action === 'declare_31') {
          game.declareThirtyOne(botIdx);
        } else if (decision.action === 'attack') {
          game.attack(botIdx, decision.cardIds);
        } else if (decision.action === 'defend') {
          game.defend(botIdx, decision.cardIds, decision.mode);
          scheduleTrickAdvance(room);
        }
        sendRoomState(room);
      } catch (err) {
        // Fallback safety
      }
    }, botDelayMs);
  }

  function leaveCurrentRoom(client, notifyOpponent = true) {
    const meta = clientState.get(client);
    if (!meta || !meta.roomCode) return;

    const room = rooms.get(meta.roomCode);
    meta.roomCode = null;
    meta.seatIdx = null;

    if (!room) return;

    clearRoomTimers(room);

    const otherIdx = room.seats[0] === client ? 1 : 0;
    const otherClient = room.seats[otherIdx];

    if (otherClient && !otherClient.closed) {
      const otherMeta = clientState.get(otherClient);
      if (otherMeta) {
        otherMeta.roomCode = null;
        otherMeta.seatIdx = null;
      }
      if (notifyOpponent) {
        otherClient.sendJSON({
          type: 'opponent_left',
          message: 'Соперник покинул стол',
        });
      }
    }

    rooms.delete(room.code);
    broadcastLobby();
  }

  function createRoom(client, { targetWins = 3, showScore = true, isPublic = true, isBotRoom = false }) {
    leaveCurrentRoom(client);
    const meta = clientState.get(client);
    const code = generateRoomCode(rooms);
    const allowedTargets = [1, 3, 5];
    const safeTarget = allowedTargets.includes(Number(targetWins)) ? Number(targetWins) : 3;

    const game = new BuraGame({
      targetWins: safeTarget,
      showScore: Boolean(showScore),
    });

    game.setPlayer(0, { id: client.id, name: meta.name, isBot: false });

    const room = {
      code,
      isPublic: Boolean(isPublic) && !isBotRoom,
      isBotRoom: Boolean(isBotRoom),
      createdAt: Date.now(),
      seats: [client, null],
      game,
      trickTimer: null,
      botTimer: null,
      rematchReady: new Set(),
    };

    rooms.set(code, room);
    meta.roomCode = code;
    meta.seatIdx = 0;

    if (isBotRoom) {
      game.setPlayer(1, { id: 'bot', name: 'Бот Мастер', isBot: true });
      game.startMatch();
      sendRoomState(room);
      maybeScheduleBotTurn(room);
    } else {
      sendRoomState(room);
      broadcastLobby();
    }
  }

  function joinRoom(client, code) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const room = rooms.get(cleanCode);
    if (!room) {
      client.sendJSON({ type: 'error', message: `Комната ${cleanCode} не найдена` });
      return;
    }
    if (room.isBotRoom || room.seats[1] !== null) {
      client.sendJSON({ type: 'error', message: 'В этой комнате уже 2 игрока' });
      return;
    }
    if (room.seats[0] === client) {
      return;
    }

    leaveCurrentRoom(client);
    const meta = clientState.get(client);
    room.seats[1] = client;
    meta.roomCode = room.code;
    meta.seatIdx = 1;

    room.game.setPlayer(1, { id: client.id, name: meta.name, isBot: false });
    room.game.startMatch();
    sendRoomState(room);
    broadcastLobby();
  }

  wss.on('connection', (client) => {
    clientState.set(client, { name: 'Игрок', roomCode: null, seatIdx: null });

    client.sendJSON({
      type: 'welcome',
      clientId: client.id,
      rooms: getPublicRoomsList(),
      onlineCount: wss.clients.size,
    });
    broadcastLobby();

    client.on('message', (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw);
      } catch {
        return;
      }
      const meta = clientState.get(client);
      if (!meta) return;

      try {
        switch (msg.type) {
          case 'set_name': {
            meta.name = sanitizeName(msg.name);
            client.sendJSON({ type: 'name_ok', name: meta.name });
            break;
          }

          case 'list_rooms': {
            client.sendJSON({
              type: 'lobby_update',
              rooms: getPublicRoomsList(),
              onlineCount: wss.clients.size,
            });
            break;
          }

          case 'create_room': {
            if (msg.name) meta.name = sanitizeName(msg.name);
            createRoom(client, {
              targetWins: msg.targetWins,
              showScore: msg.showScore,
              isPublic: msg.isPublic,
              isBotRoom: false,
            });
            break;
          }

          case 'play_bot': {
            if (msg.name) meta.name = sanitizeName(msg.name);
            createRoom(client, {
              targetWins: msg.targetWins,
              showScore: msg.showScore,
              isPublic: false,
              isBotRoom: true,
            });
            break;
          }

          case 'join_room': {
            if (msg.name) meta.name = sanitizeName(msg.name);
            joinRoom(client, msg.code);
            break;
          }

          case 'quick_play': {
            if (msg.name) meta.name = sanitizeName(msg.name);
            const openRooms = getPublicRoomsList();
            if (openRooms.length > 0) {
              joinRoom(client, openRooms[0].code);
            } else {
              createRoom(client, {
                targetWins: msg.targetWins || 3,
                showScore: msg.showScore !== false,
                isPublic: true,
                isBotRoom: false,
              });
            }
            break;
          }

          case 'leave_room': {
            leaveCurrentRoom(client, true);
            client.sendJSON({
              type: 'left_room',
              rooms: getPublicRoomsList(),
              onlineCount: wss.clients.size,
            });
            break;
          }

          case 'attack': {
            const room = rooms.get(meta.roomCode);
            if (!room) throw new Error('Вы не в комнате');
            room.game.attack(meta.seatIdx, msg.cardIds);
            sendRoomState(room);
            maybeScheduleBotTurn(room);
            break;
          }

          case 'defend': {
            const room = rooms.get(meta.roomCode);
            if (!room) throw new Error('Вы не в комнате');
            room.game.defend(meta.seatIdx, msg.cardIds, msg.mode || 'beat');
            sendRoomState(room);
            scheduleTrickAdvance(room);
            break;
          }

          case 'declare_bura': {
            const room = rooms.get(meta.roomCode);
            if (!room) throw new Error('Вы не в комнате');
            room.game.declareBura(meta.seatIdx);
            sendRoomState(room);
            break;
          }

          case 'declare_31': {
            const room = rooms.get(meta.roomCode);
            if (!room) throw new Error('Вы не в комнате');
            room.game.declareThirtyOne(meta.seatIdx);
            sendRoomState(room);
            break;
          }

          case 'next_round': {
            const room = rooms.get(meta.roomCode);
            if (!room) throw new Error('Вы не в комнате');
            if (room.game.phase !== 'round_over') return;
            room.game.nextRound();
            sendRoomState(room);
            maybeScheduleBotTurn(room);
            break;
          }

          case 'rematch': {
            const room = rooms.get(meta.roomCode);
            if (!room) throw new Error('Вы не в комнате');
            if (room.game.phase !== 'match_over') return;
            if (room.isBotRoom) {
              room.game.startMatch();
              sendRoomState(room);
              maybeScheduleBotTurn(room);
            } else {
              room.rematchReady.add(meta.seatIdx);
              if (room.rematchReady.size >= 2) {
                room.rematchReady.clear();
                room.game.startMatch();
                sendRoomState(room);
              } else {
                broadcastRoomMessage(room, {
                  type: 'rematch_waiting',
                  fromName: meta.name,
                });
              }
            }
            break;
          }

          case 'chat': {
            const room = rooms.get(meta.roomCode);
            if (!room) return;
            const text = String(msg.text || '').trim().slice(0, 120);
            if (!text) return;
            broadcastRoomMessage(room, {
              type: 'chat',
              fromName: meta.name,
              seatIdx: meta.seatIdx,
              text,
            });
            break;
          }
        }
      } catch (err) {
        client.sendJSON({
          type: 'error',
          message: err?.message || 'Ошибка действия',
        });
      }
    });

    client.on('close', () => {
      leaveCurrentRoom(client, true);
      clientState.delete(client);
      broadcastLobby();
    });
  });

  return {
    httpServer,
    wss,
    rooms,
    close() {
      for (const room of rooms.values()) {
        clearRoomTimers(room);
      }
      wss.close();
      httpServer.close();
    },
  };
}

// Run directly when executed as main entry point
const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMain) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const server = createBuraServer();
  server.httpServer.listen(PORT, HOST, () => {
    console.log(`🃏 Бура Онлайн запущена: http://localhost:${PORT}`);
  });
}
