/*
 * RBC27 college draft / departing players screen: ten native cards per page.
 * Owns: s_display_college_draft_roster (display only).
 * Uses: native cards, labels and buttons; does not change the draft list,
 * draft stage, rewards, or season rollover. Offline dynasty only.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27DraftPagination) return;
  var RBC27 = root.RBC27, OWNER = 'dynasty/draft-pagination', PAGE = 10;
  var state = null;

  function instances(asset) {
    var a = root.GetWithArray(root.YYASSET_REF(asset)) || {};
    return Object.keys(a).map(function (k) { return a[k]; }).filter(Boolean);
  }
  function slots(count, index) {
    var top = count <= 3 ? count : Math.ceil(count / 2);
    var row = index < top ? 0 : 1;
    var cols = row ? count - top : top;
    var col = row ? index - top : index;
    return {x: (480 - (cols * 64 + (cols - 1) * 12)) / 2 + col * 76,
      y: count <= 3 ? 64 : 24 + row * 100};
  }
  function display(s) {
    var pages = Math.max(1, Math.ceil(s.cards.length / PAGE));
    s.page = Math.max(0, Math.min(pages - 1, s.page));
    var first = s.page * PAGE, count = Math.min(PAGE, s.cards.length - first);
    s.cards.forEach(function (entry, i) {
      var show = i >= first && i < first + count;
      var p = show ? slots(count, i - first) : {x: -2000, y: -2000};
      entry.card.x = p.x; entry.card.y = p.y;
      entry.card.visible = show && entry.visible;
      entry.card.gmlactive = show ? entry.active : false;
      entry.card.gmlhover = false; entry.card.gmlclicked = false;
      if (entry.label) {
        entry.label.x = p.x + 35; entry.label.y = p.y + 85;
        entry.label.visible = show && entry.labelVisible;
      }
    });
    if (s.title) s.title.gmltext = s.titleText + (pages > 1 ? '  ' + (s.page + 1) + '/' + pages : '');
    function arrow(b, enabled) {
      if (!b) return;
      b.visible = enabled; b.gmlactive = enabled;
      b.gmlhover = false; b.gmlclicked = false;
    }
    arrow(s.prev, s.page > 0);
    arrow(s.next, s.page + 1 < pages);
    // A hidden card or arrow must not retain controller focus.
    try {
      if (root.global && root.global.gmlgamepad && root.global.gmlgp) {
        var gp = root.yyInst(s.inst, s.other, root.global.gmlgp);
        var hidden = s.cards.some(function (e) {
          return !e.card.visible && Number(e.card.id) === Number(gp.gmlui_selected);
        }) || [s.prev, s.next].some(function (b) {
          return b && !b.visible && Number(b.id) === Number(gp.gmlui_selected);
        });
        if (hidden) {
          var target = [s.next, s.prev].filter(function (b) { return b && b.visible; })[0];
          if (target) gp.gmlui_selected = target.id;
        }
      }
    } catch (_) {}
  }
  function button(s, x, text, delta) {
    // obj_button_sqr: the game's own 32-pixel square button.
    var id = root.instance_create_layer(x, 4, 'Instances', root.YYASSET_REF(0x00000025));
    var b = root.yyInst(s.inst, s.other, id);
    b.gmltext = text;
    b.gmlonClickAction = function () {
      if (state !== s) return;
      s.page += delta;
      display(s);
    };
    return b;
  }
  function collect(inst, other, m, old) {
    var list = m.gmlcollege_draft, stage = Number(m.gmlcollege_draft_stage);
    var total = Number(root.ds_list_size(list)), count = 0;
    for (var j = 0; j < total; j++) {
      if (Number(root.ds_map_find_value(root.ds_list_find_value(list, j), 'year')) >= 3) count++;
    }
    var labels = instances(0x0000004b), cards = [];
    var title = labels.filter(function (l) { return Number(l.x) === 240 && Number(l.y) === 10; })[0];
    for (var i = 0; i < count; i++) {
      var card = root.yyInst(inst, other, inst.gmlprofile[i]);
      if (!card) return;
      var label = labels.filter(function (l) {
        return l !== title && Math.abs(Number(l.x) - Number(card.x) - 35) < 0.01 &&
          Math.abs(Number(l.y) - Number(card.y) - 85) < 0.01;
      })[0];
      // Do not partially paginate if the native layout ever changes.
      if (!label) return;
      cards.push({card: card, label: label, visible: card.visible, active: card.gmlactive, labelVisible: label.visible});
    }
    var year = Number(m.gmlyear);
    var same = old && old.master === m && old.list === list && old.year === year && stage >= old.stage;
    var page = same ? old.page : 0;
    // Reveal the page containing the player whose draft result just appeared.
    // A bulk SKIP leaves the current page in place for review.
    if (same && stage === old.stage + 1 && stage > 0) page = Math.floor((stage - 1) / PAGE);
    var s = {inst: inst, other: other, master: m, list: list, year: year, stage: stage,
      cards: cards, title: title, titleText: title ? String(title.gmltext) : '', page: page};
    state = s;
    if (count > PAGE) {
      s.prev = button(s, 8, '<', -1);
      s.next = button(s, 440, '>', 1);
    }
    display(s);
  }

  RBC27.hook('s_display_college_draft_roster', OWNER, function (native) {
    return function (inst, other) {
      var old = state;
      state = null;
      var result = native.apply(this, arguments);
      try {
        var m = RBC27.master();
        if (m && !RBC27.online()) collect(inst, other, m, old);
      } catch (e) { console.warn('[RBC27 draft pagination] skipped', e); }
      return result;
    };
  });
  root.RBC27DraftPagination = {pageSize: PAGE};
})(typeof window !== 'undefined' ? window : null);
