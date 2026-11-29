import { Client } from '@colyseus/sdk';

// Modular network adapter wrapping Colyseus SDK v0.18.
// Structured around generic room/state/event callbacks so a future external
// bridge (e.g. Unity/Photon Fusion relay) can implement the same contract.
class MultiplayerClient {
  constructor() {
    this.client = null;
    this.room = null;
    this.reconnectionToken = null;
    this.listeners = new Map();
    this.lastInputSentAt = 0;
  }

  _getEndpoint() {
    const loc = window.location;
    const proto = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${loc.host}`;
  }

  _ensureClient() {
    if (!this.client) {
      this.client = new Client(this._getEndpoint());
    }
    return this.client;
  }

  on(event, handler) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(handler);
    return () => this.listeners.get(event)?.delete(handler);
  }

  _emit(event, payload) {
    this.listeners.get(event)?.forEach((fn) => {
      try {
        fn(payload);
      } catch {}
    });
  }

  async fetchOpenRooms() {
    try {
      const res = await fetch('/api/rooms');
      if (!res.ok) return [];
      const data = await res.json();
      return data.rooms || [];
    } catch {
      return [];
    }
  }

  async quickPlay(options) {
    const client = this._ensureClient();
    const open = await this.fetchOpenRooms();
    const match = open.find((r) => r.mode === options.mode && r.clients < r.maxClients);
    if (match) {
      return this._attachRoom(await client.joinById(match.roomId, options));
    }
    // No open room found: return null so caller can present Create Public Room / Solo Bot choice or auto-create
    return null;
  }

  async createPublicRoom(options) {
    const client = this._ensureClient();
    const room = await client.create('arena', { ...options, isPrivate: false, maxPlayers: 10 });
    return this._attachRoom(room);
  }

  async createPrivateRoom(options) {
    const client = this._ensureClient();
    const room = await client.create('arena', {
      ...options,
      isPrivate: true,
      maxPlayers: Math.min(4, Math.max(1, Number(options.maxPlayers) || 4)),
    });
    return this._attachRoom(room);
  }

  async joinByRoomId(roomId, options) {
    const client = this._ensureClient();
    const room = await client.joinById(roomId, options);
    return this._attachRoom(room);
  }

  async joinByCode(code, options) {
    const res = await fetch(`/api/rooms/by-code/${encodeURIComponent(code)}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Room not found');
    }
    const info = await res.json();
    return this.joinByRoomId(info.roomId, options);
  }

  async tryReconnect() {
    if (!this.reconnectionToken) return null;
    try {
      const client = this._ensureClient();
      const room = await client.reconnect(this.reconnectionToken);
      return this._attachRoom(room);
    } catch {
      this.reconnectionToken = null;
      return null;
    }
  }

  _attachRoom(room) {
    this.room = room;
    this.reconnectionToken = room.reconnectionToken || null;

    room.onStateChange((state) => {
      this._emit('state', state);
    });

    room.onMessage('fx', (batch) => {
      this._emit('fx', batch);
    });

    room.onMessage('level_up', (payload) => {
      this._emit('level_up', payload);
    });

    room.onMessage('player_killed', (payload) => {
      this._emit('player_killed', payload);
    });

    room.onLeave((code) => {
      this._emit('leave', code);
      if (code === 1000 || code === 4000) {
        this.room = null;
      }
    });

    room.onError((code, msg) => {
      this._emit('error', { code, msg });
    });

    return room;
  }

  sendInput(dx, dy) {
    if (!this.room) return;
    const now = performance.now();
    if (now - this.lastInputSentAt < 45 && (dx !== 0 || dy !== 0)) return;
    this.lastInputSentAt = now;
    try {
      this.room.send('input', { dx, dy });
    } catch {}
  }

  toggleReady() {
    this.room?.send('toggle_ready');
  }

  startMatch() {
    this.room?.send('start_match');
  }

  expandPrivateSlots() {
    this.room?.send('expand_private_slots');
  }

  respawn() {
    this.room?.send('respawn');
  }

  updateDeathMessage(deathMessage, publicKillAnnounce) {
    this.room?.send('update_death_msg', { deathMessage, publicKillAnnounce });
  }

  async leave() {
    if (this.room) {
      const r = this.room;
      this.room = null;
      this.reconnectionToken = null;
      try {
        await r.leave(true);
      } catch {}
    }
  }
}

export const multiplayerClient = new MultiplayerClient();
