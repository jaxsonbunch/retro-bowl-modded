/*
 * Taz's Retro Bowl Ultimate. Load immediately after tuning.js.
 * Owns the menu features and the page's name and generic colours.
 * No engine hooks. Run message.text after the mode-specific welcome edits.
 * Online: the brand and colours are local. Entry points only choose a lobby,
 * never match rules. Hold the same mode selection for the whole boot.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27 || root.RBC27Ultimate) return;
  const R = root.RBC27;
  const title = "Retro Bowl Ultimate", shortTitle = "RB ULTIMATE";
  const fill = '#392751', gold = '#AE9142', band = '#291C3A';
  const options = [
    ['brand', 'ultimateBrand', 'Title, menus and game name'],
    ['modes', 'ultimateModes', 'Ultimate Home and connected Coach Mode'],
    ['online', 'ultimateOnline', 'NFL H2H and College H2H']
  ];
  // Choose the same entry points for the entire boot, including save selection.
  for (const [part, id, name] of options) {
    R.feature({id, name, area:part === 'online' ? 'online' : 'ui',
      default:true, online:part === 'modes' ? 'off' : 'both'});
  }
  const enabled = part => options.some(([key]) => key === part);
  root.RBC27Ultimate = Object.freeze({enabled, title, shortTitle, fill, gold, band});
  const doc = root.document;
  R.modifiers('message.text').add('ultimateBrand', text => typeof text === 'string'
    ? text.replace(/^Welcome to Retro Bowl(?: College)?!/i, 'Welcome to ' + title + '!') : text);
  doc.title = title;
  doc.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', shortTitle);
  const rotate = doc.getElementById('rbc27-landscape-only');
  if (rotate) rotate.textContent = 'Rotate your phone to landscape to play ' + title + '.';
  doc.documentElement.style.setProperty('--rbu-fill', fill);
  doc.documentElement.style.setProperty('--rbu-gold', gold);
  doc.documentElement.style.setProperty('--rbu-band', band);
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', fill);
})(typeof window !== 'undefined' ? window : null);
