/* TAP RUSH 声音：全部由浏览器 Web Audio 实时合成（原创，无版权问题，无需音频文件）。
 *  - 大厅：轻柔氛围音
 *  - 倒计时：5 次哔声，灯灭时"开跑"和弦
 *  - 比赛：电子赛车音乐，随比赛进程逐步加层、加速
 *  - 最后 10 秒：上升警报 + 秒针滴答
 *  - 终点：号角 + 欢呼
 *  - 引擎声：跟随领跑者的点击速度
 * 想用自己的（有授权的）音乐：把文件放到 public/audio/race.mp3（比赛）/ lobby.mp3（大厅），自动替换合成音乐。
 */
(function (root) {
  'use strict';

  // ------------------------------------------------------------------ 合成引擎（可在 OfflineAudioContext 里运行）
  function Engine(ctx, dest) {
    var E = { ctx: ctx };
    var master = ctx.createGain(); master.gain.value = 1;
    var comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp); comp.connect(dest || ctx.destination);
    var musicBus = ctx.createGain(); musicBus.gain.value = 0.55; musicBus.connect(master);
    var sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    E.master = master; E.musicBus = musicBus; E.sfxBus = sfxBus;

    // 白噪声缓冲
    var nbuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), nd = nbuf.getChannelData(0);
    for (var i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    function tone(t, type, f0, dur, vol, dest, o) {
      o = o || {};
      var osc = ctx.createOscillator(), g = ctx.createGain(), node = osc;
      osc.type = type; osc.frequency.setValueAtTime(f0, t);
      if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + (o.slideTime || dur));
      if (o.detune) osc.detune.value = o.detune;
      if (o.lp) { var f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; f.Q.value = o.q || 0.7; osc.connect(f); node = f; }
      var a = o.attack || 0.004;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + 0.01));
      node.connect(g); g.connect(dest || sfxBus);
      osc.start(t); osc.stop(t + Math.max(dur, a + 0.01) + 0.05);
    }
    function noise(t, dur, vol, ftype, freq, dest, o) {
      o = o || {};
      var src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = nbuf; src.loop = true;
      f.type = ftype; f.frequency.setValueAtTime(freq, t); f.Q.value = o.q || 0.7;
      if (o.sweepTo) f.frequency.exponentialRampToValueAtTime(o.sweepTo, t + dur);
      var a = o.attack || 0.002;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(dest || sfxBus);
      src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
    }

    // ---- 鼓与乐器
    function kick(t, v) {
      tone(t, 'sine', 150, 0.24, v, musicBus, { slideTo: 44, slideTime: 0.05 });
      tone(t, 'triangle', 90, 0.12, v * 0.35, musicBus, { slideTo: 48, slideTime: 0.08 });
      noise(t, 0.02, v * 0.3, 'highpass', 2000, musicBus);
    }
    function snare(t, v) { noise(t, 0.16, v, 'bandpass', 1900, musicBus, { q: 0.8 }); tone(t, 'triangle', 190, 0.09, v * 0.5, musicBus); }
    function hat(t, v, open) { noise(t, open ? 0.12 : 0.035, v, 'highpass', 7500, musicBus); }
    function bass(t, f, dur, i) {
      var cut = 320 + 1700 * (i || 0);
      tone(t, 'sawtooth', f, dur, 0.15, musicBus, { lp: cut, q: 5, attack: 0.006, detune: 12 });
      tone(t, 'sawtooth', f, dur, 0.15, musicBus, { lp: cut, q: 5, attack: 0.006, detune: -12 });
      tone(t, 'sine', f / 2, dur, 0.22, musicBus);
    }
    function arp(t, f, dur, v) { tone(t, 'sawtooth', f, dur, v, musicBus, { lp: 2400, q: 3, detune: 6 }); }
    function stab(t, notes, v) { notes.forEach(function (f) { tone(t, 'sawtooth', f, 0.28, v, musicBus, { lp: 3200, q: 1 }); }); }

    // ---- 和弦进行：Am - F - G - E（小调，带紧张感）
    var CH = [
      { root: 110, n: [220, 261.63, 329.63, 440] },
      { root: 87.31, n: [174.61, 220, 261.63, 349.23] },
      { root: 98, n: [196, 246.94, 293.66, 392] },
      { root: 82.41, n: [164.81, 207.65, 246.94, 329.63] }
    ];
    var ARP = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1];
    // 最后 10 秒的紧张音阶：A 弗里吉亚属音阶（A Bb C# D E F G A）
    var PHR = [440, 466.16, 554.37, 587.33, 659.25, 698.46, 783.99, 880];
    var PH_PAT = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 5, 6, 5, 4, 7];

    // 音乐状态
    var M = { on: false, startT: 0, endT: 0, dur: 60, next: 0, step: 0, enabled: true, key: '' };
    function intensity(t) {
      if (!M.on) return 0;
      var i = M.dur > 0 ? (t - M.startT) / M.dur : 0;
      i = Math.max(0, Math.min(1, i));
      if (M.endT && t >= M.endT - 10) i = Math.max(i, 0.9);
      return i;
    }
    E.intensity = intensity;

    function playStep(step, t, stepDur) {
      var bar = Math.floor(step / 16) % 4, s = step % 16, i = intensity(t), c = CH[bar];
      if (s % 4 === 0) kick(t, 0.85);
      if (i > 0.7 && s === 14) kick(t, 0.5);
      if (i > 0.12) {
        if (s % 2 === 1) hat(t, 0.05 + 0.07 * i, false);
        if (i > 0.5 && s % 2 === 0) hat(t, 0.035, false);
        if (i > 0.4 && (s === 6 || s === 14)) hat(t, 0.08, true);
      }
      if (i > 0.3 && (s === 4 || s === 12)) snare(t, 0.3 + 0.15 * i);
      if (i > 0.6 && bar === 3 && s >= 12) snare(t, 0.18);
      if (s % 2 === 0) bass(t, c.root * ((s === 6 || s === 14) && i > 0.4 ? 2 : 1), stepDur * 1.7, i);
      if ((i > 0.25 && s % 2 === 0) || i > 0.55) arp(t, c.n[ARP[s] % 4] * (i > 0.8 && s % 4 === 3 ? 2 : 1), stepDur * 0.9, 0.05 + 0.05 * i);
      if (M.endT && t >= M.endT - 10 && t < M.endT) {
        var q = (t - (M.endT - 10)) / 10;
        arp(t, PHR[PH_PAT[s]] * (q > 0.6 ? 2 : 1), stepDur * 0.8, q > 0.5 ? 0.03 : 0.045 + 0.02 * q);   // 最后 5 秒把高频让给上升音和滴答
      }
      if (i > 0.7 && s === 0) stab(t, [c.n[0] * 2, c.n[1] * 2, c.n[2] * 2], 0.045);
    }
    // 把已排好的音乐推进到 until（ctx 时间）
    E.scheduleUntil = function (until) {
      if (!M.on || !M.enabled) return;
      var guard = 0;
      while (M.next < until && guard++ < 400) {
        var bpm = 124 + 18 * intensity(M.next);
        if (M.endT && M.next >= M.endT - 10) bpm += 14 * Math.min(1, (M.next - (M.endT - 10)) / 10);   // 最后 10 秒再提速到约 156 BPM
        var sd = 60 / bpm / 4;
        if (M.next >= M.startT - 0.001) playStep(M.step, M.next, sd);
        M.next += sd; M.step++;
      }
    };
    E.startMusic = function (startT, endT, dur, key, enabled) {
      if (M.on && M.key === key) return;
      M.on = true; M.startT = startT; M.endT = endT; M.dur = dur; M.step = 0; M.key = key; M.enabled = enabled !== false;
      M.next = Math.max(startT, ctx.currentTime + 0.05);
      // 中途加入：按进度对齐小节
      M.step = 0;
    };
    E.stopMusic = function () { M.on = false; M.key = ''; };
    E.musicActive = function () { return M.on; };

    // ---- 倒计时
    E.countdown = function (goT) {
      var fr = [523.25, 587.33, 659.25, 698.46, 783.99], now = ctx.currentTime;
      for (var n = 1; n <= 5; n++) {
        var t = goT - 6 + n;
        if (t > now) { tone(t, 'square', fr[n - 1], 0.2, 0.18, sfxBus, { lp: 3500 }); tone(t, 'sine', 110, 0.22, 0.3, sfxBus, { slideTo: 70, slideTime: 0.18 }); }
      }
      if (goT - 1 > now) tone(goT - 1, 'sawtooth', 70, 1.0, 0.11, sfxBus, { slideTo: 330, slideTime: 0.95, lp: 1100, q: 3, attack: 0.3 });
      if (goT > now) {
        tone(goT, 'square', 1046.5, 0.7, 0.16, sfxBus, { lp: 4000 });
        tone(goT, 'square', 1568, 0.7, 0.12, sfxBus, { lp: 4000 });
        tone(goT, 'sawtooth', 523.25, 0.9, 0.12, sfxBus, { lp: 2500 });
        noise(goT - 0.25, 0.9, 0.2, 'bandpass', 400, sfxBus, { sweepTo: 4000, q: 0.8, attack: 0.25 });
      }
    };
    // ---- 最后 10 秒：上升警报 + 滴答
    E.final10 = function (endT) {
      var now = ctx.currentTime, t0 = endT - 10;
      if (endT <= now) return;
      var st = Math.max(t0, now), left = endT - st;
      var f0 = 180 * Math.pow(1400 / 180, (st - t0) / 10);
      tone(st, 'sawtooth', f0, left, 0.05, musicBus, { slideTo: 1400, slideTime: left, lp: 2500, attack: 0.3 });
      noise(st, left, 0.16, 'bandpass', 400 * Math.pow(15, (st - t0) / 10), musicBus, { sweepTo: 6000, q: 6, attack: left * 0.5 });
      // 滴答：前 4 秒每秒 1 次，中间每 0.5 秒，最后 3 秒每 0.25 秒，越来越急
      var times = [], tt;
      for (tt = t0; tt < endT - 6; tt += 1) times.push(tt);
      for (tt = endT - 6; tt < endT - 3; tt += 0.5) times.push(tt);
      for (tt = endT - 3; tt < endT - 0.01; tt += 0.25) times.push(tt);
      times.forEach(function (x) {
        if (x <= now) return;
        var late = x >= endT - 3;
        tone(x, 'square', late ? 2637 : (x >= endT - 6 ? 2093 : 1760), 0.045, late ? 0.2 : 0.13, sfxBus, { lp: 5500, attack: 0.003 });
      });
    };
    // ---- 终点
    E.fanfare = function (t) {
      tone(t, 'sine', 120, 0.9, 0.55, sfxBus, { slideTo: 30, slideTime: 0.7 });
      noise(t, 1.6, 0.3, 'highpass', 3000, sfxBus, { attack: 0.004 });
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) { tone(t + i * 0.14, 'sawtooth', f, 0.3, 0.13, sfxBus, { lp: 3200 }); });
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f) { tone(t + 0.62, 'sawtooth', f, 1.8, 0.07, sfxBus, { lp: 3000, attack: 0.02 }); });
      noise(t + 0.6, 2.0, 0.3, 'highpass', 4500, sfxBus);
      noise(t + 0.3, 3.8, 0.2, 'bandpass', 1500, sfxBus, { q: 0.4, attack: 0.9 });
    };
    // ---- 颁奖：冲线后的庆祝尾奏（大调、轻快，约 8 秒渐弱），避免高潮后能量断崖
    E.outro = function (t0) {
      var C = [[261.63, 329.63, 392, 523.25], [196, 246.94, 293.66, 392], [220, 261.63, 329.63, 440], [174.61, 220, 261.63, 349.23]];
      for (var st = 0; st < 64; st++) {
        var t = t0 + 1.2 + st * 0.125, fade = 1 - st / 70, ch = C[Math.floor(st / 16) % 4], s = st % 16;
        if (s % 4 === 0) { tone(t, 'sine', 120, 0.2, 0.3 * fade, musicBus, { slideTo: 45, slideTime: 0.06 }); }
        if (s % 2 === 0) tone(t, 'sawtooth', ch[[0, 1, 2, 3, 2, 1, 2, 3][(s / 2) % 8]], 0.2, 0.05 * fade, musicBus, { lp: 2600, q: 2, detune: 6 });
        if (s === 0) ch.forEach(function (f) { tone(t, 'sawtooth', f / 2, 2.0, 0.035 * fade, musicBus, { lp: 1400, attack: 0.04 }); });
        if (s % 4 === 2) noise(t, 0.04, 0.05 * fade, 'highpass', 7500, musicBus);
      }
    };
    E.ding = function (t) { tone(t, 'sine', 784, 0.12, 0.12, sfxBus); tone(t + 0.09, 'sine', 1174.7, 0.22, 0.12, sfxBus); };
    E.chime = function (t) { [1046.5, 1318.5, 1568].forEach(function (f, i) { tone(t + i * 0.07, 'triangle', f, 0.3, 0.1, sfxBus); }); };

    // ---- 大厅氛围垫音
    var pad = null;
    E.lobbyStart = function () {
      if (pad) return;
      var g = ctx.createGain(), f = ctx.createBiquadFilter(), lfo = ctx.createOscillator(), lg = ctx.createGain(), oscs = [];
      g.gain.value = 0.0001; g.gain.linearRampToValueAtTime(0.05, ctx.currentTime + 2.5);
      f.type = 'lowpass'; f.frequency.value = 650; f.Q.value = 2;
      lfo.frequency.value = 0.12; lg.gain.value = 260; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
      [110, 164.81, 220, 261.63, 329.63].forEach(function (fr, i) {
        var o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = (i % 2 ? 7 : -7);
        o.connect(f); o.start(); oscs.push(o);
      });
      f.connect(g); g.connect(musicBus);
      pad = { g: g, oscs: oscs.concat([lfo]) };
    };
    E.lobbyStop = function (fade) {
      if (!pad) return;
      var p = pad, tt = ctx.currentTime, fd = fade || 0.8;
      pad = null;
      p.g.gain.cancelScheduledValues(tt); p.g.gain.setValueAtTime(p.g.gain.value, tt); p.g.gain.linearRampToValueAtTime(0.0001, tt + fd);
      p.oscs.forEach(function (o) { try { o.stop(tt + fd + 0.1); } catch (e) { /* ignore */ } });
    };

    // ---- 引擎声：跟随领跑者点击速度
    var eng = null;
    E.engine = function (cps) {
      var now = ctx.currentTime, freq = 55 + Math.min(14, Math.max(0, cps)) * 17;
      if (!eng) {
        var g = ctx.createGain(), f = ctx.createBiquadFilter(), a = ctx.createOscillator(), b = ctx.createOscillator();
        g.gain.value = 0.0001; f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 5;
        a.type = 'sawtooth'; b.type = 'sawtooth'; b.detune.value = 9; a.frequency.value = freq; b.frequency.value = freq * 1.003;
        a.connect(f); b.connect(f); f.connect(g); g.connect(sfxBus); a.start(); b.start();
        eng = { g: g, a: a, b: b, f: f };
      }
      eng.a.frequency.setTargetAtTime(freq, now, 0.12); eng.b.frequency.setTargetAtTime(freq * 1.003, now, 0.12);
      eng.f.frequency.setTargetAtTime(500 + cps * 70, now, 0.15);
      eng.g.gain.setTargetAtTime(cps > 0.3 ? 0.045 : 0.012, now, 0.2);
    };
    E.engineOff = function () {
      if (!eng) return;
      var e = eng, tt = ctx.currentTime;
      eng = null;
      e.g.gain.setTargetAtTime(0.0001, tt, 0.15);
      try { e.a.stop(tt + 1); e.b.stop(tt + 1); } catch (er) { /* ignore */ }
    };

    E.stopAll = function () { E.stopMusic(); E.lobbyStop(0.5); E.engineOff(); };
    return E;
  }

  // ------------------------------------------------------------------ 离线渲染（用于自动检查音频是否正常）
  function renderDemo(totalSec, sampleRate, goAt, raceSec) {
    var sr = sampleRate || 22050;
    var oc = new OfflineAudioContext(1, Math.ceil(totalSec * sr), sr);
    var E = Engine(oc, oc.destination);
    var goT = goAt || 6, dur = raceSec || (totalSec - goT - 4), endT = goT + dur;
    E.countdown(goT);
    E.startMusic(goT, endT, dur, 'demo');
    E.scheduleUntil(totalSec);
    E.final10(endT);
    E.ding(goT + 3); E.chime(goT + 10);
    E.fanfare(endT + 0.1); E.outro(endT + 0.1);
    return oc.startRendering();
  }

  // ------------------------------------------------------------------ 实时封装（浏览器里使用）
  function create(opts) {
    opts = opts || {};
    var S = { unlocked: false, muted: false, vol: 0.8, enabled: true, last: null, key: '' };
    try { var v = parseFloat(localStorage.getItem('tr_vol')); if (isFinite(v)) S.vol = Math.max(0, Math.min(1, v)); S.muted = localStorage.getItem('tr_muted') === '1'; } catch (e) { /* ignore */ }
    var ctx = null, E = null, timer = null, custom = { race: null, lobby: null };

    function nowMs() { return opts.nowMs ? opts.nowMs() : Date.now(); }
    function toCtx(ms) { return ctx.currentTime + (ms - nowMs()) / 1000; }
    function applyVol() { if (E) E.master.gain.setTargetAtTime(S.muted ? 0 : S.vol, ctx.currentTime, 0.05); }
    function persist() { try { localStorage.setItem('tr_vol', String(S.vol)); localStorage.setItem('tr_muted', S.muted ? '1' : '0'); } catch (e) { /* ignore */ } }

    var tracks = {};
    function probe() {
      try {
        fetch('/api/audio').then(function (r) { return r.json(); }).then(function (j) {
          if (j.lobbyFile) {
            var el = new Audio('/audio/' + encodeURIComponent(j.lobbyFile)); el.loop = true; el.preload = 'auto';
            custom.lobby = el; if (ctx) hook('lobby');
          }
        }).catch(function () { /* ignore */ });
      } catch (e) { /* ignore */ }
    }
    function hook(name) {
      var el = custom[name]; if (!el || el._hooked || !ctx) return; el._hooked = true;
      try { var src = ctx.createMediaElementSource(el); src.connect(E.musicBus); } catch (e) { /* ignore */ }
    }
    // 主持人在比赛设置里选的配乐（'default' 或 public/audio/ 里的文件名）
    function raceTrack(cfg) {
      var n = cfg && cfg.soundtrack;
      if (!n || n === 'default') { custom.race = null; return null; }
      if (!tracks[n]) { var el = new Audio('/audio/' + encodeURIComponent(n)); el.loop = true; el.preload = 'auto'; tracks[n] = el; }
      custom.race = tracks[n]; hook('race'); return custom.race;
    }
    probe();
    function playCustom(name) { var el = custom[name]; if (!el) return false; hook(name); try { el.currentTime = 0; el.play(); } catch (e) { /* ignore */ } return true; }
    function stopCustom() { Object.keys(tracks).forEach(function (k) { try { tracks[k].pause(); } catch (e) { /* ignore */ } }); if (custom.lobby) { try { custom.lobby.pause(); } catch (e) { /* ignore */ } } }

    function unlock() {
      if (!ctx) {
        var AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
        ctx = new AC(); E = Engine(ctx);
        timer = setInterval(function () { if (E) E.scheduleUntil(ctx.currentTime + 0.18); }, 30);
        hook('race'); hook('lobby');
      }
      if (ctx.state !== 'running') ctx.resume();
      S.unlocked = true; applyVol();
      if (S.last) { S.key = ''; onPhase(S.last); }
    }

    function onPhase(m) {
      S.last = m;
      if (!ctx || !S.enabled || !S.unlocked) return;
      var cfg = m.config || {}, dur = cfg.durationSec || 60;
      var rt = raceTrack(cfg);   // 选了自带配乐就提前开始下载
      var key = m.phase + ':' + m.countdownEnd + ':' + m.startAt;
      if (key === S.key) return; S.key = key;
      if (m.phase === 'lobby') {
        E.stopMusic(); E.engineOff(); stopCustom();
        if (!playCustom('lobby')) E.lobbyStart();
      } else if (m.phase === 'countdown') {
        E.lobbyStop(0.8); stopCustom();
        var go = toCtx(m.countdownEnd);
        E.countdown(go);
        E.startMusic(go, go + dur, dur, 'm' + m.countdownEnd, !rt);
        if (rt) setTimeout(function () { playCustom('race'); }, Math.max(0, m.countdownEnd - nowMs()));
      } else if (m.phase === 'racing') {
        E.lobbyStop(0.4);
        var st = toCtx(m.startAt), en = toCtx(m.endAt);
        if (!E.musicActive()) E.startMusic(st, en, dur, 'm' + m.startAt, !rt);   // 倒计时阶段已排好则不重来
        if (rt && rt.paused) { var seek = Math.max(0, (nowMs() - m.startAt) / 1000); playCustom('race'); if (seek > 1) { try { rt.currentTime = seek % (rt.duration || 1e9); } catch (e) { /* ignore */ } } }
        E.final10(en);
      } else if (m.phase === 'finished') {
        E.stopMusic(); E.engineOff(); stopCustom();
        E.fanfare(ctx.currentTime + 0.05); if (!rt) E.outro(ctx.currentTime + 0.05);
      }
    }

    return {
      state: S,
      unlock: unlock,
      onPhase: onPhase,
      event: function (ev) {
        if (!ctx || !S.enabled || !S.unlocked) return;
        var t = ctx.currentTime + 0.02;
        if (ev.k === 'leader') E.ding(t); else if (ev.k === 'fastest') E.chime(t);
      },
      engine: function (cps) { if (ctx && S.enabled && S.unlocked && S.last && S.last.phase === 'racing') E.engine(cps); },
      setEnabled: function (on) {
        on = on !== false; if (on === S.enabled) return;
        S.enabled = on;
        if (!on && E) { E.stopAll(); stopCustom(); S.key = ''; }
        else if (on && S.last) { S.key = ''; onPhase(S.last); }
      },
      setVolume: function (v) { S.vol = Math.max(0, Math.min(1, v)); persist(); applyVol(); },
      toggleMute: function () { S.muted = !S.muted; persist(); applyVol(); }
    };
  }

  root.RaceAudio = { create: create, renderDemo: renderDemo, Engine: Engine };
})(typeof window !== 'undefined' ? window : this);
