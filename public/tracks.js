/* 赛道定义（示意图，非官方地图）。坐标系 1100 x 700。
 * 每条赛道提供：id、中英文名、kind、路径。起点/终点线在路径起点（f = 0）。
 * 跑动方向：路径方向（屏幕上多为逆时针）。
 */
(function (root) {
  'use strict';

  // 从第一段中点出发的"圆角折线"闭合路径
  function rounded(pts, r) {
    var n = pts.length, d = '';
    var mx = (pts[0][0] + pts[1][0]) / 2, my = (pts[0][1] + pts[1][1]) / 2;
    d += 'M' + mx.toFixed(1) + ' ' + my.toFixed(1);
    for (var k = 1; k <= n; k++) {
      var i = k % n, p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n];
      var v1 = [p0[0] - p1[0], p0[1] - p1[1]], v2 = [p2[0] - p1[0], p2[1] - p1[1]];
      var l1 = Math.hypot(v1[0], v1[1]), l2 = Math.hypot(v2[0], v2[1]);
      var rr = Math.min(r, l1 / 2, l2 / 2);
      var a = [p1[0] + v1[0] / l1 * rr, p1[1] + v1[1] / l1 * rr];
      var b = [p1[0] + v2[0] / l2 * rr, p1[1] + v2[1] / l2 * rr];
      d += ' L' + a[0].toFixed(1) + ' ' + a[1].toFixed(1) + ' Q' + p1[0] + ' ' + p1[1] + ' ' + b[0].toFixed(1) + ' ' + b[1].toFixed(1);
    }
    return d + ' Z';
  }

  // Catmull-Rom 闭合平滑曲线（第一个点即起点）
  function smooth(pts) {
    var n = pts.length, d = 'M' + pts[0][0] + ' ' + pts[0][1];
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      var c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      var c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ' C' + c1[0].toFixed(1) + ' ' + c1[1].toFixed(1) + ',' + c2[0].toFixed(1) + ' ' + c2[1].toFixed(1) + ',' + p2[0] + ' ' + p2[1];
    }
    return d + ' Z';
  }

  // 体育场跑道：半径 R、直道半长 a、中心 (cx, cy)，起点在下方直道中点，沿逆时针
  function stadium(cx, cy, a, R) {
    return 'M' + cx + ' ' + (cy + R) + ' H' + (cx + a) + ' A' + R + ' ' + R + ' 0 0 0 ' + (cx + a) + ' ' + (cy - R) +
      ' H' + (cx - a) + ' A' + R + ' ' + R + ' 0 0 0 ' + (cx - a) + ' ' + (cy + R) + ' H' + cx + ' Z';
  }

  // ---- Sepang（示意）：长直道 + 两端发卡弯 + 一段连续弯道
  var sepang = [
    [420, 575], [760, 575], [900, 563], [985, 505], [990, 430], [930, 392], [850, 405], [805, 360],
    [850, 305], [940, 275], [975, 205], [930, 135], [840, 112], [700, 98], [450, 90], [230, 90],
    [130, 112], [92, 175], [150, 228], [250, 238], [292, 292], [232, 352], [132, 382], [80, 452], [80, 530], [130, 572]
  ];

  // ---- Singapore Marina Bay（示意）：直角街道赛道，多个 90° 弯
  var singapore = [
    [400, 590], [950, 590], [950, 515], [840, 515], [840, 445], [960, 445], [960, 335], [870, 335],
    [870, 260], [990, 260], [990, 110], [850, 110], [850, 185], [740, 185], [740, 100], [560, 100],
    [560, 185], [400, 185], [400, 100], [110, 100], [110, 250], [235, 250], [235, 335], [110, 335], [110, 590]
  ];

  var lanes = 8, laneW = 22, R0 = 250, A = 235, CX = 550, CY = 350;
  var ovalLanes = [];
  for (var k = 0; k < lanes; k++) ovalLanes.push(stadium(CX, CY, A, R0 - laneW * k - laneW / 2));

  root.TRACKS = {
    sepang: { id: 'sepang', kind: 'circuit', nameEn: 'SEPANG CIRCUIT', nameCn: '雪邦赛道（示意）', d: smooth(sepang), width: 58 },
    singapore: { id: 'singapore', kind: 'circuit', nameEn: 'MARINA BAY STREET CIRCUIT', nameCn: '新加坡滨海湾街道赛道（示意）', d: rounded(singapore, 34), width: 54 },
    oval: {
      id: 'oval', kind: 'oval', nameEn: 'STADIUM TRACK', nameCn: '体育场跑道', lanes: ovalLanes,
      outer: stadium(CX, CY, A, R0), infield: stadium(CX, CY, A, R0 - laneW * lanes),
      boundaries: (function () { var a = []; for (var i = 0; i <= lanes; i++) a.push(stadium(CX, CY, A, R0 - laneW * i)); return a; })(),
      start: { x: CX, y1: CY + R0, y2: CY + R0 - laneW * lanes }
    },
    straight: { id: 'straight', kind: 'lanes', nameEn: 'DRAG STRIP', nameCn: '直线赛道' }
  };
  root.TRACK_ORDER = ['sepang', 'singapore', 'oval', 'straight'];
})(typeof window !== 'undefined' ? window : this);
