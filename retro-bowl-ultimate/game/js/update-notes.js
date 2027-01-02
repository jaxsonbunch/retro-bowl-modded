/* UPDATES (Settings): the update notes, laid out like Retro Bowl's own
 * update graphics: pitch, app icon, big white title and a bulleted list.
 * The players are the game's own sprites. Add the newest release at the top. */
(function (root) {
  'use strict';
  const doc = root?.document;
  if (!doc || root.RBC27Notes) return;

  // [date, changes]. Plain words, and only what the game really does.
  const NOTES = [
    ['JANUARY 2, 2027', [
      'Skill-based trucking: swipe forward (or press forward on the keyboard) as a defender closes in. Your runner lowers his shoulder and timing decides who wins. Works online too.',
      'Jump over a diving tackler with the same move. Your back no longer hurdles at random.',
      'Far fewer fumbles when your ball carrier gets hit.',
      'My Career quarterbacks can now change the play.',
      'New commentary with a two-voice booth. It opens games differently and cuts itself off less.',
      'Online: your friend can run with the keyboard, and after a takeaway his stick moves the player who has the ball.',
      'You can now steer your defender after an interception.',
      'Fixed high school careers landing on Options after a game instead of your season.',
      'One box per touchdown, and online matches show the same call boxes to both players.',
      'Added this update notes screen. Find it in Settings under UPDATES.']],
    ['JANUARY 1, 2027', [
      'New call boxes for touchdowns, incompletions, sacks and the rest, with the player, his face and his numbers.',
      'Conference Realignment editor: move schools across FBS, FCS and D2, rename conferences, export and import.',
      'New difficulty above Heisman: IMPOSSIBLE.',
      'Passing: the miss chance follows your QB rating, and your bullet passes fly a bit faster.',
      'Exhibition setup shows both teams\' logos like the coach matchup screen.',
      'The CPU quarterback no longer steps forward in his throwing stance.',
      'Credits have a new supporters page.']],
    ['DECEMBER 31, 2026', [
      '23 touchdown celebrations.',
      'Online: on offense you always control whoever has the ball.',
      'Fight songs can be turned off in Settings.',
      'Smaller scorebugs.',
      'Overtime ends when it should after a live kickoff.']],
    ['DECEMBER 30, 2026', [
      'Touchdown celebrations and camera zoom.',
      'Fixed new My Career saves showing up empty after a reload.',
      'Saves recover if the browser drops the save database.',
      'Your defender in My Career can run after an interception.',
      'Online: the host picks the quarter length.']],
    ['DECEMBER 28, 2026', [
      'Online head to head is here, with live defense and quick match.',
      'Sim Ahead in NFL Coach Mode sims several weeks at once.',
      'Fixed a career bug that copied players over your teammates.']]
  ];

  const style = doc.createElement('style');
  style.textContent = `
@font-face{font-family:RBUNotes;font-weight:500;src:url(icons/notes/barlow-500.woff2) format('woff2')}
@font-face{font-family:RBUNotes;font-weight:700;src:url(icons/notes/barlow-700.woff2) format('woff2')}
#rbu-notes{position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;color:#fff;
  font-family:RBUNotes,'Arial Narrow',sans-serif;--u:min(1vw,1.9vh);
  background-color:#2b8a2b;
  background-image:radial-gradient(rgba(0,0,0,.09) 22%,transparent 24%),
    repeating-linear-gradient(180deg,transparent 0 calc(var(--u)*17),rgba(255,255,255,.22) calc(var(--u)*17) calc(var(--u)*17.35),
      rgba(0,0,0,.07) calc(var(--u)*17.35) calc(var(--u)*34),rgba(255,255,255,.22) calc(var(--u)*34) calc(var(--u)*34.35));
  background-size:calc(var(--u)*1.7) calc(var(--u)*1.7),100% calc(var(--u)*34.35)}
#rbu-notes .scroll{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain}
#rbu-notes .page{position:relative;max-width:calc(var(--u)*100);min-height:100%;margin:0 auto;box-sizing:border-box;padding:calc(var(--u)*2) calc(var(--u)*6) calc(var(--u)*3)}
#rbu-notes footer{padding:calc(var(--u)*1) calc(var(--u)*1.5);background:#217021;border-top:max(2px,calc(var(--u)*.35)) solid rgba(255,255,255,.35)}
#rbu-notes .page::before,#rbu-notes .page::after{content:'';position:absolute;top:0;bottom:0;width:calc(var(--u)*4);
  background:repeating-linear-gradient(180deg,rgba(255,255,255,.28) 0 calc(var(--u)*.35),transparent 0 calc(var(--u)*3.4))}
#rbu-notes .page::before{left:0}#rbu-notes .page::after{right:0}
#rbu-notes header{position:relative;min-height:calc(var(--u)*22);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 calc(var(--u)*19)}
#rbu-notes .icon{position:absolute;left:0;top:calc(var(--u)*1);width:calc(var(--u)*17);height:calc(var(--u)*17);box-sizing:border-box;
  border:calc(var(--u)*.6) solid #fff;border-radius:calc(var(--u)*3.6);background:#529321;object-fit:contain;image-rendering:pixelated}
#rbu-notes img{image-rendering:pixelated}
#rbu-notes .runner{position:absolute;right:0;top:calc(var(--u)*5);width:calc(var(--u)*10)}
#rbu-notes h1{margin:0;font-weight:700;font-size:calc(var(--u)*5.2);line-height:1.05}
#rbu-notes h2{margin:calc(var(--u)*3) 0 0;font-weight:700;font-size:calc(var(--u)*3.4)}
#rbu-notes .ball{display:block;width:calc(var(--u)*4.4);margin:calc(var(--u)*2.5) 0 0}
#rbu-notes ul{margin:calc(var(--u)*1.5) 0 0;padding-left:calc(var(--u)*3.4);font-weight:500;font-size:max(13px,calc(var(--u)*2.6));line-height:1.3}
#rbu-notes li{margin:0 0 calc(var(--u)*.5)}
#rbu-notes h3{margin:calc(var(--u)*.5) 0 0;font-weight:700;font-size:max(15px,calc(var(--u)*3))}
#rbu-notes .qb{display:block;width:calc(var(--u)*10);margin:calc(var(--u)*5) 0 0 calc(var(--u)*24)}
#rbu-notes .back{display:block;font:700 max(14px,calc(var(--u)*2.8)) RBUNotes,sans-serif;
  color:#fff;background:#1d5e1d;border:max(2px,calc(var(--u)*.4)) solid #fff;border-radius:calc(var(--u)*1.2);padding:calc(var(--u)*.8) calc(var(--u)*3);cursor:pointer}`;
  doc.head.appendChild(style);

  // The small football badge above each release, drawn in whole pixels.
  function badge() {
    const c = doc.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = 12;
    g.fillStyle = '#fff'; g.fillRect(1, 0, 10, 12); g.fillRect(0, 1, 12, 10);
    const rows = ['.....bbb', '...bbbbb', '..bbwbbb', '.bbwbbbb', 'bbbbwbb.', 'bbbwbb..', 'bbbbb...', 'bbb.....'];
    rows.forEach((row, y) => [...row].forEach((p, x) => {
      if (p === '.') return;
      g.fillStyle = p === 'w' ? '#fff' : '#8a4b25';
      g.fillRect(x + 2, y + 2, 1, 1);
    }));
    return c.toDataURL();
  }

  let screen = null;
  function close() {
    screen?.remove();
    screen = null;
    root.removeEventListener('keydown', key, true);
  }
  function key(event) {
    event.stopImmediatePropagation();
    if (event.key === 'Escape') close();
  }
  function open() {
    if (screen) return;
    const ball = badge(), el = (tag, text) => {
      const node = doc.createElement(tag);
      if (text) node.textContent = text;
      return node;
    };
    const image = (cls, src) => {
      const node = el('img');
      node.className = cls; node.src = src; node.alt = '';
      return node;
    };
    screen = el('div');
    screen.id = 'rbu-notes';
    screen.setAttribute('role', 'dialog');
    screen.setAttribute('aria-label', 'Update notes');
    const page = screen.appendChild(el('div')).appendChild(el('div'));
    page.parentNode.className = 'scroll';
    page.className = 'page';
    const head = page.appendChild(el('header'));
    head.append(image('icon', 'icons/icon-512.png'), image('runner', 'icons/notes/runner.png'),
      el('h1', 'RETRO BOWL ULTIMATE'), el('h1', 'UPDATE NOTES:'), el('h2', 'WEB AND APPS'));
    for (const [date, changes] of NOTES) {
      page.append(image('ball', ball), el('h3', date));
      const list = page.appendChild(el('ul'));
      for (const change of changes) list.appendChild(el('li', change));
    }
    page.appendChild(image('qb', 'icons/notes/qb.png'));
    const back = screen.appendChild(el('footer')).appendChild(el('button', 'BACK'));
    back.className = 'back';
    back.addEventListener('click', close);
    // Nothing here may reach the game underneath.
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click', 'wheel'])
      screen.addEventListener(type, event => event.stopPropagation());
    root.addEventListener('keydown', key, true);
    doc.body.appendChild(screen);
  }

  root.RBC27Notes = {open, close, get visible() { return !!screen; }};
})(typeof window !== 'undefined' ? window : null);
