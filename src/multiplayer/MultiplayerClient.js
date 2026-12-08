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
    this._lastSentDx = 0;
    this._lastSentDy = 0;
    this._lastSentBoost = false;
    this.lastError = '';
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
    for (const candidate of open) {
      if (candidate.clients < candidate.maxClients) {
        try {
          return this._attachRoom(await client.joinById(candidate.roomId, options));
        } catch {
          // Candidate filled up concurrently; try next open room
        }
      }
    }
    return null;
  }

  async playOnline(options) {
    this.lastError = '';
    const existing = await this.quickPlay(options).catch(() => null);
    if (existing) return existing;
    return this.createPublicRoom({ ...options, instantStart: true });
  }

  async createPublicRoom(options) {
    const client = this._ensureClient();
    const room = await client.create('arena', {
      ...options,
      isPrivate: false,
      instantStart: true,
      maxPlayers: 10,
    });
    return this._attachRoom(room);
  }

  async createPrivateRoom(options) {
    const client = this._ensureClient();
    const room = await client.create('arena', {
      ...options,
      isPrivate: true,
      instantStart: true,
      maxPlayers: Math.min(10, Math.max(5, Number(options.maxPlayers) || 10)),
    });
    return this._attachRoom(room);
  }

  async createInstantFriendsRoom(options) {
    return this.createPrivateRoom({ ...options, maxPlayers: 10, instantStart: true });
  }

  getRoomShareInfo() {
    const r = this.room;
    if (!r) return null;
    const maxPlayers = Number(r.state?.maxPlayers) || 10;
    let humanCount = 0;
    r.state?.players?.forEach((p) => {
      if (!p.isBot) humanCount += 1;
    });
    return {
      roomId: r.roomId,
      roomCode: r.state?.roomCode || r.roomId,
      mapId: r.state?.mapId || 'forest',
      humanCount,
      maxPlayers,
      isJoinable: humanCount < maxPlayers,
    };
  }

  async joinByRoomId(roomId, options) {
    this.lastError = '';
    const client = this._ensureClient();
    const room = await client.joinById(roomId, options);
    return this._attachRoom(room);
  }

  async joinByCode(code, options) {
    this.lastError = '';
    try {
      const res = await fetch(`/api/rooms/by-code/${encodeURIComponent(code)}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        this.lastError = err.error || 'Room not found';
        return null;
      }
      const info = await res.json();
      return await this.joinByRoomId(info.roomId, options);
    } catch (err) {
      this.lastError = err?.message || 'Room not found';
      return null;
    }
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
    this._lastSentDx = 0;
    this._lastSentDy = 0;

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

  sendInput(dx, dy, boost = false) {
    if (!this.room) return;
    const qx = Math.round((Number(dx) || 0) * 20) / 20;
    const qy = Math.round((Number(dy) || 0) * 20) / 20;
    const b = Boolean(boost);
    const isZero = qx === 0 && qy === 0 && !b;
    const wasZero = this._lastSentDx === 0 && this._lastSentDy === 0 && !this._lastSentBoost;
    if (isZero && wasZero) return;

    const now = performance.now();
    const changed = qx !== this._lastSentDx || qy !== this._lastSentDy || b !== this._lastSentBoost;
    if (!isZero && !changed && now - this.lastInputSentAt < 100) return;
    if (!isZero && changed && b === this._lastSentBoost && now - this.lastInputSentAt < 20) return;

    this.lastInputSentAt = now;
    this._lastSentDx = qx;
    this._lastSentDy = qy;
    this._lastSentBoost = b;
    try {
      this.room.send('input', { dx: qx, dy: qy, boost: b });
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
