/* brain.js — the model interface.
   Every "brain" has the same shape: { id, label, generate(input) -> Promise<{text, action}> }.
   Right now the only brain is TEST MODE: fixed rules, no AI, no learning.
   In Stage 8 your trained model plugs in here and the screens don't change. */
(function () {
  'use strict';

  function pick(list, n) { return list[n % list.length]; }

  // Understands: "in 10 minutes", "in 2 hours", "tomorrow", "today", "tonight", "at 5pm", "at 17:30".
  function parseWhen(text, now) {
    var due = null, rest = text, m;
    var rel = /\bin (\d{1,3}) ?(minutes?|mins?|hours?|hrs?|days?)\b/i;
    if ((m = rest.match(rel))) {
      var unit = m[2][0].toLowerCase() === 'm' ? 60000 : m[2][0].toLowerCase() === 'h' ? 3600000 : 86400000;
      due = new Date(now.getTime() + Number(m[1]) * unit);
      rest = rest.replace(rel, '');
    } else {
      var day = null, hour = null, min = 0;
      var at = /\bat (\d{1,2})(?::(\d{2}))? ?(am|pm)?(?![a-z0-9])/i;
      if ((m = rest.match(at))) {
        var h = Number(m[1]), mm = Number(m[2] || 0), ap = (m[3] || '').toLowerCase();
        if (h < 24 && mm < 60 && (!ap || (h >= 1 && h <= 12))) {
          if (ap) h = (h % 12) + (ap === 'pm' ? 12 : 0);
          hour = h; min = mm; rest = rest.replace(at, '');
        }
      }
      if (/\btomorrow\b/i.test(rest)) { day = 1; if (hour === null) hour = 9; rest = rest.replace(/\btomorrow\b/i, ''); }
      else if (/\btonight\b/i.test(rest)) { day = 0; if (hour === null) hour = 20; rest = rest.replace(/\btonight\b/i, ''); }
      else if (/\btoday\b/i.test(rest)) { day = 0; rest = rest.replace(/\btoday\b/i, ''); }
      if (hour !== null) {
        due = new Date(now); due.setDate(due.getDate() + (day || 0)); due.setHours(hour, min, 0, 0);
        if (due <= now) due.setDate(due.getDate() + 1);
      }
    }
    var title = rest.replace(/\s+/g, ' ').trim().replace(/^(to|that|about)\s+/i, '').replace(/[.!,]+$/, '').trim();
    return { due: due ? due.getTime() : null, title: title };
  }

  var STOP = /^(what|whats|when|where|which|who|how|why|is|are|am|was|do|does|did|can|could|the|my|me|i|a|an|of|to|for|and|or|about|you|your|tell|know|please|it|in|on)$/;
  function words(t) { return (t.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(function (w) { return w.length > 1 && !STOP.test(w); }); }

  function findMemories(question, memories) {
    var q = words(question);
    return memories.filter(function (m) {
      var w = words(m.text);
      return m.status === 'approved' && q.some(function (x) { return w.indexOf(x) !== -1; });
    }).slice(0, 4);
  }

  // Commands the Android app can carry out. The app re-checks every one before running it.
  function phoneCommand(text) {
    var t = text.trim().replace(/[.!?]+$/, ''), m;
    var act = function (type, argument, note) { return { text: note, action: { type: type, argument: argument || '' } }; };
    if (/^(can you |please )?(see this|look at (this|my screen)|what(?:'s| is) on my screen|capture (my |the )?screen)$/i.test(t)) return act('CAPTURE_SCREEN', '', 'Asking for permission to see your screen.');
    if (/^stop (screen )?sharing$|^stop looking$/i.test(t)) return act('STOP_SCREEN', '', 'Stopping screen sharing.');
    if (/^forget (the |that )?(screen|screenshot)$/i.test(t)) return act('FORGET_SCREEN', '', 'Forgetting it.');
    if ((m = t.match(/^(?:can you |please )?(?:open|launch) (.+)$/i))) {
      var target = m[1].replace(/^(my|the) /i, '').replace(/ (app|please)$/i, '');
      if (/^(https?:\/\/\S+|[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?)$/i.test(target)) return act('OPEN_URL', target, 'Opening ' + target);
      return act('OPEN_APP', target, 'Opening ' + target + '.');
    }
    if ((m = t.match(/^(?:can you |please )?(?:search(?: the web)?(?: for)?|google|look up) (.+)$/i))) return act('SEARCH_WEB', m[1], 'Searching for ' + m[1] + '.');
    if ((m = t.match(/^(?:can you |please )?research (.+)$/i))) return act('START_RESEARCH', m[1], 'Research isn\'t available yet.');
    return null;
  }

  function reply(input) {
    var text = input.text.trim(), s = input.settings, n = input.variant || 0;
    var name = s.name ? ', ' + s.name : '';
    var wit = function (line) { return s.wit ? ' ' + line : ''; };
    var m;

    var command = phoneCommand(text.replace(/^(hey |ok )?glimpse\b[,.!:]?\s*(?=\S)/i, ''));
    if (command) return command;
    text = text.replace(/^(hey |ok )?glimpse\b[,.!:]?\s*(?=\S)/i, '');

    if ((m = text.match(/^(?:please |can you |could you )?remind me\b\s*([\s\S]*)$/i))) {
      if (!s.reminders) return { text: 'Reminders are switched off in Settings, so I haven\'t created one.' };
      var w = parseWhen(m[1], input.now);
      if (!w.title) return { text: 'What should I remind you about? Try "remind me in 10 minutes to stretch".' };
      return {
        action: { type: 'task', title: w.title, due: w.due },
        text: w.due
          ? 'Done' + name + '. "' + w.title + '" is set for ' + new Date(w.due).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) + '. In this version I can only alert you while the app is open.'
          : 'I added "' + w.title + '" to your tasks without a time. You can set one on the Tasks screen.'
      };
    }
    if ((m = text.match(/^(?:please )?remember\b(?: that)?\s*([\s\S]*)$/i)) && !/^\s*\?/.test(m[1])) {
      if (!m[1].trim()) return { text: 'Tell me what to remember, for example "remember that my project is called Glimpse".' };
      if (!s.suggestMemories) return { text: 'Memory suggestions from chat are switched off in Settings. You can still add it yourself on the Memory screen.' };
      return { action: { type: 'memory', text: m[1].trim() }, text: 'It\'s waiting on the Memory screen for your approval. I won\'t use it until you say so.' };
    }
    if (/what do you (remember|know about me)|show (me )?my memor|my memories/i.test(text)) {
      var all = input.memories.filter(function (x) { return x.status === 'approved'; });
      if (!all.length) return { chat: true, text: 'Nothing yet' + name + '. I only keep what you approve.' };
      return { chat: true, text: 'Here is what you have approved:\n' + all.slice(0, 8).map(function (x) { return '• ' + x.text; }).join('\n') + (all.length > 8 ? '\n…and ' + (all.length - 8) + ' more on the Memory screen.' : '') };
    }
    if (/^(hi|hello|hey|good (morning|afternoon|evening))\b[^?]{0,20}$/i.test(text))
      return { chat: true, text: pick(['Hello' + name + '. Glimpse is ready, in test mode.', 'Good to see you' + name + '. What shall we do?'], n) };
    if (/who are you|about yourself|your name|what are you/i.test(text))
      return { chat: true, text: 'I\'m Glimpse, your personal assistant in the making. Today I run on fixed rules, with no AI model behind me yet.' + wit('Think of this as the suit before the arc reactor.') };
    if (/what can you do|^help\b/i.test(text))
      return { chat: true, text: 'In test mode I understand:\n• "remember that …"\n• "remind me tomorrow to …"\n• "what do you remember?"\n• "what time is it?"\nI can also search your approved memories when you ask a question.' };
    if (/\bwhat(?:'s| is)? (the )?time\b|what time is it/i.test(text))
      return { text: 'It\'s ' + input.now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) + name + '.' };
    if (/\bwhat(?:'s| is)? (the |today'?s )?date\b|what day is it/i.test(text))
      return { text: 'Today is ' + input.now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) + '.' };

    var found = findMemories(text, input.memories);
    if (found.length) return { chat: true, text: 'From your approved memory:\n' + found.map(function (x) { return '• ' + x.text; }).join('\n') };

    return { chat: true, text: pick([
      'I can\'t answer that yet' + name + '. I\'m in test mode with no language model connected. Say "help" to see what works now.',
      'That one is beyond my current rules, and I\'d rather not invent an answer. "help" lists what I can do today.',
      'I don\'t know. A real model arrives in later stages.' + wit('Until then I\'m long on manners and short on brains.')
    ], n) };
  }

  window.Brain = {
    id: 'test-rules',
    label: 'Test mode (fixed rules, not AI)',
    parseWhen: parseWhen,
    findMemories: findMemories,
    generate: function (input) {
      return new Promise(function (resolve) { setTimeout(function () { resolve(reply(input)); }, 450); });
    }
  };
})();
