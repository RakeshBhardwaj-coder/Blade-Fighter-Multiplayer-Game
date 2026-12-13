import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Eye,
  Lock,
  RotateCcw,
  Shuffle,
  Smile,
  Tv,
  User,
  X,
} from 'lucide-react';
import { CoinTreasuryBadge, GoldCoinIcon } from './CoinUI.jsx';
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
      <div className="cartoon-panel animate-cartoon-pop w-full max-w-4xl max-h-[92dvh] rounded-3xl flex flex-col overflow-hidden">
        {/* Clean Cartoon Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 [@media(max-height:520px)]:py-2 border-b-[3px] border-[#101521] bg-[#243354] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="cartoon-btn-sm w-10 h-10 rounded-2xl bg-[#FF8A1E] flex items-center justify-center text-[#FFFDF7] shrink-0">
              <Smile className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#FFFDF7] leading-tight comic-stroke-sm">
              Face
            </h2>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <CoinTreasuryBadge coins={profile?.coins || 0} size="sm" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="cartoon-btn-sm w-10 h-10 rounded-2xl bg-[#34466E] hover:bg-[#415787] text-[#FFFDF7] flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5">
          {(hasAdblock || adNotice) && (
            <div className="cartoon-card !bg-[#4A3012] mb-3 px-3 py-2 rounded-2xl text-xs text-amber-200 font-bold flex items-center gap-2">
              <Tv className="w-4 h-4 shrink-0" />
              <span>{hasAdblock ? 'AdBlocker ON' : adNotice}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
            {/* Left Column: Preview, Random Unlock, Color Swatches, Simple Eye Size, Equip/Unlock */}
            <div className="md:col-span-5 flex flex-col gap-3">
              <div className="cartoon-card rounded-3xl p-4 flex flex-col items-center gap-3.5">
                {/* Checkered transparent preview canvas */}
                <div
                  className="cartoon-well relative w-36 h-36 rounded-3xl flex items-center justify-center overflow-hidden"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #1E2942 25%, transparent 25%), linear-gradient(-45deg, #1E2942 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1E2942 75%), linear-gradient(-45deg, transparent 75%, #1E2942 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                    backgroundColor: '#141C2E',
                  }}
                >
                  {loading ? (
                    <div className="w-6 h-6 rounded-full border-2 border-[#FF8A1E] border-t-transparent animate-spin" />
                  ) : previewDataUrl ? (
                    <img
                      src={previewDataUrl}
                      alt="Face Preview"
                      className="w-32 h-32 object-contain drop-shadow-[0_4px_0_rgba(16,21,33,0.65)]"
                    />
                  ) : null}
                  {!isCurrentFaceUnlocked && (
                    <span className="cartoon-btn-sm absolute top-2 right-2 w-7 h-7 rounded-xl bg-[#141C2E] flex items-center justify-center text-[#FFD426]">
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
                    className="cartoon-btn-sm flex-1 py-2 px-3 rounded-2xl bg-gradient-to-b from-[#FFD426] to-[#F59E0B] disabled:opacity-40 text-[#2E1900] text-xs font-mono-num font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <GoldCoinIcon className="w-4 h-4" />
                    <span>{RANDOM_FACE_COIN_COST}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRandomAd}
                    disabled={hasAdblock || loading}
                    aria-label="Random Face with Ad"
                    className="cartoon-btn-sm py-2 px-3.5 rounded-2xl bg-gradient-to-b from-[#38BDF8] to-[#0284C7] disabled:opacity-40 disabled:cursor-not-allowed text-[#FFFDF7] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <Tv className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Pure Circular Color Swatches (Slash icon for Original, no text labels) */}
              <div className="cartoon-card rounded-2xl p-3 flex flex-wrap items-center justify-center gap-2">
                {FACE_TINT_OPTIONS.map((t) => {
                  const active = (draft.faceTint || 'none') === t.id;
                  const isOriginal = t.id === 'none';
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, faceTint: t.id }))}
                      aria-label={t.label}
                      className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition border-[2.5px] border-[#101521] ${
                        active
                          ? 'ring-2 ring-[#FFD426] ring-offset-2 ring-offset-[#253352] scale-115 shadow-[0_2px_0_#0A0E17]'
                          : 'hover:scale-105'
                      }`}
                      style={isOriginal ? { backgroundColor: '#141C2E' } : { backgroundColor: t.hex }}
                    >
                      {isOriginal && <Ban className="w-4 h-4 text-slate-200" />}
                    </button>
                  );
                })}
              </div>

              {/* Simplified Eye Size Slider */}
              <div className="cartoon-card rounded-2xl px-3.5 py-2.5 flex items-center gap-3">
                <Eye className="w-4 h-4 text-[#FFD426] shrink-0" />
                <input
                  type="range"
                  min="0.65"
                  max="1.35"
                  step="0.05"
                  aria-label="Eye Size"
                  value={draft.eyeScale ?? 1}
                  onChange={(e) => setDraft((p) => ({ ...p, eyeScale: Number(e.target.value) }))}
                  className="flex-1 accent-[#FF8A1E] cursor-pointer"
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
                      className="cartoon-btn-sm px-3.5 py-2.5 rounded-2xl bg-[#34466E] hover:bg-[#415787] text-[#FFFDF7] text-xs font-bold flex items-center justify-center cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleSaveAndEquip(true)}
                    disabled={loading}
                    className="cartoon-btn flex-1 py-2.5 px-4 rounded-2xl bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] text-[#FFFDF7] font-display font-bold text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 comic-stroke-sm"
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
                    className="cartoon-btn-sm flex-1 py-2.5 px-3 rounded-2xl bg-gradient-to-b from-[#FFD426] to-[#F59E0B] text-[#2E1900] text-sm font-mono-num font-black disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <GoldCoinIcon className="w-4 h-4" />
                    <span>{currentFaceMeta.unlockCoins}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUnlockFaceWithAd?.(draft.faceIndex, currentFaceMeta)}
                    disabled={hasAdblock}
                    className="cartoon-btn-sm flex-1 py-2.5 px-3 rounded-2xl bg-gradient-to-b from-[#38BDF8] to-[#0284C7] text-[#FFFDF7] text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <Tv className="w-4 h-4 shrink-0" />
                    <span>{hasAdblock ? 'Off' : adsNeeded > 1 ? `${adsWatched}/${adsNeeded}` : 'Ad'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Right Column: Icon Tabs & Pure Visual Sprite Picker */}
            <div className="md:col-span-7 flex flex-col gap-3">
              <div className="cartoon-well flex gap-1.5 p-1.5 rounded-2xl">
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
                      className={`flex-1 py-2.5 px-3 rounded-xl cursor-pointer transition flex items-center justify-center ${
                        activeTab === t.id
                          ? 'cartoon-btn-sm bg-gradient-to-b from-[#FF8E2B] to-[#EA580C] text-[#FFFDF7]'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>

              {/* Visual Sprite Grid */}
              <div className="cartoon-well rounded-2xl p-2.5 max-h-[430px] overflow-y-auto custom-scroll">
                {loading || !activeSheet ? (
                  <div className="py-16 flex items-center justify-center">
                    <div className="w-7 h-7 rounded-full border-2 border-[#FF8A1E] border-t-transparent animate-spin" />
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
                          className={`relative aspect-square rounded-2xl p-1.5 flex items-center justify-center cursor-pointer transition overflow-hidden border-[2.5px] ${
                            isSelected
                              ? 'bg-[#364973] border-[#FFD426] shadow-[0_3px_0_#0A0E17] scale-105'
                              : 'bg-[#222F4D] border-[#101521] hover:bg-[#2C3D63]'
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
                              <span className="absolute top-1 right-1 w-4 h-4 rounded-md bg-[#101521]/90 flex items-center justify-center text-[#FFD426]">
                                <Lock className="w-2.5 h-2.5" />
                              </span>
                              <span className="absolute bottom-0.5 inset-x-0.5 rounded-md bg-[#101521]/95 border border-[#FFD426]/40 py-0.5 flex items-center justify-center gap-0.5 text-[9px] font-mono-num font-extrabold text-[#FEF08A]">
                                <GoldCoinIcon className="w-3 h-3" />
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
