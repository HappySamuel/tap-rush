'use strict';
/*
 * TAP RUSH 点击狂飙 — 现场互动点击赛车游戏服务器
 * 零依赖：只用 Node 内置模块（http / crypto / fs），自带 WebSocket 实现。
 *
 * 运行：  node server.js
 * 环境变量：PORT（默认 3000）、HOST_PASSWORD（主持人密码，默认 admin）
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');

const PORT = parseInt(process.env.PORT, 10) || 3000;
const HOST_PASSWORD = process.env.HOST_PASSWORD || 'admin';
const PUBLIC_DIR = path.join(__dirname, 'public');
const TICK_MS = 250;           // 比赛状态刷新频率（大屏 4 次/秒）
const COUNTDOWN_MS = 6000;     // 发车灯倒计时
const TRACK_CARS = 22;         // 赛道上显示的车数
const SNAP_TOP = 30;           // 快照里带多少名

// ---------------------------------------------------------------- 状态
const S = {
  phase: 'lobby',              // lobby | countdown | racing | finished
  countdownEnd: 0,
  startAt: 0,
  endAt: 0,
  raceNo: 1,
  config: {
    title: 'TAP RUSH',
    titleCn: '点击狂飙',
    stage: 'GRAND FINAL',
    stageCn: '总决赛',
    durationSec: 60,
    tapsPerLap: 25,
    maxCps: 18,                // 单个玩家每秒最多计入的点击数（防作弊；双指狂点也能跟上）
    track: 'sepang',           // 赛道：sepang | singapore | oval | straight
    music: true,               // 大屏是否播放音乐和音效
    soundtrack: 'default'      // 'default' = 内置合成音乐；否则为 public/audio/ 里的文件名
  },
  players: new Map(),
  nextNo: 1,
  leaderId: null,
  fastest: null,               // {id, name, time}
  events: [],                  // 本 tick 的新事件
  ranking: [],                 // 排好序的玩家数组
  rankOf: new Map(),
  final10Sent: false,
  recentJoins: []
};
const clients = new Set();

const BOT_NAMES = ['Alex', 'Mei', 'Jun', 'Sofia', 'Kenji', 'Lina', 'Omar', 'Zoe', 'Ravi', 'Hana', 'Leo', 'Nina', 'Tomas',
  'Yuki', 'Ivan', 'Amy', 'Hugo', 'Chen', 'Priya', 'Max', '小明', '阿杰', '晓雯', '大卫', 'Lucas', 'Emma', 'Wei', 'Sam',
  'Jade', 'Rico', 'Anna', 'Ben', 'Tina', 'Joey', 'Ken', 'Vera', 'Dylan', 'Mia', 'Ethan', 'Ling'];

// ---------------------------------------------------------------- 工具
function now() { return Date.now(); }
function cleanName(s) {
  s = String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').trim();
  const arr = Array.from(s);
  s = arr.slice(0, 12).join('');
  return s || 'Player';
}
function newId() { return crypto.randomBytes(8).toString('hex'); }
function num(v, lo, hi, dflt) {
  v = Number(v);
  if (!isFinite(v)) return dflt;
  return Math.min(hi, Math.max(lo, v));
}

// ---------------------------------------------------------------- 玩家
function makePlayer(name, isBot) {
  const p = {
    id: newId(), no: S.nextNo++, name: cleanName(name),
    taps: 0, laps: 0, lastLapAt: 0, bestLap: 0, reachedAt: 0,
    tokens: 0, tokenTs: now(),
    bot: !!isBot, skill: 0, online: false, client: null, joinedAt: now()
  };
  S.players.set(p.id, p);
  if (!isBot) {
    S.recentJoins.push(p.name);
    if (S.recentJoins.length > 14) S.recentJoins.shift();
  }
  return p;
}

function resetRaceStats() {
  S.leaderId = null; S.fastest = null; S.final10Sent = false;
  for (const p of S.players.values()) {
    p.taps = 0; p.laps = 0; p.bestLap = 0; p.reachedAt = 0; p.lastLapAt = 0;
    p.tokens = S.config.maxCps; p.tokenTs = now();
  }
}

function addTaps(p, n, t) {
  if (S.phase !== 'racing' || t < S.startAt || t >= S.endAt + 300) return;
  // 令牌桶：容量 = 1 秒的最大点击数
  const cps = S.config.maxCps;
  p.tokens = Math.min(cps, p.tokens + (t - p.tokenTs) / 1000 * cps);
  p.tokenTs = t;
  n = Math.min(Math.floor(n), Math.floor(p.tokens), 40);
  if (n <= 0) return;
  p.tokens -= n;
  p.taps += n;
  p.reachedAt = t;
  const tpl = S.config.tapsPerLap;
  const laps = Math.floor(p.taps / tpl);
  if (laps > p.laps) {
    const lapTime = (t - (p.lastLapAt || S.startAt)) / 1000 / (laps - p.laps);
    p.laps = laps;
    p.lastLapAt = t;
    if (lapTime >= 0.8 && (!p.bestLap || lapTime < p.bestLap)) p.bestLap = lapTime;
    if (lapTime >= 0.8 && (!S.fastest || lapTime < S.fastest.time)) {
      S.fastest = { id: p.id, name: p.name, time: lapTime };
      S.events.push({ k: 'fastest', name: p.name, time: Math.round(lapTime * 100) / 100 });
    }
  }
}

function computeRanking() {
  const arr = Array.from(S.players.values());
  arr.sort((a, b) => (b.taps - a.taps) || (a.reachedAt - b.reachedAt) || (a.no - b.no));
  S.ranking = arr;
  S.rankOf = new Map();
  for (let i = 0; i < arr.length; i++) S.rankOf.set(arr[i].id, i + 1);
}

// ---------------------------------------------------------------- 比赛流程
function setPhase(phase) {
  S.phase = phase;
  broadcastPhase();
}

function startCountdown() {
  if (S.phase !== 'lobby') return false;
  resetRaceStats();
  S.countdownEnd = now() + COUNTDOWN_MS;
  setPhase('countdown');
  return true;
}
function beginRace() {
  const t = now();
  S.startAt = t;
  S.endAt = t + S.config.durationSec * 1000;
  for (const p of S.players.values()) { p.tokens = S.config.maxCps; p.tokenTs = t; p.lastLapAt = t; }
  S.events.push({ k: 'start' });
  setPhase('racing');
}
function finishRace() {
  computeRanking();
  setPhase('finished');
  S.events.push({ k: 'finish' });
}
function backToLobby() {
  resetRaceStats();
  S.raceNo += (S.phase === 'finished' ? 1 : 0);
  S.ranking = Array.from(S.players.values());
  computeRanking();
  setPhase('lobby');
}
function newGame() {
  for (const p of S.players.values()) {
    if (p.client) send(p.client, frame(JSON.stringify({ t: 'kicked' })));
  }
  S.players.clear();
  S.nextNo = 1; S.recentJoins = [];
  backToLobby();
}

// 机器人（演示 / 压测用）
function botTick(t) {
  for (const p of S.players.values()) {
    if (!p.bot) continue;
    // 每个机器人有自己的点击速度，并带有随机波动
    const rate = p.skill * (0.7 + Math.random() * 0.6); // 点击/秒
    let n = rate * TICK_MS / 1000;
    let whole = Math.floor(n);
    if (Math.random() < n - whole) whole++;
    if (whole > 0) addTaps(p, whole, t);
  }
}

// ---------------------------------------------------------------- 主循环
let tickCount = 0;
function tick() {
  const t = now();
  tickCount++;
  if (S.phase === 'countdown' && t >= S.countdownEnd) beginRace();
  if (S.phase === 'racing') {
    botTick(t);
    if (t >= S.endAt) finishRace();
    else if (!S.final10Sent && S.endAt - t <= 10000 && S.config.durationSec > 15) {
      S.final10Sent = true;
      S.events.push({ k: 'final10' });
    }
  }
  if (S.phase !== 'finished') computeRanking();

  // 领跑者变化
  if (S.phase === 'racing' && S.ranking.length) {
    const lead = S.ranking[0];
    if (lead.taps >= 8 && lead.id !== S.leaderId) {
      const old = S.leaderId ? S.players.get(S.leaderId) : null;
      if (!old || lead.taps > old.taps) {
        S.leaderId = lead.id;
        S.events.push({ k: 'leader', name: lead.name });
      }
    }
  }

  broadcastSnapshot(t);
  if (tickCount % 2 === 0) sendMeUpdates(t);
  S.events = [];
}

function entry(p) { return [p.no, p.name, p.taps, p.bestLap ? Math.round(p.bestLap * 100) / 100 : 0]; }

function broadcastSnapshot(t) {
  const top = S.ranking.slice(0, SNAP_TOP).map(entry);
  let online = 0;
  for (const p of S.players.values()) if (p.online || p.bot) online++;
  const snap = {
    t: 'snap', now: t, phase: S.phase,
    left: S.phase === 'racing' ? Math.max(0, S.endAt - t) : (S.phase === 'lobby' || S.phase === 'countdown' ? S.config.durationSec * 1000 : 0),
    cd: S.phase === 'countdown' ? Math.max(0, S.countdownEnd - t) : 0,
    total: S.players.size, online, top,
    fastest: S.fastest ? { name: S.fastest.name, time: Math.round(S.fastest.time * 100) / 100 } : null,
    ev: S.events
  };
  if (S.phase === 'lobby') snap.recent = S.recentJoins;
  const buf = frame(JSON.stringify(snap));
  for (const c of clients) if (c.role === 'screen' || c.role === 'host') send(c, buf, true);
}

function sendMeUpdates(t) {
  const total = S.players.size;
  for (const p of S.players.values()) {
    if (!p.client || p.bot) continue;
    const msg = { t: 'me', r: S.rankOf.get(p.id) || 0, k: p.taps, l: p.laps, n: total, now: t };
    send(p.client, frame(JSON.stringify(msg)), true);
  }
}

function phaseMessage() {
  return {
    t: 'phase', phase: S.phase, now: now(), countdownEnd: S.countdownEnd, startAt: S.startAt, endAt: S.endAt,
    raceNo: S.raceNo, config: S.config
  };
}
function broadcastPhase() {
  const buf = frame(JSON.stringify(phaseMessage()));
  for (const c of clients) if (c.role) send(c, buf);
  if (S.phase === 'finished') broadcastFinal();
}
function broadcastFinal() {
  const total = S.players.size;
  for (const p of S.players.values()) {
    if (!p.client) continue;
    send(p.client, frame(JSON.stringify({
      t: 'final', r: S.rankOf.get(p.id) || 0, k: p.taps, l: p.laps, n: total, best: p.bestLap || 0
    })));
  }
}

// ---------------------------------------------------------------- 消息处理
function hostStatus() {
  let bots = 0, online = 0;
  for (const p of S.players.values()) { if (p.bot) bots++; else if (p.online) online++; }
  return { t: 'hostinfo', total: S.players.size, bots, online, config: S.config, phase: S.phase, raceNo: S.raceNo };
}

function onMessage(c, m) {
  if (!m || typeof m !== 'object') return;
  switch (m.t) {
    case 'ping':
      send(c, frame(JSON.stringify({ t: 'pong', c: m.c, s: now() })));
      return;
    case 'hello': return onHello(c, m);
    case 'tap': {
      const p = c.player;
      if (!p || c.role !== 'player') return;
      addTaps(p, num(m.n, 0, 40, 0), now());
      return;
    }
    case 'cmd': return onCommand(c, m);
  }
}

function onHello(c, m) {
  if (m.role === 'screen') {
    c.role = 'screen';
    send(c, frame(JSON.stringify(phaseMessage())));
    return;
  }
  if (m.role === 'host') {
    if (m.pw !== HOST_PASSWORD) {
      send(c, frame(JSON.stringify({ t: 'denied' })));
      return;
    }
    c.role = 'host'; c.authed = true;
    send(c, frame(JSON.stringify(phaseMessage())));
    send(c, frame(JSON.stringify(hostStatus())));
    return;
  }
  if (m.role === 'player') {
    let p = m.id ? S.players.get(String(m.id)) : null;
    if (!p) {
      if (m.name && String(m.name).trim()) {
        if (S.players.size >= 2000) { send(c, frame(JSON.stringify({ t: 'full' }))); return; }
        p = makePlayer(m.name, false);
      } else {
        c.role = 'player'; c.player = null;
        send(c, frame(JSON.stringify({ t: 'need_name' })));
        send(c, frame(JSON.stringify(phaseMessage())));
        return;
      }
    }
    if (p.client && p.client !== c) { try { p.client.socket.destroy(); } catch (_) { /* ignore */ } }
    p.client = c; p.online = true;
    c.role = 'player'; c.player = p;
    send(c, frame(JSON.stringify({ t: 'welcome', id: p.id, no: p.no, name: p.name })));
    send(c, frame(JSON.stringify(phaseMessage())));
    if (S.phase === 'finished') broadcastFinalTo(p);
  }
}
function broadcastFinalTo(p) {
  send(p.client, frame(JSON.stringify({
    t: 'final', r: S.rankOf.get(p.id) || 0, k: p.taps, l: p.laps, n: S.players.size, best: p.bestLap || 0
  })));
}

