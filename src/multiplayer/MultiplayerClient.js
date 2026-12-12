import { Client } from '@colyseus/sdk';
import { sanitizeRoomLookup } from '../utils/sanitize.js';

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

  async _hasBackend() {
    try {
      const res = await fetch('/api/rooms', { headers: { Accept: 'application/json' } });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || !ct.includes('application/json')) return { available: false, rooms: [] };
      const data = await res.json();
      return { available: true, rooms: data.rooms || [] };
    } catch {
      return { available: false, rooms: [] };
    }
  }

  async fetchOpenRooms() {
    const { rooms } = await this._hasBackend();
    return rooms;
  }

  async quickPlay(options) {
    const { available, rooms } = await this._hasBackend();
    if (!available) return null;
    const client = this._ensureClient();
    for (const candidate of rooms) {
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
    const { available, rooms } = await this._hasBackend();
    if (!available) return null;
    const client = this._ensureClient();
    for (const candidate of rooms) {
      if (candidate.clients < candidate.maxClients) {
        try {
          return this._attachRoom(await client.joinById(candidate.roomId, options));
        } catch {}
      }
    }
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
    const { available } = await this._hasBackend();
    if (!available) return null;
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
      mapId: r.state?.mapId || 'deep_moss',
      humanCount,
      maxPlayers,
      isJoinable: humanCount < maxPlayers,
    };
  }

  getLiveRoomDetails() {
    const r = this.room;
    if (!r) return null;
    const members = [];
    let humanCount = 0;
    r.state?.players?.forEach((p, id) => {
      if (!p.isBot) humanCount += 1;
      members.push({
        id,
        name: p.name || 'Warrior',
        isBot: Boolean(p.isBot),
        isLocal: id === r.sessionId,
        isHost: Boolean(p.isHost),
        alive: Boolean(p.alive),
        swordCount: p.swordCount || 0,
        level: p.level || 1,
      });
    });
    members.sort(
      (a, b) =>
        Number(a.isBot) - Number(b.isBot) ||
        Number(b.isLocal) - Number(a.isLocal) ||
        (b.swordCount || 0) - (a.swordCount || 0)
    );
    return {
      isConnected: true,
      roomId: r.roomId,
      roomCode: r.state?.roomCode || r.roomId,
      isPrivate: Boolean(r.state?.isPrivate),
      mapId: r.state?.mapId || 'deep_moss',
      maxPlayers: Number(r.state?.maxPlayers) || 10,
      humanCount,
      members,
    };
  }

  async joinByRoomId(roomId, options) {
    this.lastError = '';
    const client = this._ensureClient();
    try {
      const room = await client.joinById(roomId, options);
      return this._attachRoom(room);
    } catch (err) {
      const msg = err?.message || String(err);
      if (msg.includes('524') || msg.toLowerCase().includes('seat reservation')) {
        this.lastError = 'Seat reservation expired. Starting a fresh room...';
        try {
          return await this.createPublicRoom(options);
        } catch {
          return null;
        }
      }
      this.lastError = msg;
      return null;
    }
  }

  async joinByCode(rawCode, options) {
    this.lastError = '';
    const code = sanitizeRoomLookup(String(rawCode || ''));
    if (!code) {
      this.lastError = 'Enter a valid room code or invite link';
      return null;
    }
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

    room.onMessage('match_ended', (payload) => {
      this._emit('match_ended', payload);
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
    const qx = Math.round((Number(dx) || 0) * 1000) / 1000;
    const qy = Math.round((Number(dy) || 0) * 1000) / 1000;
    const b = Boolean(boost);
    const isZeroMove = qx === 0 && qy === 0;
    const wasZeroMove = this._lastSentDx === 0 && this._lastSentDy === 0;
    const isZeroAll = isZeroMove && !b;
    const wasZeroAll = wasZeroMove && !this._lastSentBoost;
    if (isZeroAll && wasZeroAll) return;

    const stopJustReleased = isZeroMove && !wasZeroMove;
    const now = performance.now();
    const changed = qx !== this._lastSentDx || qy !== this._lastSentDy || b !== this._lastSentBoost;
    if (!changed && now - this.lastInputSentAt < 110) return;
    if (!isZeroAll && !stopJustReleased && changed && !wasZeroAll && now - this.lastInputSentAt < 18 && b === this._lastSentBoost) return;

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
