import { memo, useEffect, useRef } from 'react';
import Phaser from 'phaser';
import { ArenaScene } from '../scenes/ArenaScene.js';

const GameCanvas = memo(function GameCanvas({
  mode,
  mapId,
  localSimRef,
  boostRef,
  colorThemeRef,
  reducedParticles,
  orientationPref,
  isDemo = false,
  onHudUpdate,
  onTutorialUpdate,
  onPlayerKilled,
  onKillFeed,
  onKillConfirm,
  onBanner,
  onTogglePause,
  onSceneReady,
}) {
  const containerRef = useRef(null);
  const gameRef = useRef(null);
  const callbacksRef = useRef({
    onHudUpdate,
    onTutorialUpdate,
    onPlayerKilled,
    onKillFeed,
    onKillConfirm,
    onBanner,
    onTogglePause,
    onSceneReady,
  });

  callbacksRef.current = {
    onHudUpdate,
    onTutorialUpdate,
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
      getMapId: () => mapId,
      getMode: () => mode,
      isDemo: () => Boolean(isDemo),
      getLocalSim: () => localSimRef.current,
      getBoost: () => Boolean(boostRef?.current),
      getColorTheme: () => colorThemeRef?.current || '',
      isReducedParticles: () => reducedParticles,
      attachScene: (scene) => callbacksRef.current.onSceneReady?.(scene),
      onHudUpdate: (hud) => callbacksRef.current.onHudUpdate?.(hud),
      onTutorialUpdate: (tut) => callbacksRef.current.onTutorialUpdate?.(tut),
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

    return () => {
      try {
        game.destroy(true);
      } catch {}
      gameRef.current = null;
    };
  }, [mapId, mode, localSimRef, reducedParticles]);

  const aspectClass =
    orientationPref === 'portrait'
      ? 'max-w-[460px] mx-auto border-x border-slate-800/80'
      : 'w-full';

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className={`relative h-full ${aspectClass} bg-[#0B0F17] overflow-hidden select-none`}
    >
      <div ref={containerRef} className="w-full h-full touch-none" />
    </div>
  );
});

export default GameCanvas;
