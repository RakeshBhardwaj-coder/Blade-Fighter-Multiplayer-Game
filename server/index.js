import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import dotenv from 'dotenv';
import { Server, matchMaker } from 'colyseus';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { ArenaRoom } from './rooms/ArenaRoom.js';
import { leaderboardStore } from './leaderboard/LeaderboardStore.js';
import { sanitizeRoomLookup } from '../src/utils/sanitize.js';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

export async function startServer() {
  const httpServer = http.createServer();
  const transport = new WebSocketTransport({
    server: httpServer,
    pingInterval: 5000,
    pingMaxRetries: 3,
  });

  let vite = null;
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
  }

  const gameServer = new Server({
    transport,
    greet: false,
    express: async (app) => {
      app.use(express.json({ limit: '64kb' }));

      app.get('/api/health', (_req, res) => {
        res.json({ ok: true, engine: 'colyseus', crazygamesEnabled: process.env.CRAZYGAMES_ENABLED === 'true' });
      });

      app.get('/api/leaderboard', (req, res) => {
        const metric = String(req.query.metric || 'bestScore');
        const limit = Number(req.query.limit) || 25;
        res.json({ entries: leaderboardStore.getTop(metric, limit) });
      });

      app.post('/api/leaderboard', (req, res) => {
        const body = req.body || {};
        if (!body.name || typeof body.score !== 'number') {
          res.status(400).json({ error: 'Invalid leaderboard payload' });
          return;
        }
        const saved = leaderboardStore.recordMatchResult({
          name: body.name,
          score: body.score,
          survivalTime: body.survivalTime,
          kills: body.kills,
          bossKills: body.bossKills,
          characterId: body.characterId,
          authoritative: false,
        });
        res.json({ entry: saved });
      });

      app.get('/api/rooms', async (_req, res) => {
        try {
          const all = await matchMaker.query({ name: 'arena' });
          const publicRooms = all
            .filter((r) => !r.metadata?.isPrivate && !r.locked && r.clients < (r.metadata?.maxPlayers || r.maxClients))
            .map((r) => ({
              roomId: r.roomId,
              clients: r.clients,
              maxClients: r.metadata?.maxPlayers || r.maxClients,
              mode: r.metadata?.mode || 'battle_arena',
              mapId: r.metadata?.mapId || 'deep_moss',
              roomCode: r.metadata?.roomCode || '',
              phase: r.metadata?.phase || 'waiting',
              hasDeadBot: Boolean(r.metadata?.hasDeadBot),
            }))
            .sort((a, b) => Number(b.hasDeadBot) - Number(a.hasDeadBot) || b.clients - a.clients);
          res.json({ rooms: publicRooms });
        } catch {
          res.json({ rooms: [] });
        }
      });

      app.get('/api/rooms/by-code/:code', async (req, res) => {
        try {
          const lookup = sanitizeRoomLookup(req.params.code);
          if (!lookup) {
            res.status(400).json({ error: 'Invalid room code' });
            return;
          }
          const upper = lookup.toUpperCase();
          const all = await matchMaker.query({ name: 'arena' });
          const found = all.find(
            (r) =>
              (r.metadata?.roomCode && r.metadata.roomCode.toUpperCase() === upper) ||
              r.roomId === lookup ||
              r.roomId.toUpperCase() === upper
          );
          if (!found) {
            res.status(404).json({ error: 'Room not found' });
            return;
          }
          res.json({
            roomId: found.roomId,
            roomCode: found.metadata?.roomCode || found.roomId,
            mode: found.metadata?.mode || 'endless',
            mapId: found.metadata?.mapId || 'deep_moss',
            clients: found.clients,
            maxClients: found.metadata?.maxPlayers || found.maxClients,
          });
        } catch {
          res.status(500).json({ error: 'Room lookup failed' });
        }
      });

      const publicDir = path.resolve(process.cwd(), 'public');
      app.use(express.static(publicDir));
      const srcAssetsDir = path.resolve(process.cwd(), 'src/assets');
      app.use('/src/assets', express.static(srcAssetsDir));

      if (!IS_PROD && vite) {
        // Explicit root route ensures Colyseus router detects an Express root handler
        app.get('/', async (req, res, next) => {
          try {
            const templatePath = path.resolve(process.cwd(), 'index.html');
            const rawHtml = fs.readFileSync(templatePath, 'utf-8');
            const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
            res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
          } catch (e) {
            next(e);
          }
        });
        app.use(vite.middlewares);
      } else {
        const distDir = path.resolve(process.cwd(), 'dist');
        app.use(express.static(distDir));
        app.get('/', (_req, res) => {
          res.sendFile(path.join(distDir, 'index.html'));
        });
        app.get('*', (req, res, next) => {
          if (req.path.startsWith('/matchmake') || req.path.startsWith('/api')) {
            next();
            return;
          }
          res.sendFile(path.join(distDir, 'index.html'));
        });
      }
    },
  });

  gameServer.define('arena', ArenaRoom).filterBy(['mode', 'isPrivate']);

  await gameServer.listen(PORT, '0.0.0.0');
  console.log(`BLADE Fight server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
}