function onCommand(c, m) {
  if (c.role !== 'host' || !c.authed) return;
  const reply = (ok, msg) => send(c, frame(JSON.stringify({ t: 'ack', ok, msg: msg || '' })));
  switch (m.a) {
    case 'start':
      if (S.phase === 'finished') backToLobby();
      if (S.players.size === 0) return reply(false, '还没有玩家 / No players yet');
      return reply(startCountdown(), '');
    case 'abort':
      if (S.phase === 'countdown' || S.phase === 'racing') { backToLobby(); return reply(true); }
      return reply(false, '当前没有进行中的比赛');
    case 'reset': backToLobby(); return reply(true);
    case 'newgame': newGame(); return reply(true);
    case 'config': {
      if (S.phase === 'countdown' || S.phase === 'racing') return reply(false, '比赛进行中不能修改设置');
      const cf = S.config, v = m.config || {};
      if (typeof v.title === 'string') cf.title = v.title.slice(0, 24);
      if (typeof v.titleCn === 'string') cf.titleCn = v.titleCn.slice(0, 16);
      if (typeof v.stage === 'string') cf.stage = v.stage.slice(0, 24);
      if (typeof v.stageCn === 'string') cf.stageCn = v.stageCn.slice(0, 12);
      cf.durationSec = Math.round(num(v.durationSec, 10, 600, cf.durationSec));
      cf.tapsPerLap = Math.round(num(v.tapsPerLap, 5, 200, cf.tapsPerLap));
      cf.maxCps = Math.round(num(v.maxCps, 4, 30, cf.maxCps));
      if (['sepang', 'singapore', 'oval', 'straight'].indexOf(v.track) >= 0) cf.track = v.track;
      if (typeof v.music === 'boolean') cf.music = v.music;
      if (typeof v.soundtrack === 'string') cf.soundtrack = (v.soundtrack !== 'default' && listTracks().indexOf(v.soundtrack) >= 0) ? v.soundtrack : 'default';
      broadcastPhase();
      send(c, frame(JSON.stringify(hostStatus())));
      return reply(true);
    }
    case 'bots': {
      if (S.phase === 'countdown' || S.phase === 'racing') return reply(false, '比赛进行中不能添加');
      const n = Math.round(num(m.n, 1, 600, 20));
      for (let i = 0; i < n; i++) {
        const p = makePlayer(BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)], true);
        p.skill = 2.5 + Math.random() * 7.5; // 2.5–10 次/秒
        p.online = true;
      }
      send(c, frame(JSON.stringify(hostStatus())));
      return reply(true);
    }
    case 'clearbots': {
      if (S.phase === 'countdown' || S.phase === 'racing') return reply(false, '比赛进行中不能删除');
      for (const [id, p] of S.players) if (p.bot) S.players.delete(id);
      backToLobby();
      send(c, frame(JSON.stringify(hostStatus())));
      return reply(true);
    }
  }
}

