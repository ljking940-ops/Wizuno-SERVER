/*
 * Sunshard Sound - online multiplayer relay.
 * Requires Node 18+.   Setup:  npm i ws      Run:  node multiplayer-server.js
 * Port defaults to 8787 (override with PORT=9000 node multiplayer-server.js).
 * The game connects to ws://localhost:8787 by default, or to any URL passed as
 * ?mp=wss://your-host in the page address.
 */
const { WebSocketServer } = require('ws');

const PORT = Number(process.env.PORT) || 8787;
const MAX_ROOM = 16;
const HEROES_OK = 40;
const STATES = ['idle', 'move', 'jump', 'fall'];
const wss = new WebSocketServer({ port: PORT });
const clients = new Set();
let nextId = 1;

const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const send = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
const peers = (room, except) => [...clients].filter(c => c !== except && c.room === room);
const broadcast = (room, m, except) => peers(room, except).forEach(c => send(c, m));
const publicInfo = c => ({
  id: c.pid,
  name: c.info.name,
  hero: c.info.hero,
  ...(c.pos || {}),
});
const sendCount = () => clients.forEach(c => send(c, { t: 'count', n: clients.size }));

wss.on('connection', ws => {
  ws.pid = nextId++;
  ws.room = null;
  ws.pos = null;
  ws.info = { name: 'Player', hero: 'Nova' };
  clients.add(ws);
  send(ws, { t: 'welcome', id: ws.pid });
  sendCount();

  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }

    if (m.t === 'hello') {
      ws.info = {
        name: String(m.name || 'Player').replace(/[^\w .-]/g, '').slice(0, 14) || 'Player',
        hero: String(m.hero || 'Nova').slice(0, HEROES_OK),
      };
      return;
    }

    if (m.t === 'room') {
      if (ws.room) broadcast(ws.room, { t: 'leave', id: ws.pid }, ws);
      ws.room = null;
      ws.pos = null;
      if (typeof m.room !== 'string' || !m.room) return;
      const room = m.room.slice(0, 40);
      if (peers(room, ws).length >= MAX_ROOM) { send(ws, { t: 'full' }); return; }
      ws.room = room;
      send(ws, { t: 'roster', players: peers(room, ws).map(publicInfo) });
      broadcast(room, { t: 'join', p: publicInfo(ws) }, ws);
      return;
    }

    if (m.t === 'move' && ws.room) {
      ws.pos = {
        x: num(m.x), y: num(m.y), z: num(m.z), f: num(m.f),
        sp: Math.min(num(m.sp), 30),
        st: STATES.includes(m.st) ? m.st : 'idle',
      };
      broadcast(ws.room, { t: 'move', p: publicInfo(ws) }, ws);
    }
  });

  ws.on('close', () => {
    if (ws.room) broadcast(ws.room, { t: 'leave', id: ws.pid }, ws);
    clients.delete(ws);
    sendCount();
  });
  ws.on('error', () => {});
});

console.log(`Sunshard Sound multiplayer relay listening on ws://localhost:${PORT}`);
