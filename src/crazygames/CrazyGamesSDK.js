// Official CrazyGames HTML5 SDK v3 integration wrapper
// Dynamically loads crazygames-sdk-v3.js when available and exposes safe lifecycle,
// data persistence, invite links, audio settings, and ad hooks.

const SDK_SCRIPT_URL = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
const MAX_DATA_BYTES = 1000000; // Stay safely under CrazyGames 1 MB data limit

class CrazyGamesBridge {
  constructor() {
    this.initialized = false;
    this.environment = 'disabled'; // 'crazygames' | 'local' | 'disabled'
    this.user = null;
    this.muteAudio = false;
    this.settingsListeners = new Set();
    this.adBusy = false;
    this._initPromise = null;
  }

  async init() {
    if (this._initPromise) return this._initPromise;
    this._initPromise = this._doInit();
    return this._initPromise;
  }

  async _doInit() {
    if (typeof window === 'undefined') return this;
    try {
      if (!window.CrazyGames?.SDK) {
        await this._loadScript(SDK_SCRIPT_URL, 2500);
      }
      if (window.CrazyGames?.SDK) {
        await window.CrazyGames.SDK.init();
        this.environment = window.CrazyGames.SDK.environment || 'disabled';
        this.initialized = true;

        try {
          const settings = window.CrazyGames.SDK.game?.settings;
          if (settings && typeof settings.muteAudio === 'boolean') {
            this.muteAudio = settings.muteAudio;
          }
          window.CrazyGames.SDK.game?.addSettingsChangeListener?.((newSettings) => {
            if (typeof newSettings.muteAudio === 'boolean') {
              this.muteAudio = newSettings.muteAudio;
              this.settingsListeners.forEach((cb) => cb(newSettings));
            }
          });
        } catch {
          // Ignore settings listener errors outside QA
        }

        try {
          if (window.CrazyGames.SDK.user?.isUserAccountAvailable) {
            this.user = await window.CrazyGames.SDK.user.getUser();
          }
        } catch {
          this.user = null;
        }
      }
    } catch {
      this.environment = 'disabled';
      this.initialized = false;
    }
    return this;
  }

  _loadScript(src, timeoutMs) {
    return new Promise((resolve) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      const timer = setTimeout(() => resolve(false), timeoutMs);
      script.onload = () => {
        clearTimeout(timer);
        resolve(true);
      };
      script.onerror = () => {
        clearTimeout(timer);
        resolve(false);
      };
      document.head.appendChild(script);
    });
  }

  isPortalActive() {
    return this.initialized && this.environment !== 'disabled';
  }

  isDataModuleAvailable() {
    return Boolean(this.isPortalActive() && window.CrazyGames?.SDK?.data);
  }

  onSettingsChange(cb) {
    this.settingsListeners.add(cb);
    return () => this.settingsListeners.delete(cb);
  }

  loadingStart() {
    try {
      if (this.isPortalActive()) window.CrazyGames.SDK.game.loadingStart();
    } catch {}
  }

  loadingStop() {
    try {
      if (this.isPortalActive()) window.CrazyGames.SDK.game.loadingStop();
    } catch {}
  }

  gameplayStart() {
    try {
      if (this.isPortalActive()) window.CrazyGames.SDK.game.gameplayStart();
    } catch {}
  }

  gameplayStop() {
    try {
      if (this.isPortalActive()) window.CrazyGames.SDK.game.gameplayStop();
    } catch {}
  }

  happytime() {
    try {
      if (this.isPortalActive()) window.CrazyGames.SDK.game.happytime();
    } catch {}
  }

  async promptAuth() {
    try {
      if (this.isPortalActive() && window.CrazyGames?.SDK?.user?.showAuthPrompt) {
        const user = await window.CrazyGames.SDK.user.showAuthPrompt();
        if (user) this.user = user;
        return user;
      }
    } catch {}
    return null;
  }

  getInviteParams() {
    const params = new URLSearchParams(window.location.search);
    let roomId = params.get('roomId') || '';
    let mode = params.get('mode') || '';
    let mapId = params.get('mapId') || '';

    try {
      if (this.isPortalActive() && window.CrazyGames?.SDK?.game?.getInviteParam) {
        roomId = window.CrazyGames.SDK.game.getInviteParam('roomId') || roomId;
        mode = window.CrazyGames.SDK.game.getInviteParam('mode') || mode;
        mapId = window.CrazyGames.SDK.game.getInviteParam('mapId') || mapId;
      }
    } catch {}

    return { roomId, mode, mapId };
  }

  createInviteLink(params) {
    try {
      if (this.isPortalActive() && window.CrazyGames?.SDK?.game?.inviteLink) {
        return window.CrazyGames.SDK.game.inviteLink(params);
      }
    } catch {}
    const url = new URL(window.location.href);
    url.search = '';
    Object.entries(params || {}).forEach(([k, v]) => {
      if (v) url.searchParams.set(k, String(v));
    });
    return url.toString();
  }

  showInviteButton(params) {
    try {
      if (this.isPortalActive() && window.CrazyGames?.SDK?.game?.showInviteButton) {
        return window.CrazyGames.SDK.game.showInviteButton(params);
      }
    } catch {}
    return null;
  }

  hideInviteButton() {
    try {
      if (this.isPortalActive() && window.CrazyGames?.SDK?.game?.hideInviteButton) {
        window.CrazyGames.SDK.game.hideInviteButton();
      }
    } catch {}
  }

  async dataGetItem(key) {
    try {
      if (this.isDataModuleAvailable()) {
        return window.CrazyGames.SDK.data.getItem(key);
      }
    } catch {}
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  async dataSetItem(key, value) {
    const str = typeof value === 'string' ? value : JSON.stringify(value);
    if (new Blob([str]).size > MAX_DATA_BYTES) {
      return false;
    }
    try {
      if (this.isDataModuleAvailable()) {
        window.CrazyGames.SDK.data.setItem(key, str);
      }
    } catch {}
    try {
      window.localStorage.setItem(key, str);
    } catch {}
    return true;
  }

  requestAd(adType = 'rewarded', { onStarted, onFinished, onError } = {}) {
    if (this.adBusy) return;
    this.adBusy = true;

    const finish = (ok, err) => {
      this.adBusy = false;
      if (ok) onFinished?.();
      else onError?.(err);
    };

    if (this.isPortalActive() && window.CrazyGames?.SDK?.ad) {
      try {
        window.CrazyGames.SDK.ad.requestAd(adType, {
          adStarted: () => onStarted?.(),
          adFinished: () => finish(true),
          adError: (error) => finish(false, error),
        });
        return;
      } catch (e) {
        finish(false, e);
        return;
      }
    }

    // Outside CrazyGames portal, notify caller to display non-portal preview sponsor modal
    onStarted?.({ fallbackPreview: true });
    finish(false, { code: 'outside_portal', fallbackPreview: true });
  }
}

export const crazyGames = new CrazyGamesBridge();
