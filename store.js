/* store.js — everything Glimpse saves, kept on this device only.
   Stage 2 replaces the load/save functions with calls to your own server. */
(function () {
  'use strict';
  var KEY = 'glimpse.v1';
  var broken = false;

  function blank() {
    return {
      v: 1,
      settings: { name: '', wit: true, suggestMemories: true, reminders: true, learningAllowed: false, motion: true, bigText: false },
      chats: [], activeChat: null, memories: [], tasks: [], sources: [], activity: []
    };
  }

  // Rejects anything that doesn't look like Glimpse data (used for loading and restoring backups).
  function clean(raw) {
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return null;
    var base = blank();
    ['chats', 'memories', 'tasks', 'sources', 'activity'].forEach(function (k) {
      if (Array.isArray(raw[k])) base[k] = raw[k].filter(function (x) { return x && typeof x === 'object'; });
    });
    base.chats.forEach(function (c) { if (!Array.isArray(c.messages)) c.messages = []; });
    base.tasks.forEach(function (t) { if (!Array.isArray(t.history)) t.history = []; });
    Object.keys(base.settings).forEach(function (k) {
      if (raw.settings && typeof raw.settings[k] === typeof base.settings[k]) base.settings[k] = raw.settings[k];
    });
    base.activeChat = typeof raw.activeChat === 'string' ? raw.activeChat : null;
    return base;
  }

  function load() {
    try { return clean(JSON.parse(localStorage.getItem(KEY))) || blank(); }
    catch (e) { broken = true; return blank(); }
  }

  var Store = {
    state: load(),
    save: function () {
      try { localStorage.setItem(KEY, JSON.stringify(Store.state)); broken = false; }
      catch (e) { broken = true; }
      return !broken;
    },
    working: function () { return !broken; },
    id: function () { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
    log: function (text) {
      Store.state.activity.unshift({ at: Date.now(), text: text });
      Store.state.activity.length = Math.min(Store.state.activity.length, 40);
    },
    backup: function () { return JSON.stringify(Store.state); },
    restore: function (text) {
      var data = null;
      try { data = clean(JSON.parse(text)); } catch (e) { /* not JSON */ }
      if (!data) return false;
      Store.state = data;
      return Store.save();
    },
    erase: function () { Store.state = blank(); try { localStorage.removeItem(KEY); } catch (e) { broken = true; } }
  };
  window.Store = Store;
})();
