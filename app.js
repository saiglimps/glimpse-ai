/* app.js — screens and buttons. All text from you is added with textContent, never as HTML. */
(function () {
  'use strict';

  var main = document.getElementById('main');
  var sheet = document.getElementById('sheet');
  var app = document.getElementById('app');
  var S = function () { return Store.state; };
  var thinking = null;          // id of the chat Glimpse is replying in
  var memFilter = 'All', memQuery = '', draft = '';
  var CATEGORIES = ['About me', 'Preference', 'Important', 'Project'];
  var coreModel = '';           // name of the model behind the Core, if any
  var voiceOn = false;          // a spoken conversation is running
  var voiceRun = 0;

  /* ---------- helpers ---------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'class') el.className = v;
      else if (k === 'value') el.value = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  }
  function add(el, c) {
    if (Array.isArray(c)) c.forEach(function (x) { add(el, x); });
    else if (c !== null && c !== undefined && c !== false) el.append(c);
  }
  function icon(name) {
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg'), use = document.createElementNS(ns, 'use');
    svg.setAttribute('class', 'ic'); use.setAttribute('href', '#i-' + name); svg.append(use);
    return svg;
  }
  function btn(label, onclick, cls) { return h('button', { type: 'button', class: cls || 'btn', onclick: onclick }, label); }
  function when(ts) {
    var d = new Date(ts), now = new Date();
    var time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return d.toDateString() === now.toDateString() ? 'Today ' + time : d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + time;
  }
  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3500);
  }
  function save() {
    if (!Store.save()) toast('This browser is blocking storage, so changes will be lost when you close it.');
    badges();
  }
  function copy(text, done) {
    var fail = function () { openSheet('Copy this text', [h('textarea', { rows: 8, readonly: true, value: text, onfocus: function (e) { e.target.select(); } })]); };
    if (!navigator.clipboard) return fail();
    navigator.clipboard.writeText(text).then(function () { toast(done); }, fail);
  }

  /* ---------- bottom sheet (used instead of browser pop-ups) ---------- */
  function openSheet(title, fields, okLabel, onOk, danger) {
    var form = h('form', {
      onsubmit: function (e) { e.preventDefault(); if (!onOk || onOk() !== false) sheet.close(); }
    },
      h('h2', {}, title), fields,
      h('div', { class: 'row' },
        onOk ? h('button', { type: 'submit', class: 'btn ' + (danger ? 'danger' : 'primary') }, okLabel) : null,
        btn(onOk ? 'Cancel' : 'Close', function () { sheet.close(); })));
    sheet.replaceChildren(form);
    if (!sheet.open) sheet.showModal();
  }
  function confirmSheet(title, body, okLabel, onOk) { openSheet(title, [h('p', { class: 'muted' }, body)], okLabel, onOk, true); }
  function field(label, control) { return h('label', { class: 'field' }, label, control); }

  /* ---------- chats ---------- */
  function chatById(id) { return S().chats.find(function (c) { return c.id === id; }); }
  function activeChat() { return chatById(S().activeChat); }
  function newChat() {
    var empty = S().chats.find(function (c) { return !c.messages.length; });
    var c = empty || { id: Store.id(), title: 'New conversation', created: Date.now(), updated: Date.now(), messages: [] };
    if (!empty) S().chats.unshift(c);
    S().activeChat = c.id; save(); go('chat');
  }
  function brainInput(text, variant) {
    return { text: text, variant: variant, now: new Date(), settings: S().settings, memories: S().memories };
  }
  function applyAction(a) {
    if (!a) return;
    if (a.type === 'memory') { addMemory(a.text, 'About me', 'pending', 'chat'); Store.log('Glimpse suggested a memory for your approval'); }
    if (a.type === 'task') addTask(a.title, a.due ? 'reminder' : 'todo', a.due);
  }
  function send(text) {
    text = text.trim();
    if (!text || thinking) return false;
    var c = activeChat();
    if (!c) { c = { id: Store.id(), title: 'New conversation', created: Date.now(), updated: Date.now(), messages: [] }; S().chats.unshift(c); S().activeChat = c.id; }
    if (!c.messages.length) { c.title = text.length > 34 ? text.slice(0, 33) + '…' : text; Store.log('Started a conversation'); }
    c.messages.push({ id: Store.id(), role: 'user', text: text, at: Date.now() });
    c.updated = Date.now(); thinking = c.id; draft = ''; save(); go('chat');
    Brain.generate(brainInput(text, c.messages.length >> 1)).then(function (r) {
      return resolveReply(c, text, r);
    }).then(function (r) {
      thinking = null;
      if (!chatById(c.id)) return render();   // conversation was deleted meanwhile
      c.messages.push({ id: Store.id(), role: 'glimpse', text: r.text, at: Date.now(), acted: !!r.acted, n: c.messages.length >> 1 });
      save(); if (route() === 'chat') render();
      if (voiceOn) speakThenListen(r.text);
    });
    return true;
  }

  // Runs commands on the phone, or passes conversation to the Core when one with a model is connected.
  function resolveReply(c, text, r) {
    var a = r.action;
    if (a && (a.type === 'memory' || a.type === 'task')) { applyAction(a); return { text: r.text, acted: true }; }
    if (a) return runAction(a, 'user');
    if (!r.chat || !Phone.available) return r;
    var aboutScreen = hasShot() && /\b(this|that|it|screen|screenshot|picture|image|chart|photo|video)\b/i.test(text);
    if (!coreModel) return aboutScreen ? { text: searchShot(text) } : r;
    return Phone.ask('chat', {
      text: text, name: S().settings.name, useScreen: aboutScreen,
      history: c.messages.slice(-12).map(function (m) { return { role: m.role, text: m.text }; }),
      memories: Brain.findMemories(text, S().memories).map(function (m) { return m.text; })
    }).then(function (res) {
      if (!res.ok || !res.action) return { text: res.text };
      // A model's suggestion: the app asks you before doing it.
      return runAction(res.action, 'model').then(function (done) { return { text: res.text + '\n\n' + done.text, acted: true }; });
    });
  }
  function runAction(a, source) {
    if (!Phone.available) return Promise.resolve({ text: 'That needs the Glimpse Android app. This browser version can\'t control your phone.', acted: true });
    return Phone.ask('action', { type: a.type, argument: a.argument, source: source }).then(function (res) {
      if (res.ok && a.type === 'FORGET_SCREEN') shot = null;
      if (res.ok && (a.type === 'OPEN_APP' || a.type === 'OPEN_URL' || a.type === 'SEARCH_WEB')) endVoice();
      Store.log(res.text);
      return { text: res.text, acted: true };
    });
  }

  /* ---------- screenshots (held in memory, never saved) ---------- */
  var shot = null;
  function hasShot() { return shot && Date.now() - shot.at < 600000; }
  function searchShot(question) {
    var words = (question.toLowerCase().match(/[a-z0-9]{3,}/g) || []).filter(function (w) { return !/^(this|that|what|the|does|screen|say|about|there|picture|image|screenshot)$/.test(w); });
    var lines = shot.text.split('\n').filter(function (l) { return words.some(function (w) { return l.toLowerCase().indexOf(w) !== -1; }); });
    if (lines.length) return 'In the screenshot I can read:\n' + lines.slice(0, 6).join('\n');
    return 'I can read the text in the screenshot, but without an AI model I can\'t interpret pictures or charts.';
  }
  Phone.on('screen', function (e) {
    shot = { text: e.text || '', at: Date.now() };
    var c = activeChat();
    if (!c) { newChat(); c = activeChat(); }
    var seen = shot.text.trim();
    c.messages.push({ id: Store.id(), role: 'glimpse', at: Date.now(), acted: true,
      text: (seen ? 'Here is the text I can read:\n' + (seen.length > 700 ? seen.slice(0, 700) + '…' : seen) : 'I got the screenshot, but found no readable text.') +
        (coreModel ? '\n\nAsk me about it, for example "explain this".' : '\n\nUnderstanding pictures needs an AI model connected to your Core.') });
    c.updated = Date.now(); Store.log('Looked at your screen'); save();
    if (route() === 'chat') render(); else go('chat');
  });

  /* ---------- spoken conversation ---------- */
  function startVoice() {
    voiceOn = true;
    var run = ++voiceRun;
    toast('Listening…');
    Iris.mode('thinking');
    Phone.ask('listen').then(function (res) {
      if (run !== voiceRun) return;
      Iris.mode('idle');
      if (!res.ok) { endVoice(); return toast(res.text); }
      if (/^(stop|goodbye|bye|that'?s all|end (the )?(session|conversation))[.!]?$/i.test(res.text.trim())) { endVoice(); return toast('Voice conversation ended'); }
      if (!send(res.text)) endVoice();
    });
  }
  function speakThenListen(text) {
    var run = ++voiceRun;
    Phone.ask('speak', { text: text }).then(function () { if (voiceOn && run === voiceRun) startVoice(); });
  }
  function endVoice() {
    if (!voiceOn) return;
    voiceOn = false; voiceRun++;
    Phone.ask('silence');
    if (route() === 'chat') render();
  }
  function checkCore() {
    if (!Phone.available) return Promise.resolve({ ok: false, text: '' });
    return Phone.ask('core.test').then(function (res) {
      coreModel = res.ok && res.mode === 'model' ? res.model : '';
      document.getElementById('mode-chip').textContent = coreModel ? 'Core model on' : 'Test mode';
      return res;
    });
  }
  function regenerate(c, msg) {
    var i = c.messages.indexOf(msg), q = c.messages[i - 1];
    if (thinking || !q) return;
    thinking = c.id; render();
    Brain.generate(brainInput(q.text, (msg.n || 0) + 1)).then(function (r) {
      thinking = null; msg.n = (msg.n || 0) + 1;
      if (!r.action) msg.text = r.text;
      save(); if (route() === 'chat') render();
    });
  }

  /* ---------- memory & tasks ---------- */
  function addMemory(text, category, status, source) {
    S().memories.unshift({ id: Store.id(), text: text, category: category, status: status, source: source, created: Date.now() });
  }
  function addTask(title, type, due) {
    var status = type === 'job' ? 'waiting' : 'scheduled';
    S().tasks.unshift({ id: Store.id(), title: title, type: type, due: due || null, status: status, created: Date.now(), history: [{ at: Date.now(), text: 'Created' }] });
    Store.log('Added task: ' + title);
  }
  function setTask(t, status, note) {
    t.status = status; t.history.push({ at: Date.now(), text: note });
    Store.log(note + ': ' + t.title); save(); render();
  }
  function checkReminders() {
    var hit = S().tasks.filter(function (t) { return t.type === 'reminder' && t.status === 'scheduled' && t.due <= Date.now(); });
    if (!hit.length || !S().settings.reminders) return;
    hit.forEach(function (t) { t.status = 'due'; t.history.push({ at: Date.now(), text: 'Reminder shown' }); Store.log('Reminder due: ' + t.title); });
    save(); toast('Reminder: ' + hit.map(function (t) { return t.title; }).join(', '));
    if (route() === 'tasks' || route() === 'home') render();
  }
  function badges() {
    [['mem-badge', S().memories.filter(function (m) { return m.status === 'pending'; }).length],
     ['task-badge', S().tasks.filter(function (t) { return t.status === 'due'; }).length]].forEach(function (b) {
      var el = document.getElementById(b[0]); el.textContent = b[1]; el.hidden = !b[1];
    });
  }

  /* ---------- screens ---------- */
  var screens = {};

  screens.home = function () {
    var hour = new Date().getHours();
    var hello = (hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening') + (S().settings.name ? ', ' + S().settings.name : '');
    var canvas = h('canvas', { class: 'iris', 'aria-hidden': 'true' });
    var ask = h('input', { type: 'text', id: 'home-ask', placeholder: 'Ask Glimpse…', 'aria-label': 'Message Glimpse', maxlength: 2000, enterkeyhint: 'send' });
    var open = S().tasks.filter(function (t) { return t.status === 'scheduled' || t.status === 'due'; }).length;
    var page = h('div', { class: 'page' },
      h('section', { class: 'hero' }, canvas,
        h('h1', {}, hello),
        h('p', { class: 'muted' }, coreModel ? 'Connected to your Core, using ' + coreModel + '.' : 'Running on this phone in test mode. No AI model yet.')),
      h('form', { class: 'ask', onsubmit: function (e) { e.preventDefault(); if (ask.value.trim()) { S().activeChat = null; send(ask.value); } } },
        ask, h('button', { class: 'btn primary', type: 'submit' }, 'Send')),
      h('div', { class: 'quick' },
        btn([icon('plus'), 'New chat'], newChat),
        btn([icon('memory'), 'Add memory'], function () { go('memory'); memorySheet(); }),
        btn([icon('tasks'), 'Add task'], function () { go('tasks'); taskSheet(); }),
        btn([icon('learn'), 'Learning'], function () { go('learning'); })),
      h('section', { class: 'panel' }, h('h2', {}, 'Right now'),
        h('dl', {},
          h('dt', {}, 'Background learning'), h('dd', {}, 'Not built yet'),
          h('dt', {}, 'Open tasks'), h('dd', {}, String(open)),
          h('dt', {}, 'Approved memories'), h('dd', {}, String(S().memories.filter(function (m) { return m.status === 'approved'; }).length)))),
      h('section', { class: 'panel' }, h('h2', {}, 'Recent activity'),
        S().activity.length
          ? h('ul', { class: 'list' }, S().activity.slice(0, 6).map(function (a) { return h('li', {}, a.text, h('div', { class: 'muted small' }, when(a.at))); }))
          : h('p', { class: 'muted' }, 'Nothing yet. Send a message or add a task and it will show here.')));
    main.append(page);
    Iris.start(canvas, { still: calm() });
  };

  screens.chat = function () {
    var c = activeChat();
    var msgs = h('div', { class: 'msgs', 'aria-live': 'polite' });
    if (!c || !c.messages.length) {
      var canvas = h('canvas', { class: 'iris small-iris', 'aria-hidden': 'true' });
      msgs.append(h('div', { class: 'empty' }, canvas, h('p', {}, 'How can I help?'),
        h('div', { class: 'row', style: 'justify-content:center' }, ['help', 'who are you?', 'what do you remember?'].map(function (q) { return btn(q, function () { send(q); }); }))));
    } else {
      c.messages.forEach(function (m, i) {
        var actions = m.role === 'glimpse' ? h('div', { class: 'actions' },
          btn('Copy', function () { copy(m.text, 'Reply copied'); }, 'link'),
          i === c.messages.length - 1 && !m.acted ? btn('Regenerate', function () { regenerate(c, m); }, 'link') : null) : null;
        msgs.append(h('div', { class: 'msg ' + m.role }, h('p', {}, m.text), actions));
      });
    }
    var busy = c && thinking === c.id;
    if (busy) msgs.append(h('div', { class: 'msg typing' }, h('p', {}, 'Glimpse is thinking…')));

    var input = h('textarea', { id: 'composer-input', rows: 1, placeholder: 'Message Glimpse…', 'aria-label': 'Message Glimpse', maxlength: 2000, enterkeyhint: 'send', value: draft,
      oninput: function () { draft = input.value; grow(); },
      onkeydown: function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } } });
    function grow() { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 120) + 'px'; }

    main.append(h('div', { class: 'chat' },
      h('div', { class: 'chatbar' },
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Conversation history', onclick: historySheet }, icon('list')),
        h('h1', {}, c ? c.title : 'New conversation'),
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'New conversation', onclick: newChat }, icon('plus'))),
      msgs,
      voiceOn ? h('div', { class: 'row', style: 'justify-content:center;padding-bottom:6px' }, btn('End voice conversation', endVoice, 'btn danger')) : null,
      h('form', { class: 'composer', onsubmit: function (e) { e.preventDefault(); send(input.value); } },
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Microphone', onclick: Phone.available ? startVoice : micSheet }, icon('mic')),
        input,
        h('button', { class: 'iconbtn send', type: 'submit', 'aria-label': 'Send message', onpointerdown: function (e) { e.preventDefault(); } }, icon('send')))));
    msgs.scrollTop = msgs.scrollHeight;
    var cv = msgs.querySelector('canvas');
    if (cv) Iris.start(cv, { still: calm() });
  };

  function micSheet() {
    openSheet('Voice needs the Android app', [h('p', { class: 'muted' }, 'In this browser version, you can dictate with the microphone key on your phone\'s keyboard.')]);
  }

  function historySheet() {
    var list = S().chats.filter(function (c) { return c.messages.length; }).sort(function (a, b) { return b.updated - a.updated; });
    openSheet('Conversations', [list.length ? h('ul', { class: 'list' }, list.map(function (c) {
      return h('li', {},
        btn(c.title, function () { S().activeChat = c.id; save(); sheet.close(); render(); }, 'link'),
        h('div', { class: 'row spread' }, h('span', { class: 'muted small' }, when(c.updated)),
          h('span', { class: 'row' },
            btn('Rename', function () {
              var i = h('input', { type: 'text', value: c.title, maxlength: 60, required: true });
              openSheet('Rename conversation', [field('Name', i)], 'Save name', function () { if (!i.value.trim()) return false; c.title = i.value.trim(); save(); render(); });
            }, 'link'),
            btn('Delete', function () {
              confirmSheet('Delete this conversation?', '"' + c.title + '" will be removed from this phone. This can\'t be undone.', 'Delete conversation', function () {
                S().chats = S().chats.filter(function (x) { return x.id !== c.id; });
                if (S().activeChat === c.id) S().activeChat = null;
                Store.log('Deleted a conversation'); save(); render();
              });
            }, 'link'))));
    })) : h('p', { class: 'muted' }, 'No conversations yet.')]);
  }

  screens.memory = function () {
    var results = h('div', {});
    function fill() {
      var q = memQuery.toLowerCase();
      var items = S().memories.filter(function (m) {
        return m.status === 'approved' && (memFilter === 'All' || m.category === memFilter) && m.text.toLowerCase().indexOf(q) !== -1;
      });
      results.replaceChildren(items.length
        ? h('ul', { class: 'list' }, items.map(function (m) {
            return h('li', {}, m.text, h('div', { class: 'row spread' },
              h('span', { class: 'muted small' }, m.category),
              h('span', { class: 'row' }, btn('Edit', function () { memorySheet(m); }, 'link'), btn('Delete', function () { deleteMemory(m); }, 'link'))));
          }))
        : h('p', { class: 'muted' }, memQuery || memFilter !== 'All' ? 'No memories match.' : 'No memories yet. Add one, or say "remember that …" in chat.'));
    }
    var pending = S().memories.filter(function (m) { return m.status === 'pending'; });
    var seg = h('div', { class: 'seg' }, ['All'].concat(CATEGORIES).map(function (cat) {
      return h('button', { type: 'button', 'aria-pressed': String(cat === memFilter), onclick: function () { memFilter = cat; render(); } }, cat);
    }));
    main.append(h('div', { class: 'page' },
      h('div', { class: 'row spread' }, h('h1', {}, 'Memory'), btn('Add memory', function () { memorySheet(); }, 'btn primary')),
      h('p', { class: 'muted' }, 'Facts Glimpse may use when answering. Saving a memory does not train a model.'),
      pending.length ? h('section', { class: 'panel' }, h('h2', {}, 'Waiting for your approval'),
        h('ul', { class: 'list' }, pending.map(function (m) {
          return h('li', {}, m.text, h('div', { class: 'row' },
            btn('Approve', function () { m.status = 'approved'; Store.log('Approved a memory'); save(); render(); }, 'btn primary'),
            btn('Edit', function () { memorySheet(m); }),
            btn('Reject', function () { S().memories.splice(S().memories.indexOf(m), 1); Store.log('Rejected a memory'); save(); render(); })));
        }))) : null,
      h('input', { type: 'search', id: 'mem-search', placeholder: 'Search memories', 'aria-label': 'Search memories', value: memQuery, oninput: function (e) { memQuery = e.target.value; fill(); } }),
      seg,
      h('section', { class: 'panel' }, results)));
    fill();
  };

  function memorySheet(m) {
    var text = h('textarea', { rows: 3, maxlength: 500, required: true, value: m ? m.text : '' });
    var cat = h('select', {}, CATEGORIES.map(function (c) { return h('option', {}, c); }));
    cat.value = m ? m.category : (memFilter === 'All' ? 'About me' : memFilter);
    openSheet(m ? 'Edit memory' : 'Add memory', [field('What should Glimpse remember?', text), field('Category', cat)], 'Save memory', function () {
      if (!text.value.trim()) return false;
      if (m) { m.text = text.value.trim(); m.category = cat.value; Store.log('Edited a memory'); }
      else { addMemory(text.value.trim(), cat.value, 'approved', 'you'); Store.log('Added a memory'); }
      save(); render();
    });
  }
  function deleteMemory(m) {
    confirmSheet('Delete this memory?', m.text, 'Delete memory', function () {
      S().memories.splice(S().memories.indexOf(m), 1); Store.log('Deleted a memory'); save(); render();
    });
  }

  var STATUS = { scheduled: ['Scheduled', ''], due: ['Due now', 'warn'], done: ['Done', 'ok'], cancelled: ['Cancelled', ''], waiting: ['Waiting for Stage 5', 'warn'] };

  screens.tasks = function () {
    function item(t) {
      var open = t.status !== 'done' && t.status !== 'cancelled';
      return h('li', {},
        h('div', { class: 'row spread' }, h('span', {}, t.title), h('span', { class: 'chip ' + STATUS[t.status][1] }, STATUS[t.status][0])),
        t.due ? h('div', { class: 'muted small' }, 'Reminder: ' + when(t.due)) : null,
        h('div', { class: 'row' },
          open && t.type !== 'job' ? btn('Mark done', function () { setTask(t, 'done', 'Completed'); }, 'link') : null,
          open ? btn('Cancel task', function () { setTask(t, 'cancelled', 'Cancelled'); }, 'link') : null,
          btn('History', function () {
            openSheet(t.title, [h('ul', { class: 'list' }, t.history.map(function (e) { return h('li', {}, e.text, h('div', { class: 'muted small' }, when(e.at))); }))]);
          }, 'link'),
          open ? null : btn('Remove', function () {
            confirmSheet('Remove this task?', 'Its history is removed too.', 'Remove task', function () { S().tasks.splice(S().tasks.indexOf(t), 1); save(); render(); });
          }, 'link')));
    }
    var open = S().tasks.filter(function (t) { return t.status !== 'done' && t.status !== 'cancelled'; });
    var past = S().tasks.filter(function (t) { return open.indexOf(t) === -1; });
    main.append(h('div', { class: 'page' },
      h('div', { class: 'row spread' }, h('h1', {}, 'Tasks'), btn('Add task', taskSheet, 'btn primary')),
      h('p', { class: 'muted' }, 'Reminders alert you only while Glimpse is open. Alerts while you\'re away need the server in Stage 5.'),
      h('section', { class: 'panel' }, h('h2', {}, 'Open'),
        open.length ? h('ul', { class: 'list' }, open.map(item)) : h('p', { class: 'muted' }, 'No open tasks. Try "remind me in 10 minutes to stretch" in chat.')),
      past.length ? h('section', { class: 'panel' }, h('h2', {}, 'Finished and cancelled'), h('ul', { class: 'list' }, past.map(item))) : null));
  };

  function taskSheet() {
    var title = h('input', { type: 'text', maxlength: 160, required: true });
    var type = h('select', {},
      h('option', { value: 'todo' }, 'To-do'),
      h('option', { value: 'reminder' }, 'Reminder'),
      h('option', { value: 'job' }, 'Background job (research, summary)'));
    var due = h('input', { type: 'datetime-local' });
    var dueField = field('Remind me at', due);
    var note = h('p', { class: 'muted small' });
    function sync() {
      dueField.hidden = type.value !== 'reminder';
      note.textContent = type.value === 'job' ? 'This is saved, but nothing can run it until the task engine is built in Stage 5.' : '';
    }
    type.addEventListener('change', sync); sync();
    openSheet('Add task', [field('Task', title), field('Type', type), dueField, note], 'Save task', function () {
      if (!title.value.trim()) return false;
      var at = type.value === 'reminder' ? new Date(due.value).getTime() : null;
      if (type.value === 'reminder' && !(at > Date.now())) { toast('Pick a time in the future for the reminder.'); note.textContent = 'Pick a time in the future.'; return false; }
      addTask(title.value.trim(), type.value, at); save(); render();
    });
  }

  screens.learning = function () {
    var srcs = S().sources;
    function dl(rows) { return h('dl', {}, rows.map(function (r) { return [h('dt', {}, r[0]), h('dd', {}, r[1])]; })); }
    main.append(h('div', { class: 'page' },
      h('h1', {}, 'Learning center'),
      h('p', { class: 'muted' }, 'Three separate systems. Only the first one works today.'),
      h('section', { class: 'panel' }, h('div', { class: 'row spread' }, h('h2', {}, 'Memory'), h('span', { class: 'chip ok' }, 'Working')),
        h('p', { class: 'muted small' }, 'Facts you approve. ' + S().memories.filter(function (m) { return m.status === 'approved'; }).length + ' saved.')),
      h('section', { class: 'panel' }, h('div', { class: 'row spread' }, h('h2', {}, 'Knowledge library'), h('span', { class: 'chip warn' }, 'Stage 6')),
        h('p', { class: 'muted small' }, 'Documents and sources Glimpse can look things up in. List sources you approve now. Nothing is downloaded yet.'),
        srcs.length ? h('ul', { class: 'list' }, srcs.map(function (s) {
          return h('li', {}, h('div', { class: 'row spread' }, h('span', {}, s.name), h('span', { class: 'chip ' + (s.status === 'approved' ? 'ok' : '') }, s.status === 'approved' ? 'Approved' : 'Revoked')),
            btn(s.status === 'approved' ? 'Revoke' : 'Approve again', function () { s.status = s.status === 'approved' ? 'revoked' : 'approved'; Store.log((s.status === 'approved' ? 'Approved' : 'Revoked') + ' source: ' + s.name); save(); render(); }, 'link'),
            btn('Remove', function () { srcs.splice(srcs.indexOf(s), 1); save(); render(); }, 'link'));
        })) : null,
        btn('Add a source', function () {
          var i = h('input', { type: 'text', maxlength: 200, required: true, placeholder: 'A website, book or document name' });
          openSheet('Approve a source', [field('Source', i)], 'Approve source', function () {
            if (!i.value.trim()) return false;
            srcs.push({ id: Store.id(), name: i.value.trim(), status: 'approved', created: Date.now() }); Store.log('Approved source: ' + i.value.trim()); save(); render();
          });
        })),
      h('section', { class: 'panel' }, h('div', { class: 'row spread' }, h('h2', {}, 'Model training'), h('span', { class: 'chip warn' }, 'Stages 6 and 7')),
        dl([['Current job', 'None'], ['Progress', 'Not started'], ['Last completed', 'Never'], ['Next scheduled', 'Not scheduled'], ['Dataset size', '0 documents'], ['Model version', 'No model yet'], ['Evaluation results', 'None'], ['Training logs', 'Empty']]),
        h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn', disabled: true }, 'Pause'), h('button', { class: 'btn', disabled: true }, 'Resume')))));
  };

  screens.preferences = function () {
    var st = S().settings;
    function toggle(key, label) {
      return h('label', { class: 'switch' }, h('span', {}, label),
        h('input', { type: 'checkbox', id: 'set-' + key, checked: st[key] || null, onchange: function (e) { st[key] = e.target.checked; save(); look(); } }));
    }
    function panel(title) { var p = h('section', { class: 'panel' }, h('h2', {}, title)); for (var i = 1; i < arguments.length; i++) add(p, arguments[i]); return p; }
    function note(t) { return h('p', { class: 'muted small' }, t); }
    main.append(h('div', { class: 'page' },
      h('h1', {}, 'Settings'),
      panel('Personality',
        field('What should Glimpse call you?', h('input', { type: 'text', id: 'set-name', maxlength: 30, value: st.name, oninput: function (e) { st.name = e.target.value.trim(); save(); } })),
        toggle('wit', 'A little wit')),
      Phone.available ? phonePanel(panel, note) : panel('Voice', note('Spoken conversation works in the Android app.')),
      panel('Memory', toggle('suggestMemories', 'Let chat suggest memories (you still approve each one)'),
        btn('Delete all memories', function () { confirmSheet('Delete all memories?', 'Every approved and waiting memory is removed. This can\'t be undone.', 'Delete all', function () { S().memories = []; Store.log('Deleted all memories'); save(); render(); }); }, 'btn danger')),
      panel('Tasks and permissions', toggle('reminders', 'Allow reminders'),
        note('Glimpse will always ask before sending messages, spending money, publishing, deleting important information, opening new private data or doing anything irreversible. It can\'t do any of those yet.')),
      panel('Learning', toggle('learningAllowed', 'Allow background learning once it exists'), note('Off by default. Your chats are never used for training without your permission.')),
      panel('Model', h('dl', {}, h('dt', {}, 'Brain in use'), h('dd', {}, coreModel ? coreModel + ' (through your Core)' : Brain.label))),
      panel('Appearance', toggle('motion', 'Animations'), toggle('bigText', 'Larger text')),
      panel('Privacy and backup',
        note('Your data stays in this browser on this phone. It isn\'t encrypted and there\'s no sign-in until Stage 2, so don\'t save passwords or bank details. Clearing browser data erases it.'),
        h('div', { class: 'row', style: 'margin-top:10px' },
          btn('Copy backup', function () { copy(Store.backup(), 'Backup copied. Paste it into a private note.'); }),
          btn('Restore backup', function () {
            var t = h('textarea', { rows: 5, required: true });
            openSheet('Restore backup', [h('p', { class: 'muted small' }, 'This replaces everything currently saved.'), field('Paste your backup here', t)], 'Restore', function () {
              if (!Store.restore(t.value)) { toast('That text isn\'t a Glimpse backup. Paste the whole thing.'); return false; }
              look(); badges(); render(); toast('Backup restored');
            });
          }),
          btn('Erase everything', function () { confirmSheet('Erase everything?', 'Conversations, memories, tasks and settings are removed from this phone.', 'Erase everything', function () { Store.erase(); look(); badges(); render(); toast('Everything erased'); }); }, 'btn danger')))));
  };

  function phonePanel(panel, note) {
    var url = h('input', { type: 'text', id: 'core-url', placeholder: 'http://127.0.0.1:8765', autocapitalize: 'off' });
    var token = h('input', { type: 'text', id: 'core-token', autocapitalize: 'off', autocomplete: 'off', style: '-webkit-text-security:disc' });
    var voice = h('select', { id: 'voice-name' }, h('option', { value: '' }, 'Phone default'));
    var rate = h('input', { type: 'range', id: 'voice-rate', min: 0.5, max: 1.5, step: 0.1, value: 1 });
    var status = note('');
    function fill(s) {
      url.value = s.coreUrl || ''; token.placeholder = s.hasToken ? 'Saved. Leave blank to keep it.' : 'Paste the token';
      voice.replaceChildren(h('option', { value: '' }, 'Phone default'));
      (s.voices || []).forEach(function (v) { voice.append(h('option', { value: v }, v)); });
      voice.value = s.voice || ''; rate.value = s.rate || 1;
    }
    function store() {
      return Phone.ask('settings.set', { coreUrl: url.value, coreToken: token.value, voice: voice.value, rate: Number(rate.value) });
    }
    Phone.ask('settings.get').then(fill);
    return panel('Phone assistant',
      field('Voice (try them to find a deep male one)', voice), field('Speaking speed', rate),
      h('div', { class: 'row', style: 'margin:10px 0' },
        btn('Test voice', function () { store().then(function () { Phone.ask('speak', { text: 'Good day. Glimpse at your service.' }); }); }),
        btn('Stop audio', function () { Phone.ask('silence'); })),
      field('Core address', url), field('Core token', token),
      btn('Save and test Core', function () {
        store().then(function (s) {
          if (!s.ok) { status.textContent = 'Use an https:// address, or http://127.0.0.1 for a Core on this phone.'; return; }
          token.value = ''; fill(s); status.textContent = 'Connecting…';
          checkCore().then(function (res) { status.textContent = res.ok ? (coreModel ? 'Connected. Model: ' + coreModel : 'Connected. The Core has no model yet.') : res.text; });
        });
      }, 'btn primary'),
      status,
      note('With a model connected, your questions, recent messages and matching approved memories go to the Core and its model provider. Screenshots are sent only after you tap Allow.'),
      note('Saying "Glimpse" to wake the app is not available yet. Tap the mic.'));
  }

  /* ---------- navigation & startup ---------- */
  function calm() { return !S().settings.motion || matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function look() {
    document.documentElement.classList.toggle('calm', !S().settings.motion);
    document.documentElement.classList.toggle('big', S().settings.bigText);
  }
  function route() { var r = location.hash.slice(1); return screens[r] ? r : 'home'; }
  function render() {
    var name = route(), top = main.scrollTop, same = main.dataset.screen === name;
    Iris.stop();
    main.replaceChildren(); main.dataset.screen = name;
    screens[name]();
    main.scrollTop = same ? top : 0;
    document.querySelectorAll('[data-tab]').forEach(function (a) {
      if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    app.classList.remove('typing-mode');
    badges();
  }
  function go(name) { if (route() !== name) history.pushState(null, '', '#' + name); render(); }

  window.addEventListener('popstate', function () { if (sheet.open) sheet.close(); render(); });
  window.addEventListener('hashchange', function () { if (main.dataset.screen !== route()) render(); });

  // Keeps the message box above the on-screen keyboard.
  function fit() { if (window.visualViewport && visualViewport.scale === 1) document.documentElement.style.setProperty('--app-h', visualViewport.height + 'px'); }
  if (window.visualViewport) { visualViewport.addEventListener('resize', fit); }
  var touch = matchMedia('(pointer: coarse)').matches;
  main.addEventListener('focusin', function (e) { if (touch && e.target.id === 'composer-input') app.classList.add('typing-mode'); });
  main.addEventListener('focusout', function (e) { if (e.target.id === 'composer-input') setTimeout(function () { if (document.activeElement.id !== 'composer-input') app.classList.remove('typing-mode'); }, 150); });

  function net() { document.getElementById('offline').hidden = navigator.onLine; }
  window.addEventListener('online', net); window.addEventListener('offline', net);

  look(); fit(); net(); render(); checkReminders();
  setInterval(checkReminders, 5000);
  if (Phone.available) Phone.ask('hello').then(checkCore).then(function () { if (route() === 'home') render(); });
  document.getElementById('splash').hidden = true;
  if (!Store.working()) toast('This browser is blocking storage, so nothing will be saved.');

  // Installable app + offline use (only on a real website, not in a preview).
  if (!Phone.available && 'serviceWorker' in navigator && document.querySelector('link[rel=manifest]') && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js').catch(function () { /* the app still works online */ });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  }
})();