// ---------------------------------------------------------------- WebSocket（手写）
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 16 * 1024;

function frame(str) {
  const p = Buffer.from(str);
  const l = p.length;
  let h;
  if (l < 126) { h = Buffer.from([0x81, l]); }
  else if (l < 65536) { h = Buffer.alloc(4); h[0] = 0x81; h[1] = 126; h.writeUInt16BE(l, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(l), 2); }
  return Buffer.concat([h, p]);
}
function ctrlFrame(op, payload) {
  payload = payload || Buffer.alloc(0);
  return Buffer.concat([Buffer.from([0x80 | op, payload.length]), payload]);
}
function send(c, buf, droppable) {
  const s = c.socket;
  if (!s || s.destroyed || !s.writable) return;
  if (droppable && s.writableLength > 96 * 1024) return; // 慢连接：丢弃非关键更新
  s.write(buf);
}

function onData(c, d) {
  c.buf = c.buf.length ? Buffer.concat([c.buf, d]) : d;
  for (;;) {
    const b = c.buf;
    if (b.length < 2) return;
    const fin = (b[0] & 0x80) !== 0, op = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (len > MAX_FRAME || !masked) { c.socket.destroy(); return; }
    if (b.length < off + 4 + len) return;
    const mask = b.subarray(off, off + 4);
    const payload = Buffer.from(b.subarray(off + 4, off + 4 + len));
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
    c.buf = b.subarray(off + 4 + len);
    handleFrame(c, fin, op, payload);
    if (c.socket.destroyed) return;
  }
}
function handleFrame(c, fin, op, payload) {
  if (op === 0x8) { try { c.socket.write(ctrlFrame(0x8)); c.socket.end(); } catch (_) { /* ignore */ } return; }
  if (op === 0x9) { try { c.socket.write(ctrlFrame(0xA, payload)); } catch (_) { /* ignore */ } return; }
  if (op === 0xA) return;
  if (op === 0x1 || op === 0x0) {
    c.frag.push(payload);
    if (c.frag.length > 8) { c.socket.destroy(); return; }
    if (!fin) return;
    const text = Buffer.concat(c.frag).toString('utf8');
    c.frag = [];
    let m;
    try { m = JSON.parse(text); } catch (_) { return; }
    try { onMessage(c, m); } catch (e) { console.error('消息处理出错:', e); }
  }
}
function onClose(c) {
  clients.delete(c);
  if (c.player && c.player.client === c) { c.player.client = null; c.player.online = false; }
}

