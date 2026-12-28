#!/bin/sh
# Starts the game. Some Linux systems (Ubuntu 23.10 and newer among them) block
# the sandbox the app is built on, and it quits before opening. Only on those
# systems, start it without the sandbox.
here=$(dirname "$(readlink -f "$0")")
game="$here/retro-bowl-ultimate.bin"
if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null)" != 1 ] &&
   unshare -Ur true 2>/dev/null; then
  exec "$game" "$@"
fi
exec "$game" --no-sandbox "$@"
