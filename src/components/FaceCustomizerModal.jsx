import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Coins,
  Eye,
  Lock,
  RotateCcw,
  Shuffle,
  Smile,
  Tv,
  User,
  X,
} from 'lucide-react';
import {
  DEFAULT_CUSTOM_FACE_CONFIG,
  EYE_SHEET_SPEC,
  FACE_SHEET_SPEC,
  FACE_TINT_OPTIONS,
  MOUTH_SHEET_SPEC,
  RANDOM_FACE_COIN_COST,
  STARTER_UNLOCKED_FACES,
  composeCustomFaceCanvas,
  detectCanvasColorTheme,
  getFaceUnlockMeta,
  loadAllCustomizerSheets,
  setCachedCustomFaceTheme,
} from '../systems/FaceCustomizer.js';

export default function FaceCustomizerModal({
  profile,
  hasAdblock = false,
  adNotice = '',
  onLivePreviewChange,
  onUnlockFaceWithCoins,
  onUnlockFaceWithAd,
  onRandomFaceWithCoins,
  onRandomFaceWithAd,
  onSaveCustomFace,
  onClose,
}) {
  const unlockedFaces = useMemo(
    () => Array.from(new Set([...STARTER_UNLOCKED_FACES, ...(profile?.unlockedFaces || [])])),
    [profile?.unlockedFaces]
  );

  const [draft, setDraft] = useState(() => {
    const saved = { ...DEFAULT_CUSTOM_FACE_CONFIG, ...(profile?.customFace || {}) };
    if (!unlockedFaces.includes(saved.faceIndex)) {
      saved.faceIndex = STARTER_UNLOCKED_FACES[0];
    }
    return saved;
  });
  const [activeTab, setActiveTab] = useState('faces'); // 'faces' | 'eyes' | 'mouths'
  const [sheets, setSheets] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    loadAllCustomizerSheets()
      .then((loaded) => {
        if (!mounted) return;
        setSheets(loaded);
        setLoading(false);
      })
      .catch(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const previewResult = useMemo(() => {
    if (!sheets) return { dataUrl: null, detectedTheme: '' };
    const canvas = composeCustomFaceCanvas(sheets, draft, 160);
    const explicitTint = draft.faceTint && draft.faceTint !== 'none' ? draft.faceTint : '';
    const detectedTheme = explicitTint === 'gold' ? 'yellow' : explicitTint || detectCanvasColorTheme(canvas);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      detectedTheme,
    };
  }, [sheets, draft]);
  const previewDataUrl = previewResult.dataUrl;

  const isCurrentFaceUnlocked = unlockedFaces.includes(draft.faceIndex);
  const currentFaceMeta = getFaceUnlockMeta(draft.faceIndex);
  const adProgress = profile?.adProgress || {};
  const adsNeeded = Math.max(1, currentFaceMeta.unlockAds || 1);
  const adsWatched = Number(adProgress[`face_${draft.faceIndex}`] || 0);

  useEffect(() => {
    if (previewDataUrl && isCurrentFaceUnlocked) {
      onLivePreviewChange?.(previewDataUrl, previewResult.detectedTheme);
    }
  }, [previewDataUrl, previewResult.detectedTheme, isCurrentFaceUnlocked, onLivePreviewChange]);

  const activeSheet = sheets?.[activeTab];

  const rollRandomDraft = () => ({
    faceIndex: Math.floor(Math.random() * FACE_SHEET_SPEC.count),
    eyeIndex: Math.floor(Math.random() * EYE_SHEET_SPEC.count),
    mouthIndex: Math.floor(Math.random() * MOUTH_SHEET_SPEC.count),
  });

  const handleRandomCoins = () => {
    if ((profile?.coins || 0) < RANDOM_FACE_COIN_COST) return;
    const roll = rollRandomDraft();
    onRandomFaceWithCoins?.(roll.faceIndex, RANDOM_FACE_COIN_COST);
    setDraft((prev) => ({
      ...prev,
      enabled: true,
      ...roll,
    }));
  };

  const handleRandomAd = () => {
    if (hasAdblock) return;
    const roll = rollRandomDraft();
    onRandomFaceWithAd?.(roll.faceIndex, () => {
      setDraft((prev) => ({
        ...prev,
        enabled: true,
        ...roll,
      }));
    });
  };

  const handleSaveAndEquip = (enableFace = true) => {
    if (enableFace && !isCurrentFaceUnlocked) return;
    const detectedTheme = enableFace ? previewResult.detectedTheme || '' : '';
    if (enableFace) {
      setCachedCustomFaceTheme(detectedTheme);
    } else {
      setCachedCustomFaceTheme('');
    }
    const nextCfg = { ...draft, enabled: enableFace, detectedTheme };
    onSaveCustomFace(nextCfg, previewDataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 [@media(max-height:520px)]:p-2">
      <div className="w-full max-w-4xl max-h-[92dvh] bg-[#111826] border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Clean Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 [@media(max-height:520px)]:py-2 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
              <Smile className="w-5 h-5" />
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight">
              Face
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="px-2.5 py-1 rounded-lg bg-[#161F30] border border-slate-800 flex items-center gap-1.5 text-xs font-mono-num font-bold text-amber-400">
              <Coins className="w-3.5 h-3.5" />
              <span>{Number(profile?.coins || 0).toLocaleString()}</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-9 h-9 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer transition shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5">
          {(hasAdblock || adNotice) && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/40 text-xs text-amber-200 flex items-center gap-2">
              <Tv className="w-4 h-4 shrink-0" />
              <span>{hasAdblock ? 'AdBlocker ON' : adNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
            {/* Left Column: Preview, Random Unlock, Color Swatches, Simple Eye Size, Equip/Unlock */}
            <div className="md:col-span-5 flex flex-col gap-3">
              <div className="bg-[#0B0F17] border border-slate-800 rounded-2xl p-4 flex flex-col items-center gap-3.5">
                {/* Checkered transparent preview canvas */}
                <div
                  className="relative w-36 h-36 rounded-2xl border border-slate-700/80 flex items-center justify-center overflow-hidden shadow-inner"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #161F30 25%, transparent 25%), linear-gradient(-45deg, #161F30 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #161F30 75%), linear-gradient(-45deg, transparent 75%, #161F30 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                    backgroundColor: '#0E1420',
                  }}
                >
                  {loading ? (
                    <div className="w-6 h-6 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
                  ) : previewDataUrl ? (
                    <img
                      src={previewDataUrl}
                      alt="Face Preview"
                      className="w-32 h-32 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)]"
                    />
                  ) : null}
                  {!isCurrentFaceUnlocked && (
                    <span className="absolute top-2 right-2 w-7 h-7 rounded-lg bg-black/75 border border-amber-400/50 flex items-center justify-center text-amber-400">
                      <Lock className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>

                {/* Random Roll (Paid with Coins or Rewarded Ad) */}
                <div className="w-full flex gap-2">
                  <button
                    type="button"
                    onClick={handleRandomCoins}
                    disabled={(profile?.coins || 0) < RANDOM_FACE_COIN_COST || loading}
                    aria-label="Random Face with Coins"
                    className="flex-1 py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 disabled:opacity-40 text-amber-300 text-xs font-mono-num font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-orange-400" />
                    <Coins className="w-3.5 h-3.5" />
                    <span>{RANDOM_FACE_COIN_COST}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRandomAd}
                    disabled={hasAdblock || loading}
                    aria-label="Random Face with Ad"
                    className="py-2 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 disabled:opacity-40 disabled:cursor-not-allowed text-sky-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <Tv className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Pure Circular Color Swatches (Slash icon for Original, no text labels) */}
              <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-center gap-2">
                {FACE_TINT_OPTIONS.map((t) => {
                  const active = (draft.faceTint || 'none') === t.id;
                  const isOriginal = t.id === 'none';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, faceTint: t.id }))}
                      aria-label={t.label}
                      className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition ${
                        active
                          ? 'ring-2 ring-orange-400 ring-offset-2 ring-offset-[#151D2D] scale-110'
                          : 'border border-white/20 hover:scale-105'
                      }`}
                      style={isOriginal ? { backgroundColor: '#0B0F17' } : { backgroundColor: t.hex }}
                    >
                      {isOriginal && <Ban className="w-4 h-4 text-slate-300" />}
                    </button>
                  );
                })}
              </div>

              {/* Simplified Eye Size Slider */}
              <div className="bg-[#151D2D] border border-slate-800 rounded-xl px-3 py-2.5 flex items-center gap-3">
                <Eye className="w-4 h-4 text-orange-400 shrink-0" />
                <input
                  type="range"
                  min="0.65"
                  max="1.35"
                  step="0.05"
                  aria-label="Eye Size"
                  value={draft.eyeScale ?? 1}
                  onChange={(e) => setDraft((p) => ({ ...p, eyeScale: Number(e.target.value) }))}
                  className="flex-1 accent-orange-500 cursor-pointer"
                />
              </div>

              {/* Unlock or Equip CTA */}
              {isCurrentFaceUnlocked ? (
                <div className="flex gap-2">
                  {profile?.customFace?.enabled && (
                    <button
                      type="button"
                      onClick={() => handleSaveAndEquip(false)}
                      aria-label="Reset to Default Warrior"
                      className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center cursor-pointer transition"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSaveAndEquip(true)}
                    disabled={loading}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-display font-bold text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50"
                  >
                    <Check className="w-4 h-4" />
                    <span>Equip</span>
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onUnlockFaceWithCoins?.(draft.faceIndex, currentFaceMeta.unlockCoins)}
                    disabled={(profile?.coins || 0) < currentFaceMeta.unlockCoins}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-sm font-mono-num font-bold disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5 transition"
                  >
                    <Coins className="w-4 h-4 shrink-0" />
                    <span>{currentFaceMeta.unlockCoins}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUnlockFaceWithAd?.(draft.faceIndex, currentFaceMeta)}
                    disabled={hasAdblock}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5 transition"
                  >
                    <Tv className="w-4 h-4 shrink-0" />
                    <span>{hasAdblock ? 'Off' : adsNeeded > 1 ? `${adsWatched}/${adsNeeded}` : 'Ad'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Right Column: Icon Tabs & Pure Visual Sprite Picker (No Upload, No Part Numbers) */}
            <div className="md:col-span-7 flex flex-col gap-3">
              <div className="flex gap-1.5 p-1 bg-[#0B0F17] rounded-xl border border-slate-800">
                {[
                  { id: 'faces', icon: User, aria: 'Faces' },
                  { id: 'eyes', icon: Eye, aria: 'Eyes' },
                  { id: 'mouths', icon: Smile, aria: 'Mouths' },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-label={t.aria}
                      onClick={() => setActiveTab(t.id)}
                      className={`flex-1 py-2.5 px-3 rounded-lg cursor-pointer transition flex items-center justify-center ${
                        activeTab === t.id
                          ? 'bg-orange-500 text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>

              {/* Visual Sprite Grid */}
              <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-2.5 max-h-[430px] overflow-y-auto custom-scroll">
                {loading || !activeSheet ? (
                  <div className="py-16 flex items-center justify-center">
                    <div className="w-7 h-7 rounded-full border-2 border-orange-400 border-t-transparent animate-spin" />
                  </div>
                ) : (
                  <div
                    className={`grid gap-2 ${
                      activeTab === 'faces' ? 'grid-cols-5 sm:grid-cols-7' : 'grid-cols-4 sm:grid-cols-5'
                    }`}
                  >
                    {activeSheet.cells.map((cell) => {
                      const isSelected =
                        (activeTab === 'faces' && draft.faceIndex === cell.index) ||
                        (activeTab === 'eyes' && draft.eyeIndex === cell.index) ||
                        (activeTab === 'mouths' && draft.mouthIndex === cell.index);
                      const isFaceLocked = activeTab === 'faces' && !unlockedFaces.includes(cell.index);
                      const meta = isFaceLocked ? getFaceUnlockMeta(cell.index) : null;

                      return (
                        <button
                          key={cell.index}
                          type="button"
                          onClick={() => {
                            if (activeTab === 'faces') {
                              setDraft((p) => ({
                                ...p,
                                enabled: unlockedFaces.includes(cell.index) ? true : p.enabled,
                                faceIndex: cell.index,
                              }));
                            } else if (activeTab === 'eyes') {
                              setDraft((p) => ({ ...p, enabled: true, eyeIndex: cell.index }));
                            } else {
                              setDraft((p) => ({ ...p, enabled: true, mouthIndex: cell.index }));
                            }
                          }}
                          className={`relative aspect-square rounded-xl p-1.5 border flex items-center justify-center cursor-pointer transition overflow-hidden ${
                            isSelected
                              ? 'bg-[#1D283E] border-orange-500 ring-2 ring-orange-500/40 shadow-lg'
                              : 'bg-[#141B29] border-slate-800 hover:border-slate-600'
                          }`}
                        >
                          <img
                            src={cell.dataUrl}
                            alt=""
                            className={`w-full h-full object-contain pointer-events-none ${
                              isFaceLocked ? 'opacity-65' : ''
                            }`}
                          />
                          {isFaceLocked && (
                            <>
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-md bg-black/75 flex items-center justify-center text-amber-400">
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                              <span className="absolute bottom-0.5 inset-x-0.5 rounded bg-black/75 py-0.5 flex items-center justify-center gap-0.5 text-[9px] font-mono-num font-bold text-amber-300">
                                <Coins className="w-2.5 h-2.5" />
                                {meta?.unlockCoins}
                              </span>
                            </>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
