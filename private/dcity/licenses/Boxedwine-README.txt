BOXEDWINE WEB  /  26R2 build 28
==========================

Extract the entire ZIP first. Keep the folders together.

Windows   Double-click "Start Windows.cmd".
macOS     Double-click "Start Mac.command".
Linux     In a terminal in this folder, run ./"Start Linux.sh"

Your browser opens the local Pinball demo. Pick ST-JIT first. Click inside
the game to give it keyboard focus and enable audio. Press F2 to start
a game, then hold and release the space bar to launch the ball. Keep
the server window open while playing. Press Ctrl+C there to stop it.

The example works offline. All three launchers support x86-64 and ARM64.
They serve only the www folder on this computer. If the browser doesn't
open, copy the printed URL. To choose a port or run without a browser,
pass -port 8200 or -no-browser to the launcher.

Setup guide
-----------
Open www/guide.html for the four builds, performance trade-offs, Apache
.htaccess settings, troubleshooting and an example using your own app.
The browser needs an HTTP server to run the game. Opening index.html
as a file will show instructions instead.

The launchers are unsigned. If your system cannot run them, serve www
with the configuration in the guide. You can also rebuild the launchers
from launchers/source. They need no separate runtime.

More examples   https://boxedwine.org/
Questions       https://github.com/danoon2/Boxedwine/discussions
Report a bug    https://github.com/danoon2/Boxedwine/issues

Build details
-------------
Boxedwine 26.1.1 (26R2 build 28)
Boxedwine source   https://github.com/danoon2/Boxedwine/tree/f64bb0bcf24df3cba50a2fce06ee60f9c9631622
Wine 11.0 web filesystem, revision 67
Full Tilt! Pinball demo (1995), Space Cadet table

Boxedwine is free software under the GNU GPL v2 or later. See licenses/.
The game demo, Wine, other bundled software and typefaces retain their
respective licenses. Font notices are in www/assets/.