// ---------------------------------------------------------------- HTTP
// 配乐库：public/audio/ 里的音频文件（lobby.* 是大厅专用，不进比赛配乐列表）
const AUDIO_EXT = ['.mp3', '.m4a', '.aac', '.ogg', '.wav'];
function listTracks() {
  try {
    return fs.readdirSync(path.join(PUBLIC_DIR, 'audio'))
      .filter((f) => AUDIO_EXT.indexOf(path.extname(f).toLowerCase()) >= 0 && !/^lobby\./i.test(f))
      .sort((a, b) => a.localeCompare(b, 'zh'));
  } catch (_) { return []; }
}
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.json': 'application/json'
};
const ROUTES = { '/': 'index.html', '/screen': 'screen.html', '/host': 'host.html' };

function csvEscape(v) { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  if (p === '/api/audio') {   // 配乐库 + 是否放了大厅音乐 lobby.mp3
    const lobby = AUDIO_EXT.map((e) => 'lobby' + e).find((f) => fs.existsSync(path.join(PUBLIC_DIR, 'audio', f))) || null;
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
    return res.end(JSON.stringify({ tracks: listTracks(), lobbyFile: lobby }));
  }
  if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
  if (p === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok'); }
  if (p === '/results.csv') {
    if (url.searchParams.get('pw') !== HOST_PASSWORD) { res.writeHead(403); return res.end('forbidden'); }
    computeRanking();
    const lines = ['名次 Rank,昵称 Name,车号 No,点击数 Taps,圈数 Laps,最快圈速(秒) Best lap(s),机器人 Bot'];
    S.ranking.forEach((pl, i) => lines.push([i + 1, pl.name, pl.no, pl.taps, pl.laps, pl.bestLap ? pl.bestLap.toFixed(2) : '', pl.bot ? '是' : ''].map(csvEscape).join(',')));
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="tap-rush-results.csv"' });
    return res.end('﻿' + lines.join('\n'));
  }
  let file; try { file = ROUTES[p] || decodeURIComponent(p.slice(1)); } catch (_) { res.writeHead(400); return res.end(); }
  const full = path.normalize(path.join(PUBLIC_DIR, file));
  if (!full.startsWith(PUBLIC_DIR + path.sep) && full !== PUBLIC_DIR) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    const type = MIME[path.extname(full).toLowerCase()] || 'application/octet-stream';
    const rg = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (rg && type.startsWith('audio/')) {   // 音频支持分段请求，浏览器才能循环/跳转
      let a = rg[1] === '' ? Math.max(0, data.length - parseInt(rg[2], 10)) : parseInt(rg[1], 10);
      let b = rg[1] !== '' && rg[2] !== '' ? Math.min(parseInt(rg[2], 10), data.length - 1) : data.length - 1;
      if (a > b || a >= data.length) { res.writeHead(416, { 'Content-Range': 'bytes */' + data.length }); return res.end(); }
      res.writeHead(206, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Range': 'bytes ' + a + '-' + b + '/' + data.length, 'Content-Length': b - a + 1 });
      return res.end(data.subarray(a, b + 1));
    }
    const h = { 'Content-Type': type, 'Cache-Control': type.startsWith('audio/') ? 'public, max-age=3600' : 'no-cache' };
    if (type.startsWith('audio/')) h['Accept-Ranges'] = 'bytes';
    res.writeHead(200, h);
    res.end(data);
  });
});

