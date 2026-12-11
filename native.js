/* native.js — talks to the Android app when Glimpse runs inside it. In a normal browser it does nothing. */
(function () {
  'use strict';
  var port = window.GlimpseNative, waiting = {}, next = 1, listeners = {};
  if (port) {
    port.onmessage = function (e) {
      var m;
      try { m = JSON.parse(e.data); } catch (x) { return; }
      if (m.event) { if (listeners[m.event]) listeners[m.event](m); return; }
      if (waiting[m.id]) { waiting[m.id](m); delete waiting[m.id]; }
    };
  }
  window.Phone = {
    available: !!port,
    ask: function (kind, data) {
      return new Promise(function (resolve) {
        if (!port) return resolve({ ok: false, text: 'That needs the Glimpse Android app.' });
        var id = next++;
        waiting[id] = resolve;
        port.postMessage(JSON.stringify(Object.assign({}, data, { id: id, kind: kind })));
      });
    },
    on: function (event, fn) { listeners[event] = fn; }
  };
})();
