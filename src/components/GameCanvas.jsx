import { memo, useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { ArenaScene } from '../scenes/ArenaScene.js';

const GameCanvas = memo(function GameCanvas({
  mode,
  mapId,
  localSimRef,
  boostRef,
  colorThemeRef,
  customFaceEnabled = true,
  reducedParticles,
  orientationPref,
  isDemo = false,
  onHudUpdate,
  onPlayerKilled,
  onKillFeed,
  onKillConfirm,
  onBanner,
  onTogglePause,
  onSceneReady,
}) {
  const containerRef = useRef(null);
  const gameRef = useRef(null);
  const sceneRef = useRef(null);
  const mapIdRef = useRef(mapId);
  mapIdRef.current = mapId;
  const customFaceEnabledRef = useRef(customFaceEnabled);
  customFaceEnabledRef.current = customFaceEnabled;

  const callbacksRef = useRef({
    onHudUpdate,
    onPlayerKilled,
    onKillFeed,
    onKillConfirm,
    onBanner,
    onTogglePause,
    onSceneReady,
  });

  callbacksRef.current = {
    onHudUpdate,
    onPlayerKilled,
    onKillFeed,
    onKillConfirm,
    onBanner,
    onTogglePause,
    onSceneReady,
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const bridge = {
      getMapId: () => mapIdRef.current,
      getMode: () => mode,
      isDemo: () => Boolean(isDemo),
      isCustomFaceEnabled: () => Boolean(customFaceEnabledRef.current),
      getLocalSim: () => localSimRef.current,
      getBoost: () => Boolean(boostRef?.current),
      getColorTheme: () => colorThemeRef?.current || '',
      isReducedParticles: () => reducedParticles,
      attachScene: (scene) => {
        sceneRef.current = scene;
        scene?.setMap?.(mapIdRef.current);
        callbacksRef.current.onSceneReady?.(scene);
      },
      onHudUpdate: (hud) => callbacksRef.current.onHudUpdate?.(hud),
      onKillFeed: (item) => callbacksRef.current.onKillFeed?.(item),
      onKillConfirm: (item) => callbacksRef.current.onKillConfirm?.(item),
      onBanner: (text) => callbacksRef.current.onBanner?.(text),
      onTogglePause: () => callbacksRef.current.onTogglePause?.(),
    };

    const config = {
      type: Phaser.AUTO,
      parent: containerRef.current,
      width: containerRef.current.clientWidth || window.innerWidth,
      height: containerRef.current.clientHeight || window.innerHeight,
      backgroundColor: '#0B0F17',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
      },
      fps: {
        target: 60,
        smoothStep: true,
      },
      render: {
        antialias: true,
        pixelArt: false,
        roundPixels: false,
        powerPreference: 'high-performance',
        batchSize: 4096,
      },
      scene: [],
    };

    const game = new Phaser.Game(config);
    gameRef.current = game;
    game.registry.set('bridge', bridge);
    game.scene.add('ArenaScene', ArenaScene, true, { bridge });

    const syncCanvasSize = () => {
      const el = containerRef.current;
      if (!el || !gameRef.current?.scale) return;
      const w = Math.max(1, el.clientWidth || window.innerWidth);
      const h = Math.max(1, el.clientHeight || window.innerHeight);
      try {
        gameRef.current.scale.resize(w, h);
      } catch {}
    };

    let ro = null;
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      ro = new ResizeObserver(syncCanvasSize);
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', syncCanvasSize);
    window.addEventListener('orientationchange', syncCanvasSize);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', syncCanvasSize);
      window.removeEventListener('orientationchange', syncCanvasSize);
      sceneRef.current = null;
      try {
        game.destroy(true);
      } catch {}
      gameRef.current = null;
    };
  }, [mode, isDemo, localSimRef, reducedParticles]);

  useEffect(() => {
    sceneRef.current?.setMap?.(mapId);
  }, [mapId]);

  const aspectClass =
    orientationPref === 'portrait'
      ? 'max-w-[460px] mx-auto border-x border-slate-800/80'
      : 'w-full';

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`relative z-0 isolate h-full ${aspectClass} bg-[#0B0F17] overflow-hidden select-none`}
    >
      <div ref={containerRef} className="w-full h-full touch-none" />
    </div>
  );
});

export default GameCanvas;
