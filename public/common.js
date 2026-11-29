/* 三个页面共用：WebSocket 自动重连 + 与服务器对时 */
(function (root) {
  'use strict';
  function connect(opts) {
    var ws = null, retry = 0, bestRtt = Infinity, lastSync = 0;
    var api = {
      offset: 0, rtt: 0, connected: false,
      send: function (o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); },
      now: function () { return Date.now() + api.offset; }
    };
    function ping() { api.send({ t: 'ping', c: Date.now() }); }
    function open() {
      var proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      try { ws = new WebSocket(proto + location.host + '/ws'); } catch (e) { return setTimeout(open, 1500); }
      ws.onopen = function () {
        retry = 0; api.connected = true; bestRtt = Infinity;
        var h = typeof opts.hello === 'function' ? opts.hello() : opts.hello; h.t = 'hello'; api.send(h);
        ping(); setTimeout(ping, 400); setTimeout(ping, 1200);
        if (opts.onOpen) opts.onOpen();
      };
      ws.onmessage = function (e) {
        var m; try { m = JSON.parse(e.data); } catch (_) { return; }
        if (m.t === 'pong') {
          var t1 = Date.now(), rtt = t1 - m.c;
          // 只采纳延迟较低的样本，对时更准
          if (rtt <= bestRtt + 30 || t1 - lastSync > 20000) {
            bestRtt = Math.min(bestRtt, rtt); lastSync = t1;
            api.offset = m.s + rtt / 2 - t1; api.rtt = rtt;
          }
          return;
        }
        opts.onMsg(m);
      };
      ws.onclose = function () {
        api.connected = false; if (opts.onClose) opts.onClose();
        setTimeout(open, Math.min(3000, 300 * (++retry)));
      };
      ws.onerror = function () { try { ws.close(); } catch (_) { /* ignore */ } };
    }
    setInterval(ping, 8000);
    open();
    return api;
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function fmtTime(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000));
    return pad2(Math.floor(s / 60)) + ':' + pad2(s % 60);
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  root.TR = { connect: connect, fmtTime: fmtTime, esc: esc, pad2: pad2 };
})(window);
