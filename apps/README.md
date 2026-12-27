# Apps

`desktop/` is the Windows, Mac and Linux app. The whole game ships inside it, so
it plays offline. When online it downloads changed game files from this repo and
uses them on the next launch.

- Builds: `.github/workflows/apps.yml` publishes zips to the `apps` release.
- Discord status: create an application named "Retro Bowl Ultimate" at
  https://discord.com/developers/applications and put its Application ID in
  `desktop/config.json`.
- Tests: `cd apps/desktop && npm test`
- The apps are unsigned: Windows SmartScreen needs "More info, Run anyway";
  on Mac, open it once, then allow it in System Settings, Privacy & Security.
