# Nobody's Driving

A mobile-first, browser-based co-op arcade racer: one cart, one wobbly cake, and a whole crew trying to steer. Static hosting and Trystero peer-to-peer multiplayer are the goal; there is no game backend.

## Current prototype

- 3D toy-town scene rendered with Three.js primitives (no external 3D assets yet).
- Host-created Trystero rooms with a password-protected invite link and a six-player cap.
- The host runs the race simulation and syncs snapshots at 20 Hz; guests send compact, host-targeted control bitmasks.
- Guests interpolate buffered snapshots for smooth remote rendering and predict only their own steering across the interpolation delay; the host remains authoritative.
- Touch controls: left/right to steer, brace to steady the cake, boost for speed, and catch to save a cake layer from an obstacle.
- Keyboard testing: ←/A, →/D, Space (brace), Shift (boost), C (catch).
- Guests can join through an invite URL; use the browser's Copy button to share it.

## Run locally

Serve the directory over HTTP (ES modules and WebGL should not be tested from `file://`). On Windows:

```powershell
py -m http.server 8000
```

On macOS/Linux:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>. For multi-player testing on one computer, open the host in a normal window and the invite link in an incognito/private window. Trystero uses a persistent browser identity by default, so two regular tabs in the same profile count as the same player.

Run syntax checks and the networking interpolation/prediction tests with:

```sh
npm run check
npm test
```

## GitHub Pages

The project has no build step. Publish the repository's `main` branch from **Settings → Pages → Deploy from a branch → /(root)**. Asset paths are relative so the site also works under a repository subpath. The page imports Three.js and Trystero as browser ES modules from public CDNs.

## Multiplayer notes

- The room creator is the authoritative host; keep their tab open during a race.
- Only compact controls and game snapshots are sent. Every device renders the 3D scene locally.
- Trystero uses public signaling relays to discover peers, then attempts direct WebRTC connections. Some restrictive networks may need TURN support.
- This is an early prototype. Network behavior, mobile Safari/Chrome performance, and reconnect handling still need real-device testing.
