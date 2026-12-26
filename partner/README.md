# Hosting Retro Bowl Ultimate

Upload `index.html` from this folder. That is the whole install: it loads the
latest release each time the game starts, so you never re-upload for updates.

**Already hosting a full copy?** Replace your game's `index.html` with this one,
on the same domain. Player saves are kept, because they belong to your domain.

## School and filtered networks

The loader tries the newest release on three jsDelivr addresses, then
rbmod.tech, then Statically. If your players are on networks that may block all
of those, also upload the game files:

1. Download the repository ZIP from GitHub (Code, then Download ZIP).
2. Copy the folder `retro-bowl-ultimate/game` next to this `index.html`, so you
   have `index.html` and `game/` side by side.

That copy runs from your own domain, so anyone who can open your site can play.
It is only used when nothing else is reachable, so update it now and then.

## Where automatic updates cannot work

- Portals that only accept games with no outside requests, or whose security
  policy (CSP) blocks those addresses. The bundled copy above still works there.
- Pages must allow inline JavaScript.
- Sandboxed embeds that block storage or downloads: the game may run, but saves
  or backup files will not be kept.

Players who are not on rbmod.tech see a short notice naming the official site.

## Moving saves to another site

In the game, open the save slots and press **BACKUP ALL**. On the other site,
press **IMPORT** on any slot and pick that file. Restoring a Backup All file
never replaces existing saves.
