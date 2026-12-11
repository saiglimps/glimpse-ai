/* iris.js — the animated "eye" of Glimpse. */
(function () {
  'use strict';
  var live = null;

  function start(canvas, opts) {
    stop();
    var ctx = canvas.getContext('2d');
    var size = canvas.clientWidth || 240;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = canvas.height = size * dpr;
    ctx.scale(dpr, dpr);
    var self = { raf: 0, mode: 'idle' };
    var still = opts && opts.still;

    function arc(r, from, len, color, width) {
      ctx.beginPath(); ctx.arc(0, 0, r, from, from + len);
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'round';
      ctx.shadowColor = color; ctx.shadowBlur = 14; ctx.stroke(); ctx.shadowBlur = 0;
    }

    function draw(ms) {
      var busy = self.mode === 'thinking';
      var t = ms / 1000, R = size / 2;
      ctx.clearRect(0, 0, size, size);
      ctx.save(); ctx.translate(R, R);

      var glow = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      glow.addColorStop(0, busy ? 'rgba(255,46,99,.40)' : 'rgba(123,44,255,.42)');
      glow.addColorStop(1, 'rgba(7,3,15,0)');
      ctx.fillStyle = glow; ctx.fillRect(-R, -R, size, size);

      // iris fibres
      for (var i = 0; i < 120; i++) {
        var a = (i / 120) * Math.PI * 2;
        var wave = Math.sin(a * 5 + t * (busy ? 6 : 1.1)) * Math.sin(a * 3 - t * (busy ? 4 : 0.7));
        var r1 = R * 0.38, r2 = R * (0.60 + 0.09 * wave);
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
        ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
        ctx.strokeStyle = Math.sin(a + t * 0.3) > 0.2 ? 'rgba(255,60,115,.60)' : 'rgba(170,110,255,.70)';
        ctx.lineWidth = 1.2; ctx.stroke();
      }
      var spin = t * (busy ? 2.4 : 0.22);
      arc(R * 0.78, spin, 2.1, '#a45cff', 3);
      arc(R * 0.78, spin + Math.PI, 1.2, '#ff2e63', 3);
      arc(R * 0.88, -spin * 0.7, 0.7, 'rgba(255,46,99,.8)', 1.5);
      arc(R * 0.88, -spin * 0.7 + 2.6, 1.6, 'rgba(164,92,255,.8)', 1.5);

      var pupil = R * (0.2 + 0.018 * Math.sin(t * (busy ? 7 : 1.6)));
      var core = ctx.createRadialGradient(0, 0, 0, 0, 0, pupil * 1.7);
      core.addColorStop(0, '#fff'); core.addColorStop(0.45, '#cfa9ff'); core.addColorStop(1, 'rgba(123,44,255,0)');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, pupil * 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(pupil * 0.55, -pupil * 0.55, pupil * 0.2, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    function loop(ms) {
      if (!canvas.isConnected) return;
      draw(ms);
      self.raf = requestAnimationFrame(loop);
    }
    if (still) draw(1200); else self.raf = requestAnimationFrame(loop);
    live = self;
    return self;
  }

  function stop() { if (live) cancelAnimationFrame(live.raf); live = null; }

  window.Iris = { start: start, stop: stop, mode: function (m) { if (live) live.mode = m; } };
})();
