# Contributing

Plain ES modules and static files, no build step. Run `npm start` and open the page.

- `game/src/core`: the save file and ds_map codecs, plus validation
- `game/src/save`: reading and writing careers, slots, backups, import and export
- `game/src/game`: the only code that touches the game's own globals. The game is minified, so `game/src/game/symbols.js` maps readable names to its short ids
- `game/src/ui`: the menu. Every screen is a function in `game/src/ui/views` that returns an element
- `game/assets/css/mod-menu.css`: menu styling, sized in game pixels (1rem is one pixel of the 480x270 canvas)

If you change how the menu looks, match the game: white 2 pixel borders, `#2c68ff` fill, notched corners, `#363636` shadow.

Edits to a career write the save then reload the game, because the game keeps its save in memory.
