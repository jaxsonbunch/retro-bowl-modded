# Apps

`desktop/` is the Windows, Mac and Linux app. The whole game ships inside it, so
it plays offline. When online it downloads changed game files from this repo and
uses them on the next launch.

- `android/` is the phone app. It downloads the game on first launch, then plays
  offline and updates itself the same way. Rebuild with `android/build.sh` only
  when the app itself changes, using the same signing key, and raise
  `versionCode`. Tests: `javac -d /tmp/t android/src/tech/rbmod/ultimate/Updater.java
  android/test/*.java && java -cp /tmp/t UpdateOfflineTest /tmp/t/data`
- Builds: `.github/workflows/apps.yml` publishes zips to the `apps` release.
- Discord status uses the Application ID in `desktop/config.json`.
- Tests: `cd apps/desktop && npm test`
- The apps are unsigned: Windows SmartScreen needs "More info, Run anyway";
  on Mac, open it once, then allow it in System Settings, Privacy & Security.
