# Contributing

Static files, no build step. Run `npm start` and open the page.

- `index.html`, `assets`, `src/site`: the website around the game
- `retro-bowl-ultimate/game/js`: the engine and the mod scripts
- `retro-bowl-ultimate/game/js/menu.js`: the main menu
- `retro-bowl-ultimate/game/html5game`: art, rosters, uniforms and other game data

Mod scripts change the game through `RBC27.hook` and `RBC27.modifiers`, never by editing the engine file.

Match the game's look for anything new: use the `RBC27UI` kit, white 2 pixel borders, notched corners.

Test on a phone sized screen before opening a pull request.
