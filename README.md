# Sabotag

Online 3D social-deduction game. A tiny Node server (no dependencies) serves the game and
relays multiplayer messages over WebSockets. All files sit in one flat folder:

- index.html  the whole game (three.js loads from cdnjs, so players need internet)
- server.js   static file server + WebSocket room relay (up to 6 players per room)
- package.json, render.yaml  Render / npm config

## Run locally
    npm start        # then open http://localhost:3000 (open two tabs to test multiplayer)

## Render
New > Web Service > connect the repo. Runtime Node, build command `npm install`,
start command `npm start`, root directory blank. WebSockets work on the free plan.

## Multiplayer
Play > Start new room gives a 6-letter code. Friends use Play > Join with code.
The host walks to the START station; empty seats are filled with bots (6 players total).
Multiplayer needs the Node server, so it only works on the Render URL or localhost,
not when index.html is opened as a plain file. "Play offline (bots)" works anywhere.

## Updating
Replace the files in the repo and commit. Render redeploys by itself.
