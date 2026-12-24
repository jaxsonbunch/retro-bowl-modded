/*
 * RBC27 career: the DEPTH CHART tab. Your position group, the starter battle,
 * coach trust and one extra piece of work each week. career-battle.js grades
 * drills and owns the score. RBC27CareerWeek.qbRoom supplies the roster.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27Career || !root.RBC27CareerScreen || !root.RBC27CareerBattle || !root.RBC27CareerWeek) return;
  var C = root.RBC27Career, B = root.RBC27CareerBattle, W = root.RBC27CareerWeek, E = root.RBC27CareerEvents;
  var practice = null;

  function coachLine(m, s, r) {
    var trust = Number(m.gmlrelationship_boss) || 0;
    var key = r.benched ? 'coachBenched' : r.warning ? 'coachWarn' : trust >= 60 ? 'coachHappy' : 'coachOk';
    var list = (E && E.LINES[key]) || [''];
    return list[(Number(m.gmlweek) + Number(m.gmlyear)) % list.length];
  }

  function draw(m, ui) {
    var s = C.state(m), r = W.qbRoom(m), k = C.knobs(), p = C.qb(m), rotation = W.rotation(m);
    var plan = rotation?.plan;
    if (rotation) r = Object.assign({myBars:C.bars(p)}, rotation.depth, {benched: !plan.starter});
    if (!s || !r || !p) return ui.text(24, 80, 'NO QB ROOM YET.');
    var h = '', esc = ui.esc;
    var key = W.weekKey(m), used = B.actionUsed(s, key), pos = s.position || 'QB';
    var canPractice = !plan || (plan.available && Number(C.get(p, 'condition')) > k.crPracticeEnergy);
    if (canPractice && practice?.player === p && practice.key === key && !used && C.fullAllowed()) {
      if (plan) {
        var goal = B.practiceGoal(pos,key);
        h += ui.frame(14,64,452,160,'TEAM SCRIMMAGE · ' + esc(pos));
        h += ui.text(27,84,esc(goal.label),426);
        h += ui.text(27,110,'UP TO ' + k.crPracticeSnaps + ' SNAPS AGAINST YOUR TEAM',426,'cr-s');
        h += ui.text(27,130,'COST ' + k.crPracticeEnergy + ' CONDITION · FORM AND TRUST ON SUCCESS',426,'cr-s');
        h += ui.button(160,167,160,30,'TAKE THE FIELD','scrimmage');
        return h + ui.button(160,232,160,30,'RETURN TO DEPTH','cancel-practice');
      }
      var card = B.drill(pos, key);
      h += ui.frame(14, 64, 452, 160, 'PRACTICE · ' + esc(pos));
      h += ui.text(27, 82, esc(card.prompt.toUpperCase()), 426, 'cr-wrap');
      h += ui.text(27, 107, 'GOOD READ: +' + 2 * k.crPracticeForm + ' FORM  ·  COST: ' + k.crPracticeEnergy + ' CONDITION', 426, 'cr-s');
      card.options.forEach(function (label, i) { h += ui.button(48, 124 + i * 32, 384, 26, esc(label.toUpperCase()), 'drill-' + i); });
      return h + ui.button(160, 232, 160, 30, 'RETURN TO DEPTH', 'cancel-practice');
    }
    // Cards: you, then the rivals, best first (the starter is QB1).
    var people = [{me: true, name: String(C.get(p, 'lname')), bars: r.myBars, score: r.me}].concat(r.rivals.slice(0, 2));
    // Depth order: you are QB1 unless you lost the battle, then the best rival is.
    var order = r.benched && people.length > 1 ? [people[1], people[0]].concat(people.slice(2)) : people;
    people.forEach(function (q, i) {
      var slot = plan && q.me ? plan.rank : order.indexOf(q) + 1;
      if (plan && !q.me) {
        slot = people.indexOf(q);
        if (slot >= plan.rank) slot++;
      }
      h += ui.card(14 + i * 72, 64, pos, q.name, Math.round(q.bars) / 2, (slot === 1 ? '<span class="rbc-ui-gold">' + pos + '1</span>' : pos + slot), q.me ? 'me' : '');
    });
    if (!r.rivals.length) h += ui.text(90, 96, '<span class="rbc-ui-dim">NO OTHER ' + pos + '<br>ON THE ROSTER</span>', 120, 'cr-wrap');
    // Starter battle.
    h += ui.frame(236, 62, 230, 86, 'STARTER BATTLE');
    if (plan) {
      var role = !plan.available ? 'UNAVAILABLE' : plan.starter ? 'STARTER' : 'RESERVE';
      h += ui.text(246, 73, esc(pos + plan.rank + ' · ' + role), 210);
      var snaps = !plan.available ? 'NO GAME REPS' : plan.starter ? 'STARTS THIS WEEK' :
        plan.reps ? plan.reps + ' EARLY SNAPS · LATE REPS POSSIBLE' : 'LATE REPS IN A LOPSIDED GAME';
      h += ui.text(246, 91, esc(snaps), 210, 'cr-s');
      h += ui.text(246, 106, 'FORM ' + (s.form >= 0 ? '+' : '') + Math.round(s.form) + ' · TRUST ' +
        Math.round(Number(m.gmlrelationship_boss) || 0), 210);
      if (plan.fatigue) h += ui.text(246, 125, 'FATIGUE −' + plan.fatigue + ' DEPTH POINTS', 210, 'cr-s');
      else if (!plan.starter && plan.available) h += ui.text(246, 125, 'PRACTICE CAN EARN MORE SNAPS', 210, 'cr-s');
    } else if (r.best) {
      var pct = Math.max(0, Math.min(100, 50 + (r.me - r.best.score) * 2.5));
      h += ui.text(246, 73, 'YOU <span class="rbc-ui-gold">' + Math.round(r.me) + '</span>', 100);
      h += ui.right(346, 73, 110, esc(r.best.name.toUpperCase()) + ' <span class="' + (r.gap > 0 ? 'rbc-ui-bad' : '') + '">' + Math.round(r.best.score) + '</span>');
      h += ui.bar(246, 85, 210, 12, pct, r.benched ? ui.BAD : r.warning ? ui.GOLD : ui.GOOD);
      h += ui.mark(246 + 210 * Math.max(0, 50 - k.crBattleMargin * 2.5) / 100, 83, 16, '#fff');
      var status = r.benched ? '<span class="rbc-ui-bad">' + esc(r.best.name.toUpperCase()) + ' STARTS</span>'
        : r.warning ? '<span class="rbc-ui-gold">HE IS CLOSING IN</span>' : '<span class="rbc-ui-good">YOU START</span>';
      h += ui.text(246, 104, status, 210);
      h += ui.text(246, 118, '<span class="rbc-ui-dim">FORM ' + (s.form >= 0 ? '+' : '') + Math.round(s.form) + ' &middot; BARS ' + r.myBars.toFixed(1) + ' VS ' + r.best.bars.toFixed(1) + '</span>', 210);
      h += ui.text(246, 132, '<span class="rbc-ui-dim cr-s">BEHIND THE WHITE LINE AT KICKOFF = BENCHED</span>', 210);
    } else {
      h += ui.text(246, 76, '<span class="rbc-ui-good">THE JOB IS YOURS</span>', 210);
      h += ui.text(246, 92, '<span class="rbc-ui-dim">UNTIL THE COACH SIGNS ANOTHER ' + pos + '.</span>', 210);
    }
    // Coach trust and playbook.
    var trust = Number(m.gmlrelationship_boss) || 0;
    var nc = s.coach && s.coach.since === Number(m.gmlyear) ? ' \u2014 NEW \u2014 ' + s.coach.scheme + ' (FIT ' + s.coach.fit + ')' : '';
    h += ui.frame(14, 156, 452, 68, 'COACH ' + esc(String(m.gmllname_coach || '').toUpperCase() + nc));
    h += ui.text(24, 167, 'TRUST <span class="rbc-ui-gold">' + Math.round(trust) + '</span>', 80);
    h += ui.bar(96, 166, 120, 11, trust, ui.GOLD);
    h += ui.text(236, 167, 'PLAYBOOK', 80);
    h += ui.bar(320, 166, 136, 11, s.playbook);
    h += ui.text(24, 184, esc(coachLine(m, s, r)), 432);
    var result = used && s.action.grade ? 'PRACTICE  ' + esc(s.action.grade) : used && s.action.id === 'scrimmage' ?
      (s.action.correct ? 'GOAL MET' : 'GOAL MISSED') + ' · ' + s.action.progress + '/' + s.action.target +
      ' · +' + s.action.gain + ' FORM' : used && s.action.id === 'drill' ? (s.action.correct ? 'GOOD READ' : 'READ: ' + esc(s.action.answer.toUpperCase())) +
      '  ·  +' + s.action.gain + ' FORM' : '';
    h += ui.text(24, 200, '<span class="rbc-ui-dim">' + (result || (used ? 'THIS WEEK: DONE (' + esc(B.ACTIONS[s.action.id]?.label || 'WEEKLY WORK') + ')' :
      plan && root.RBC27Journey ? 'FILM AND PRACTICE USE NO BLOCKS' : 'ONE A WEEK: FILM OR PRACTICE')) + '</span>', 432, 'cr-s');
    var filmUsed = plan && root.RBC27Journey ? s.journey?.practice?.film === s.journey?.key && !!s.journey?.key : used;
    h += ui.button(110, 232, 110, 30, 'EXTRA FILM', 'film', filmUsed ? 'rbc-ui-off' : '');
    h += ui.button(228, 232, 110, 30, 'PRACTICE', 'practice', used || !canPractice ? 'rbc-ui-off' : '');
    return h;
  }

  function act(name, el, m) {
    var s = C.state(m);
    if (!s) return;
    var key = W.weekKey(m), player = C.qb(m), out;
    if (C.fullAllowed() && root.RBC27Journey && C.signedPlayer(m) && (name === 'film' || name === 'practice')) {
      root.RBC27CareerScreen.close();
      root.RBC27Journey.open(name);
      return;
    }
    if (name === 'cancel-practice') { practice = null; return; }
    var plan = W.rotation(m)?.plan;
    var canPractice = !plan || (plan.available && Number(C.get(player, 'condition')) > C.knob('crPracticeEnergy'));
    if (name === 'scrimmage') {
      if (canPractice && plan && practice?.player === player && practice.key === key &&
          root.RBC27CareerStart?.startPractice(m)) practice = null;
      return;
    }
    if (name === 'practice' && C.fullAllowed()) {
      if (canPractice && !B.actionUsed(s, key)) practice = {player: player, key: key};
      return;
    }
    if (/^drill-[0-2]$/.test(name)) {
      if (!C.fullAllowed() || !canPractice || !practice || practice.player !== player || practice.key !== key) return;
      practice = null;
      out = B.gradeDrill(s, C.knobs(), key, Number(name.slice(-1)));
    } else {
      out = B.act(s, C.knobs(), name, key);
    }
    if (!out) return;
    C.save(s, m);
    W.applyNative(m, out);
    if (s.action.id === 'drill') root.gml_Script_s_savegame?.(m, m);
  }

  root.RBC27CareerScreen.tab('qbroom', {label: 'DEPTH', title: 'DEPTH CHART', order: 1, draw: draw, act: act});
})(typeof window !== 'undefined' ? window : null);
