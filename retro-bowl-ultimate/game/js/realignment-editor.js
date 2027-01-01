/*
 * Conference Realignment: move any college team to any conference, across
 * FBS, FCS and Division II, rename conferences, and share the result as a
 * file. It changes the team list a NEW college save is built from, by editing
 * the game's own Teams_CO / Conferences_CO text as the engine reads it, so
 * rosters, uniforms and everything else about a school go with it.
 */
(function (root) {
  'use strict';
  const KEY = 'rbu.realignment.v1';
  const MIN = 4, MAX = 32;
  const INDEPENDENT = [7, 38, 56];
  const LEVELS = {1: 'FBS', 2: 'FCS', 3: 'D2'};

  /* ---------- the data ---------- */
  function table(text) {
    const lines = String(text).replace(/^\uFEFF/, '').split('\n');
    const head = lines[0].replace(/\r$/, '').split('\t');
    return {lines, head, col: name => head.indexOf(name)};
  }
  // Only real rows: "//18 ..." is a commented-out conference.
  function records(text) {
    const t = table(text);
    return t.lines.slice(1).map(line => line.replace(/\r$/, '').split('\t'))
      .filter(row => /^\d+$/.test(row[0]))
      .map(row => Object.fromEntries(t.head.map((name, i) => [name, row[i]])));
  }
  function parse(teamsText, conferencesText) {
    const conferences = records(conferencesText).filter(c => c.active === '1' && LEVELS[c.tier])
      .map(c => ({id: Number(c.uid), name: c.name, tla: c.tla, tier: Number(c.tier), divisions: Number(c.divisions)}));
    const teams = records(teamsText).map(t => ({id: Number(t.uid), name: t.name, home: Number(t.conference),
      division: Number(t.division), state: t.state || '', active: t.active !== '0'}));
    return {teams, conferences};
  }
  // Whatever a file or an old save of the editor says, only known ids and plain short names survive.
  function clean(state, data) {
    const out = {teams: {}, names: {}};
    const confs = new Map(data.conferences.map(c => [c.id, c])), teams = new Map(data.teams.map(t => [t.id, t]));
    const word = (v, n) => String(v ?? '').replace(/[^A-Za-z0-9 &.'-]/g, '').trim().slice(0, n);
    for (const [id, to] of Object.entries(state?.teams || {})) {
      const team = teams.get(Number(id));
      if (team && confs.has(Number(to)) && Number(to) !== team.home) out.teams[team.id] = Number(to);
    }
    for (const [id, given] of Object.entries(state?.names || {})) {
      const conf = confs.get(Number(id)), name = word(given?.name, 44), tla = word(given?.tla, 5).toUpperCase();
      if (conf && name && tla && (name !== conf.name || tla !== conf.tla)) out.names[conf.id] = {name, tla};
    }
    return out;
  }
  const empty = state => !Object.keys(state.teams).length && !Object.keys(state.names).length;
  const placed = (team, state) => state.teams[team.id] ?? team.home;

  // Divisions for every conference whose membership changed: newcomers fill the short side.
  function divisions(data, state) {
    const out = {};
    for (const conf of data.conferences) {
      const members = data.teams.filter(t => placed(t, state) === conf.id);
      if (conf.divisions < 2) { members.forEach(t => { if (state.teams[t.id] !== undefined) out[t.id] = 0; }); continue; }
      const count = [0, 0], moved = [];
      members.forEach(t => (state.teams[t.id] === undefined ? count[t.division ? 1 : 0]++ : moved.push(t)));
      moved.forEach(t => { const side = count[1] < count[0] ? 1 : 0; out[t.id] = side; count[side]++; });
    }
    return out;
  }
  function problems(data, state) {
    // Only conferences you changed are held to the limits: the real map has
    // a league with three schools, and that is not yours to fix.
    const list = [], touched = new Set();
    data.teams.forEach(t => { if (state.teams[t.id] !== undefined) { touched.add(t.home); touched.add(state.teams[t.id]); } });
    for (const conf of data.conferences) {
      if (INDEPENDENT.includes(conf.id) || !touched.has(conf.id)) continue;
      const size = data.teams.filter(t => t.active && placed(t, state) === conf.id).length;
      const name = state.names[conf.id]?.name || conf.name;
      if (size < MIN) list.push(`${name} needs at least ${MIN} teams (it has ${size}).`);
      if (size > MAX) list.push(`${name} can hold ${MAX} teams (it has ${size}).`);
    }
    return list;
  }
  function rewrite(text, change) {
    const t = table(text);
    return t.lines.map((line, i) => {
      const end = line.endsWith('\r') ? '\r' : '';
      const row = line.replace(/\r$/, '').split('\t');
      if (!i || !/^\d+$/.test(row[0])) return line;
      change(row, t.col);
      return row.join('\t') + end;
    }).join('\n');
  }
  function applyTeams(text, state, sides) {
    return rewrite(text, (row, col) => {
      const id = Number(row[0]);
      if (state.teams[id] !== undefined) row[col('conference')] = String(state.teams[id]);
      if (sides[id] !== undefined) row[col('division')] = String(sides[id]);
    });
  }
  function applyConferences(text, state) {
    return rewrite(text, (row, col) => {
      const given = state.names[Number(row[0])];
      if (given) { row[col('name')] = given.name; row[col('tla')] = given.tla; row[col('real_life_name')] = given.name; }
    });
  }
  const core = {parse, clean, divisions, problems, applyTeams, applyConferences, placed, MIN, MAX};
  if (typeof module !== 'undefined' && module.exports) { module.exports = core; return; }
  if (!root?.document) return;

  /* ---------- the game reads the edited files ---------- */
  const load = () => { try { return JSON.parse(root.localStorage.getItem(KEY)) || {}; } catch (_) { return {}; } };
  let data = null;
  const FILES = ['html5game/v2/Teams_CO.txt', 'html5game/v2/Conferences_CO.txt'];
  const ready = Promise.all(FILES.map(url => root.fetch(url).then(r => r.text())))
    .then(([teams, conferences]) => (data = parse(teams, conferences)))
    .catch(error => console.warn('realignment', error));
  const current = () => (data ? clean(load(), data) : {teams: {}, names: {}});
  const read = root._vl;
  if (typeof read === 'function') {
    root._vl = function (path) {
      const text = read.apply(this, arguments);
      try {
        const file = /(?:^|\/)v\d+\/(Teams_CO|Conferences_CO)\.txt$/.exec(String(path))?.[1];
        const state = file && text != null && current();
        if (!state || empty(state) || problems(data, state).length) return text;
        return file === 'Teams_CO' ? applyTeams(text, state, divisions(data, state)) : applyConferences(text, state);
      } catch (error) { console.warn('realignment', error); return text; }
    };
  }
  // A save made from a custom map gets a schedule built for it.
  root.RBC27?.modifiers?.('schedule.options').add('realignment-editor', (options, ctx) => {
    if (!data || !ctx?.teams) return options;
    const home = new Map(data.teams.map(t => [t.id, t.home]));
    const changed = new Set(options?.changedConferences || []);
    ctx.teams.forEach(t => {
      const was = home.get(t.id);
      if (was !== undefined && was !== t.conference) { changed.add(was); changed.add(t.conference); }
    });
    return changed.size ? Object.assign({}, options, {realigned: true, changedConferences: [...changed]}) : options;
  });

  // Build a whole season with the generator the game uses, so a map that
  // can't be scheduled is caught here and not in the middle of a save.
  function schedulable(state) {
    const S = root.RBC27Schedule;
    if (!S?.generate) return true;
    const tiers = new Map(data.conferences.map(c => [c.id, c.tier]));
    const teams = data.teams.filter(t => t.active).map(t => ({id: t.id, name: t.name, conference: placed(t, state),
      state: t.state, tier: tiers.get(placed(t, state)), active: true})).filter(t => t.tier);
    const changed = new Set();
    data.teams.forEach(t => { if (state.teams[t.id] !== undefined) { changed.add(t.home); changed.add(state.teams[t.id]); } });
    const options = changed.size ? {realigned: true, changedConferences: [...changed]} : {};
    try {
      return [1, 2].every(season => { const result = S.generate(teams, season, 12345, options); return !S.fatal?.(result); });
    } catch (error) { console.warn('realignment schedule', error); return false; }
  }

  /* ---------- the editor ---------- */
  let ui = null, draft = null, view = null;
  const h = (tag, cls, text) => {
    const el = root.document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const button = (label, cls, press) => { const el = h('button', cls, label); el.type = 'button'; el.onclick = press; return el; };
  const nameOf = conf => draft.names[conf.id]?.name || conf.name;
  const tlaOf = conf => draft.names[conf.id]?.tla || conf.tla;
  const conferenceById = id => data.conferences.find(c => c.id === id);

  function style() {
    if (root.document.getElementById('rbr-style')) return;
    const css = h('style');
    css.id = 'rbr-style';
    css.textContent = `
#rbr{position:fixed;inset:0;z-index:2147483000;background:#0b0e18;color:#fff;font:14px RBCBounce,monospace;display:flex;flex-direction:column;
  padding:max(8px,env(safe-area-inset-top)) max(10px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(10px,env(safe-area-inset-left));box-sizing:border-box;gap:8px}
#rbr *{box-sizing:border-box}
#rbr header{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-bottom:3px solid #ffd54a;padding-bottom:8px}
#rbr h1{font:400 20px RBCBounce,monospace;color:#ffd54a;margin:0;flex:1 1 220px}
#rbr button,#rbr select,#rbr input{font:inherit;color:#fff;background:#1d2440;border:2px solid #3b477a;padding:7px 10px;min-height:34px}
#rbr button{cursor:pointer}#rbr button:disabled{opacity:.4;cursor:default}
#rbr button.on{background:#ffd54a;border-color:#ffd54a;color:#14182a}
#rbr button.gold{border-color:#ffd54a;color:#ffd54a}
#rbr .main{display:flex;gap:10px;flex:1;min-height:0}
#rbr .confs{width:min(38%,300px);overflow:auto;display:flex;flex-direction:column;gap:4px}
#rbr .confs button{display:flex;justify-content:space-between;gap:8px;text-align:left;flex:none}
#rbr .teams{flex:1;display:flex;flex-direction:column;gap:6px;min-width:0}
#rbr .grid{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:4px;align-content:start}
#rbr .grid button{text-align:left;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rbr .grid button small{display:block;font-size:10px;color:#ffd54a}#rbr .grid button.on small{color:#14182a}
#rbr .bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
#rbr .bar input{min-width:0}
#rbr .note{color:#aab2d5;font-size:12px;min-height:1.3em}#rbr .note.bad{color:#ff6b6b}
@media (max-width:560px){#rbr .main{flex-direction:column}#rbr .confs{width:auto;max-height:32%}}`;
    root.document.head.appendChild(css);
  }

  const dirty = () => JSON.stringify(clean(draft, data)) !== JSON.stringify(current());
  function say(text, bad) { view.note = {text, bad}; render(); }

  function move(ids, to) {
    ids.forEach(id => {
      const team = data.teams.find(t => t.id === id);
      if (team.home === to) delete draft.teams[id]; else draft.teams[id] = to;
    });
    view.picked.clear();
    say(`Moved ${ids.length} team${ids.length === 1 ? '' : 's'}. Press SAVE to keep it.`);
  }
  function save() {
    const next = clean(draft, data), wrong = problems(data, next);
    if (wrong.length) return say(wrong.join(' '), true);
    say('Checking that a season can be scheduled...');
    root.setTimeout(() => {
      if (!schedulable(next)) return say('A full season cannot be scheduled with this map. Even out the conferences and try again.', true);
      try { root.localStorage.setItem(KEY, JSON.stringify(next)); }
      catch (_) { return say('This browser would not save it.', true); }
      draft = next;
      say('Saved. It applies to NEW college saves.');
    }, 60);
  }
  function share() {
    const file = new root.Blob([JSON.stringify(clean(draft, data), null, 1)], {type: 'application/json'});
    const link = h('a');
    link.href = root.URL.createObjectURL(file);
    link.download = 'rbu-realignment.json';
    root.document.body.appendChild(link);
    link.click();
    link.remove();
    root.setTimeout(() => root.URL.revokeObjectURL(link.href), 4000);
    say('Exported rbu-realignment.json. Send it to a friend to share your map.');
  }
  function bring() {
    const pick = h('input');
    pick.type = 'file';
    pick.accept = '.json,application/json';
    pick.onchange = async () => {
      try {
        const file = pick.files[0];
        if (!file || file.size > 200000) return say('That file is too big to be a realignment map.', true);
        const next = clean(JSON.parse(await file.text()), data);
        if (empty(next)) return say('No changes found in that file.', true);
        draft = next;
        view.picked.clear();
        say(`Loaded ${Object.keys(next.teams).length} team moves. Press SAVE to keep them.`);
      } catch (_) { say('That is not a realignment map.', true); }
    };
    pick.click();
  }

  function render() {
    if (!ui) return;
    const scroll = [ui.querySelector('.confs')?.scrollTop, ui.querySelector('.grid')?.scrollTop];
    const conf = conferenceById(view.conf) || data.conferences.find(c => c.tier === view.tier);
    view.conf = conf.id;
    const size = id => data.teams.filter(t => t.active && placed(t, draft) === id).length;
    const header = h('header');
    header.appendChild(h('h1', '', 'CONFERENCE REALIGNMENT'));
    for (const tier of [1, 2, 3]) header.appendChild(button(LEVELS[tier], view.tier === tier ? 'on' : '', () => {
      view.tier = tier; view.conf = null; view.search = ''; render();
    }));
    header.appendChild(button('CLOSE', '', close));

    const main = h('div', 'main'), confs = h('div', 'confs'), right = h('div', 'teams');
    for (const c of data.conferences.filter(c => c.tier === view.tier)) {
      const b = button('', c.id === view.conf ? 'on' : '', () => { view.conf = c.id; view.search = ''; render(); });
      const count = size(c.id), short = !INDEPENDENT.includes(c.id) && (count > MAX || (count < MIN &&
        data.teams.some(t => t.home === c.id && draft.teams[t.id] !== undefined)));
      b.appendChild(h('span', '', INDEPENDENT.includes(c.id) ? 'Independents' : nameOf(c)));
      b.appendChild(h('span', '', short ? `${count} !` : String(count)));
      confs.appendChild(b);
    }

    const search = h('input');
    search.placeholder = 'Search all schools';
    search.value = view.search;
    search.setAttribute('aria-label', 'Search all schools');
    search.oninput = () => { view.search = search.value; fill(); };
    const grid = h('div', 'grid');
    function fill() {
      const q = view.search.trim().toLowerCase();
      grid.textContent = '';
      data.teams.filter(t => t.active && (q ? t.name.toLowerCase().includes(q) : placed(t, draft) === view.conf))
        .sort((a, b) => a.name.localeCompare(b.name)).forEach(t => {
          const at = conferenceById(placed(t, draft));
          const b = button(t.name, view.picked.has(t.id) ? 'on' : '', () => {
            view.picked.has(t.id) ? view.picked.delete(t.id) : view.picked.add(t.id);
            b.classList.toggle('on');
            tally();
          });
          const moved = draft.teams[t.id] !== undefined;
          if (q || moved) b.appendChild(h('small', '', q ? (at ? tlaOf(at) + ' ' + LEVELS[at.tier] : '') :
            'from ' + (conferenceById(t.home) ? tlaOf(conferenceById(t.home)) : '?')));
          grid.appendChild(b);
        });
    }

    const moveBar = h('div', 'bar'), where = h('select');
    where.setAttribute('aria-label', 'Move to');
    for (const tier of [1, 2, 3]) {
      const group = h('optgroup');
      group.label = LEVELS[tier];
      data.conferences.filter(c => c.tier === tier).forEach(c => {
        const option = h('option', '', INDEPENDENT.includes(c.id) ? `${LEVELS[tier]} Independents` : nameOf(c));
        option.value = c.id;
        group.appendChild(option);
      });
      where.appendChild(group);
    }
    where.value = String(view.target ?? view.conf);
    where.onchange = () => { view.target = Number(where.value); };
    const go = button('', 'gold', () => move([...view.picked], Number(where.value)));
    const clear = button('UNSELECT', '', () => { view.picked.clear(); render(); });
    const tally = () => {
      go.textContent = `MOVE ${view.picked.size} TO`;
      go.disabled = clear.disabled = !view.picked.size;
    };
    moveBar.append(go, where, clear);

    const rename = h('div', 'bar');
    if (!INDEPENDENT.includes(conf.id)) {
      const name = h('input'), tla = h('input');
      name.value = nameOf(conf); name.maxLength = 44; name.size = 30; name.setAttribute('aria-label', 'Conference name');
      tla.value = tlaOf(conf); tla.maxLength = 5; tla.size = 6; tla.setAttribute('aria-label', 'Abbreviation');
      rename.append(name, tla, button('RENAME', '', () => {
        draft.names[conf.id] = {name: name.value, tla: tla.value};
        draft = clean(draft, data);
        say('Renamed. Press SAVE to keep it.');
      }));
    }

    const foot = h('div', 'bar');
    foot.append(button('SAVE', 'gold', save), button('EXPORT', '', share), button('IMPORT', '', bring),
      button('RESET ALL', '', () => {
        if (empty(draft) || root.confirm('Put every school and conference back?')) {
          draft = {teams: {}, names: {}};
          try { root.localStorage.removeItem(KEY); } catch (_) {}
          view.picked.clear();
          say('Everything is back to normal.');
        }
      }));
    const note = h('div', 'note' + (view.note?.bad ? ' bad' : ''),
      view.note?.text || `${Object.keys(draft.teams).length} schools moved. Changes apply to NEW college saves.`);

    right.append(search, grid, moveBar, rename);
    main.append(confs, right);
    ui.textContent = '';
    ui.append(header, main, foot, note);
    fill();
    tally();
    confs.scrollTop = scroll[0] || 0;
    grid.scrollTop = scroll[1] || 0;
  }

  async function open() {
    await ready;
    if (!data || ui) return;
    style();
    draft = current();
    view = {tier: 1, conf: null, picked: new Set(), search: '', note: null, target: null};
    ui = h('div');
    ui.id = 'rbr';
    // The game listens on the whole page; keep taps and typing in here.
    ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'keydown', 'keyup', 'wheel', 'touchmove']
      .forEach(type => ui.addEventListener(type, event => event.stopPropagation()));
    root.document.body.appendChild(ui);
    render();
  }
  function close() {
    if (!ui || (dirty() && !root.confirm('Leave without saving your changes?'))) return;
    ui.remove();
    ui = null;
  }

  root.RBC27RealignmentEditor = {open, close, state: current, core};
})(typeof window !== 'undefined' ? window : null);
