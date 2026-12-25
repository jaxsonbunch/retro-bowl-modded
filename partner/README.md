# Hosting Retro Bowl Ultimate

Upload `index.html` from this folder. That is the whole install: it loads the
latest release each time the game starts, so you never re-upload for updates.

**Already hosting a full copy?** Replace your game's `index.html` with this one,
on the same domain. Player saves are kept, because they belong to your domain.

## What your site must allow

- Loading from `cdn.jsdelivr.net` (game files)
- `api.github.com` (which release is newest) and `rbmod.tech` (backup source).
  If one is blocked, the loader tries the others.
- Inline JavaScript in the page

## Where automatic updates cannot work

- Portals that only accept games with no outside requests, or whose security
  policy (CSP) blocks the addresses above. Host the full game folder instead and
  replace it for each update.
- Sandboxed embeds that block storage or downloads: the game may run, but saves
  or backup files will not be kept.

Players who are not on rbmod.tech see a short notice naming the official site.

## Moving saves to another site

In the game, open the save slots and press **BACKUP ALL**. On the other site,
press **IMPORT** on any slot and pick that file. Restoring a Backup All file
never replaces existing saves.