server.on('upgrade', (req, socket) => {
  if (req.url.split('?')[0] !== '/ws' || !req.headers['sec-websocket-key']) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + WS_GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const c = { socket, role: null, player: null, authed: false, buf: Buffer.alloc(0), frag: [] };
  clients.add(c);
  socket.on('data', (d) => onData(c, d));
  socket.on('close', () => onClose(c));
  socket.on('error', () => socket.destroy());
});

// 保命：任何意外错误只记录日志，不让服务器退出（活动当天不能挂）
process.on('uncaughtException', (e) => console.error('未捕获错误（已忽略）:', e));
process.on('unhandledRejection', (e) => console.error('未处理的 Promise 错误（已忽略）:', e));

setInterval(() => { try { tick(); } catch (e) { console.error('tick 出错:', e); } }, TICK_MS);
// 保活：每 25 秒给所有连接发一个 ping，顺便清理断线连接
setInterval(() => { for (const c of clients) { try { c.socket.write(ctrlFrame(0x9)); } catch (_) { /* ignore */ } } }, 25000);

server.listen(PORT, '0.0.0.0', () => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) ips.push(i.address);
  console.log('TAP RUSH 已启动 / started');
  console.log('  大屏 Screen : http://localhost:' + PORT + '/screen');
  console.log('  主持人 Host : http://localhost:' + PORT + '/host   （密码 ' + (process.env.HOST_PASSWORD ? '已设置' : 'admin，请修改！') + '）');
  console.log('  玩家 Player : http://localhost:' + PORT + '/');
  ips.forEach((ip) => console.log('  局域网 LAN  : http://' + ip + ':' + PORT + '/'));
});
