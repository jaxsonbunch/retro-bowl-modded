/*
 * RBC27 messages: the one owner of s_create_message, the game's pop-up
 * message box (text plus up to two buttons).
 *
 * Other files reword a message through the 'message.text' modifier list
 * (RBC27.modifiers, html5game/mod/core.js) instead of wrapping the script:
 * each callback gets (text, {inst}) and returns the new text, in the order
 * the files registered. Users today: dynasty/dynasty-balance.js (the
 * recruiting limit lines) and career/career-start.js (the career welcome).
 *
 * Older wrappers inside this one, registered as layers: roster-overhaul.js
 * (the old 4-player recruiting line) and online/head2head-gameplay.js
 * (choice menus in online play).
 *
 * RBC27Messages.show({title, text, button, done}) draws the same news page
 * with no native pop-up under it, for screens that keep their own news
 * (Coach mode's NFL news on the Franchise hub, dynasty/pro-league.js).
 *
 * Load right before dynasty/dynasty-balance.js.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Messages) return;
  var RBC27 = root.RBC27, OWNER = 'menus/messages';
  var text = RBC27.modifiers('message.text');

  // Program Builder news uses the native message frame, but not the stretched
  // background sprite. Register before GameMaker initializes its object table.
  var objects = root.JSON_game && root.JSON_game.GMObjects;
  var bg = objects && objects.find(function (o) { return o && o.pName === 'obj_msgbg'; });
  if (bg && typeof bg.DrawGUI === 'function') {
    var nativeBg = bg.DrawGUI;
    bg.DrawGUI = function (inst, other) {
      if (!inst.rbc27FlatNews || !root.draw_rectangle_color) return nativeBg.apply(this, arguments);
      var alpha = root.draw_get_alpha(), c = inst.gmlcolour;
      root.draw_set_alpha(1);
      try { root.draw_rectangle_color(0, 0, root.display_get_gui_width(), root.display_get_gui_height(), c, c, c, c, false); }
      finally { root.draw_set_alpha(alpha); }
    };
  }

  // Keep the native popup alive so it still blocks the game underneath,
  // but use the same viewport-fitted stage as the rest of the web menus.
  // The news page itself (title, text, one button), the same for the
  // native news queue and for RBC27Messages.show.
  function newsPage(title, body, button) {
    var UI = root.RBC27UI, page = root.document.createElement('div');
    page.className = 'rbc-ui-screen';
    page.setAttribute('role', 'dialog');
    page.setAttribute('aria-label', String(title || 'News'));
    page.style.cssText = 'display:flex;z-index:99995';
    var color = Number(root.global && root.global.gmlc_background);
    if (Number.isFinite(color)) {
      var rgb = [color & 255, (color >> 8) & 255, (color >> 16) & 255].join(',');
      page.style.setProperty('--rbc-ui-fill', 'rgb(' + rgb + ')');
    }
    if (root.RBC27CoachCarouselScreen?.render(page, title, body)) return page;
    page.innerHTML = '<div class="rbc-ui-stage">' + UI.header(UI.esc(String(title || 'NEWS').toUpperCase())) +
      '<div class="rbc-ui-frame" style="' + UI.at(37, 56, 406, 153) + '"></div>' +
      '<div style="position:absolute;' + UI.at(51, 68, 378, 128) + ';overflow:auto;white-space:pre-wrap;text-align:center;line-height:1.6">' +
      UI.esc(String(body).replace(/#/g, '\n')) + '</div>' +
      UI.button(UI.esc(String(button || 'CONTINUE').toUpperCase()),
        {attrs: {style: UI.at(310, 226, 133, 29), 'data-news-continue': 'true'}}) + '</div>';
    return page;
  }
  // Continue delegates to the native news queue and postgame progression.
  var displayedNews;
  function showNews(args, popup) {
    var UI = root.RBC27UI, doc = root.document, scripts = root.JSON_game && root.JSON_game.ScriptNames;
    var clear = root.gml_Script_s_news_clear, index = scripts ? scripts.indexOf('gml_Script_s_news_clear') : -1;
    if (!UI || !doc || !doc.body || !root.GetWithArray || !root.requestAnimationFrame || !clear ||
        popup == null || popup === -4 || args[4] || !args[5] ||
        !(args[7] === clear || (index >= 0 && Number(args[7]) === index + 100000))) return;
    if (displayedNews) displayedNews.remove();
    var page = newsPage(args[2], args[3], args[5]);
    function remove() {
      page.remove();
      if (displayedNews === page) displayedNews = null;
    }
    function stillOpen() {
      var found = root.GetWithArray(popup);
      return found && Object.keys(found).length > 0;
    }
    page.addEventListener('click', function (event) {
      if (displayedNews !== page || !event.target.closest('[data-news-continue]')) return;
      var open = stillOpen();
      remove();
      if (open) clear(RBC27.master() || args[0], args[1]);
    });
    displayedNews = page;
    doc.body.appendChild(page);
    root.requestAnimationFrame(function watch() {
      if (displayedNews !== page) return;
      if (!stillOpen()) return remove();
      // A save's queued news waits until you leave the main menu.
      var home = doc.getElementById('rbc-home');
      var covering = home && home.getClientRects().length && root.getComputedStyle(home).visibility !== 'hidden';
      page.style.display = covering ? 'none' : 'flex';
      root.requestAnimationFrame(watch);
    });
    var menu = doc.getElementById('rbc-home');
    if (menu && menu.getClientRects().length && root.getComputedStyle(menu).visibility !== 'hidden') page.style.display = 'none';
  }

  RBC27.hook('s_create_message', OWNER, function (native) {
    return function () {
      if (RBC27.modifiers('message.choiceHandled').apply(false, {inst:arguments[0], other:arguments[1], left:arguments[6], right:arguments[7], message:arguments[3]})) return;
      arguments[3] = text.apply(arguments[3], {inst: arguments[0]});
      var result = native.apply(this, arguments);
      if (bg && result != null && typeof root.yyInst === 'function' && /^(?:SEASON REVIEW|ATHLETIC DIRECTOR|YOU (?:HAVE BEEN|WERE|ARE) FIRED)\b/i.test(String(arguments[3] || ''))) {
        try { var popup = root.yyInst(arguments[0], arguments[1], result); if (popup) popup.rbc27FlatNews = true; } catch (_) {}
      }
      // A fallback to the native screen is safe if the browser has no DOM
      // (engine tools) or the front-end is not available yet.
      try { showNews(arguments, result); } catch (e) { console.warn('[RBC27 messages] fitted news unavailable', e); }
      return result;
    };
  });

  // A news page with no native pop-up under it, for HTML screens that keep
  // their own news (Coach mode's NFL news on the Franchise hub,
  // dynasty/pro-league.js): opts = {title, text, button, done}. done()
  // runs after the button is pressed and the page is gone. Returns false
  // when there is no page to show (no DOM).
  function show(opts) {
    var doc = root.document;
    if (!root.RBC27UI || !doc || !doc.body || !opts) return false;
    var page = newsPage(opts.title, opts.text, opts.button);
    page.addEventListener('click', function (event) {
      if (!page.parentNode || !event.target.closest('[data-news-continue]')) return;
      page.remove();
      if (typeof opts.done === 'function') opts.done();
    });
    doc.body.appendChild(page);
    return true;
  }

  root.RBC27Messages = {list: 'message.text', show: show};
})(typeof window !== 'undefined' ? window : null);
