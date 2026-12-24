/*
 * RBC27 career: the LIFE tab of the CAREER page. Everything off the field in
 * one place: NIL deals, classes, relationship, body. Actions: browse an NIL
 * offer (once a week), and one life action a week (DATE NIGHT / ASK OUT, or
 * STUDY). The rules live in career-life.js (lifeAct, nilOffer); this file
 * only draws and forwards taps.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27Career || !root.RBC27CareerScreen || !root.RBC27CareerLife || !root.RBC27CareerWeek) return;
  var C = root.RBC27Career, L = root.RBC27CareerLife, W = root.RBC27CareerWeek, S = root.RBC27CareerScreen;
  var note = ''; // the last action's result, shown once

  function nextGradeCheck(week) {
    var weeks = L.GRADE_WEEKS || [6, 12];
    for (var i = 0; i < weeks.length; i++) if (Number(week) <= weeks[i]) return weeks[i];
    return 0;
  }
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

  function draw(m, ui) {
    var s = C.state(m), p = C.qb(m), k = C.knobs(), key = W.weekKey(m), esc = ui.esc;
    if (!s || !p) return ui.text(24, 80, 'NOTHING HERE YET.');
    // Top line: the last action's result once, else clout and NIL money.
    var h = note ? '<div class="cr-t rbc-ui-gold" style="' + ui.at(14, 62, 452) + ';text-align:center">' + esc(note) + '</div>'
      : '<div class="cr-t rbc-ui-dim" style="' + ui.at(14, 62, 452) + ';text-align:center">CLOUT ' + Math.round(s.clout) + ' &middot; NIL BALANCE ' + money(s.money) + '</div>';
    note = '';
    // NIL deals.
    h += ui.frame(14, 80, 260, 72, 'NIL DEALS ' + s.deals.length + ' / 3');
    for (var i = 0; i < 3; i++) {
      var d = s.deals[i], y = 91 + i * 15.5;
      if (d) { h += ui.text(24, y, esc(String(d.brand).toUpperCase()), 130); h += ui.right(150, y, 60, money(d.pay)); h += ui.right(214, y, 50, d.weeks + ' WK'); }
      else h += ui.text(24, y, '<span class="rbc-ui-dim">OPEN SLOT</span>', 200);
    }
    // Classes.
    var check = nextGradeCheck(m.gmlweek);
    var gcls = s.gpa < k.crGradeSuspend + 0.3 ? 'rbc-ui-bad' : s.gpa >= 3.3 ? 'rbc-ui-good' : 'rbc-ui-gold';
    h += ui.frame(286, 80, 180, 72, 'CLASSES');
    h += ui.text(296, 91, 'GPA <span class="' + gcls + '">' + s.gpa.toFixed(1) + '</span>', 60);
    h += ui.bar(350, 90, 106, 11, s.gpa / 4 * 100, ui.GOLD);
    h += ui.text(296, 108, check ? (check === 6 ? 'MIDTERMS' : 'FINALS') + ' WK ' + check : 'NO EXAMS LEFT', 164);
    if (s.gpa < k.crGradeSuspend + 0.3) h += ui.text(296, 123, '<span class="rbc-ui-bad">ACADEMIC PROBATION</span>', 164);
    if (s.suspended > 0) h += ui.text(296, 138, '<span class="rbc-ui-bad">SUSPENDED: ' + s.suspended + ' GAME</span>', 164);
    // Relationship.
    var r = s.romance || {};
    h += ui.frame(14, 160, 260, 62, 'RELATIONSHIP');
    if (r.status === 'dating') {
      h += ui.text(24, 171, 'DATING <span class="rbc-ui-gold">' + esc(String(r.name).toUpperCase()) + '</span>', 240);
      h += ui.bar(24, 185, 240, 11, r.harmony, '#ff8fb0');
      h += ui.text(24, 203, '<span class="rbc-ui-dim">' + (r.harmony >= 50 ? 'HAPPY' : 'FEELING NEGLECTED') + '</span>', 240);
    } else {
      h += ui.text(24, 171, 'SINGLE' + (r.ex ? ' <span class="rbc-ui-dim">&middot; EX: ' + esc(String(r.ex).toUpperCase()) + '</span>' : ''), 240);
    }
    // Body.
    var cond = Number(C.get(p, 'condition'));
    h += ui.frame(286, 160, 180, 62, 'BODY');
    h += ui.text(296, 171, cond < 0 ? '<span class="rbc-ui-bad">INJURED</span>' : 'CONDITION ' + Math.round(cond), 164);
    h += ui.bar(296, 185, 160, 11, Math.max(0, cond), cond >= 60 ? ui.GOOD : cond >= 40 ? ui.GOLD : ui.BAD);
    h += ui.text(296, 203, '<span class="rbc-ui-dim">' + (cond < 0 ? 'OUT ' + (-cond) + ' WK' : s.hurt > 0 ? 'PLAYING HURT &middot; ' + s.hurt + ' WK' : cond < 40 ? 'TOO TIRED TO START' : 'GOOD TO GO') + '</span>', 164);
    // Actions.
    var used = L.lifeActUsed(s, key), browsed = s.nilBrowse === key;
    h += ui.button(46, 232, 104, 30, 'NIL OFFERS', 'nil', browsed || s.deals.length >= 3 ? 'rbc-ui-off' : '');
    h += ui.button(156, 232, 116, 30, r.status === 'dating' ? 'DATE NIGHT' : 'ASK OUT', 'date', used ? 'rbc-ui-off' : '');
    h += ui.button(278, 232, 80, 30, 'STUDY', 'study', used ? 'rbc-ui-off' : '');
    return h;
  }

  function act(name, el, m) {
    var s = C.state(m), key = W.weekKey(m);
    if (!s) return;
    if (name === 'nil') {
      if (s.nilBrowse === key || s.deals.length >= 3) return;
      s.nilBrowse = key;
      C.save(s, m);
      if (s.clout < C.knob('crNilOfferClout') * 0.6) { note = 'NO BRAND KNOWS YOUR NAME YET. WIN SOME GAMES.'; return; }
      S.close();
      if (!W.nilCard(m, true)) { note = 'NO NEW OFFERS THIS WEEK.'; S.open('life'); }
      return;
    }
    if (name === 'date' || name === 'study') {
      var ctx = W.context(m);
      var out = L.lifeAct(s, C.knobs(), name, key, {year: ctx.year, week: ctx.week, name: s.nextName || 'Jordan'});
      if (!out) return;
      if (s.romance.status === 'dating' && s.nextName === s.romance.name) s.nextName = null;
      C.save(s, m);
      W.applyNative(m, out.native);
      note = out.text.toUpperCase();
    }
  }

  S.tab('life', {label: 'LIFE', title: 'LIFE', order: 2, draw: draw, act: act});
})(typeof window !== 'undefined' ? window : null);
