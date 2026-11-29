# Sabotag (test build)

Browser game served by a tiny Node server (no dependencies, no accounts).
The game itself is `public/index.html` (three.js loads from cdnjs, so players need internet).

## Run locally
    npm start        # then open http://localhost:3000

## GitHub
Upload everything in this folder to a new repository (keep the `public` folder).

## Render
New > Web Service > connect the repo. Build command `npm install`, start command `npm start`
(or New > Blueprint and Render reads `render.yaml`). Free plans sleep when idle, so the first
visit after a while takes a few seconds.

## Updating
Replace `public/index.html` in the repo and commit. Render redeploys by itself.

## Later: online multiplayer
Add the `ws` package and a game-room handler to `server.js` (same pattern as Ashfall).
