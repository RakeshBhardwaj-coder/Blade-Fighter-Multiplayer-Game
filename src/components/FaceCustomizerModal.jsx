import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Eye,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Smile,
  Sparkles,
  Upload,
  User,
  X,
} from 'lucide-react';
import {
  DEFAULT_CUSTOM_FACE_CONFIG,
  EYE_SHEET_SPEC,
  FACE_SHAPES_META,
  FACE_SHEET_SPEC,
  FACE_TINT_OPTIONS,
  MOUTH_SHEET_SPEC,
  composeCustomFaceCanvas,
  detectCanvasColorTheme,
  importCustomSpriteSheet,
  loadAllCustomizerSheets,
  resetCustomSpriteSheet,
  setCachedCustomFaceTheme,
} from '../systems/FaceCustomizer.js';

export default function FaceCustomizerModal({ profile, onLivePreviewChange, onSaveCustomFace, onClose }) {
  const [draft, setDraft] = useState(() => ({
    ...DEFAULT_CUSTOM_FACE_CONFIG,
    ...(profile?.customFace || {}),
  }));
  const [activeTab, setActiveTab] = useState('faces'); // 'faces' | 'eyes' | 'mouths'
  const [sheets, setSheets] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sheetBusy, setSheetBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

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

  useEffect(() => {
    if (previewDataUrl) {
      onLivePreviewChange?.(previewDataUrl, previewResult.detectedTheme);
    }
  }, [previewDataUrl, previewResult.detectedTheme, onLivePreviewChange]);

  const activeSpec =
    activeTab === 'eyes' ? EYE_SHEET_SPEC : activeTab === 'mouths' ? MOUTH_SHEET_SPEC : FACE_SHEET_SPEC;
  const activeSheet = sheets?.[activeTab];

  const handleUploadSheet = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSheetBusy(true);
    setStatusMsg('');
    try {
      const updated = await importCustomSpriteSheet(file, activeSpec);
      setSheets((prev) => ({ ...(prev || {}), [activeSpec.key]: updated }));
      setStatusMsg(`Imported & transparentized (${activeSpec.width}×${activeSpec.height})`);
    } catch {
      setStatusMsg('Could not process that image file.');
    } finally {
      setSheetBusy(false);
    }
  };

  const handleResetSheet = async () => {
    setSheetBusy(true);
    setStatusMsg('');
    try {
      const restored = await resetCustomSpriteSheet(activeSpec);
      setSheets((prev) => ({ ...(prev || {}), [activeSpec.key]: restored }));
      setStatusMsg(`Restored built-in ${activeSpec.label}`);
    } finally {
      setSheetBusy(false);
    }
  };

  const handleDownloadTransparentPng = () => {
    if (!activeSheet?.canvas) return;
    const url = activeSheet.canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = activeSpec.downloadName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleRandomize = () => {
    setDraft((prev) => ({
      ...prev,
      enabled: true,
      faceIndex: Math.floor(Math.random() * FACE_SHEET_SPEC.count),
      eyeIndex: Math.floor(Math.random() * EYE_SHEET_SPEC.count),
      mouthIndex: Math.floor(Math.random() * MOUTH_SHEET_SPEC.count),
    }));
  };

  const handleSaveAndEquip = (enableFace = true) => {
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

  const faceMeta = FACE_SHAPES_META[draft.faceIndex] || { name: `Face #${draft.faceIndex + 1}` };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5 [@media(max-height:520px)]:p-2">
      <div className="w-full max-w-4xl max-h-[92dvh] bg-[#111826] border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 sm:py-3.5 [@media(max-height:520px)]:py-2 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400 shrink-0">
              <Smile className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white leading-tight truncate">
                Custom Face Studio
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                Face Base (1536×1024) · Eyes (702×468) · Mouth (483×322)
              </p>
            </div>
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto custom-scroll p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 sm:gap-5">
            {/* Left Column: Live Composite Preview & Sliders */}
            <div className="md:col-span-5 flex flex-col gap-3.5">
              <div className="bg-[#0B0F17] border border-slate-800 rounded-2xl p-4 flex flex-col items-center gap-3">
                {/* Checkered transparent preview canvas */}
                <div
                  className="relative w-40 h-40 rounded-2xl border border-slate-700/80 flex items-center justify-center overflow-hidden shadow-inner"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #161F30 25%, transparent 25%), linear-gradient(-45deg, #161F30 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #161F30 75%), linear-gradient(-45deg, transparent 75%, #161F30 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                    backgroundColor: '#0E1420',
                  }}
                >
                  {loading ? (
                    <div className="text-xs text-slate-400 animate-pulse">Loading sheets...</div>
                  ) : previewDataUrl ? (
                    <img
                      src={previewDataUrl}
                      alt="Custom Face Preview"
                      className="w-36 h-36 object-contain drop-shadow-[0_6px_12px_rgba(0,0,0,0.6)]"
                    />
                  ) : null}
                </div>

                <div className="text-center">
                  <div className="text-sm font-display font-bold text-white">{faceMeta.name}</div>
                  <div className="text-[11px] text-slate-400 font-mono-num">
                    Base #{draft.faceIndex + 1} · Eyes #{draft.eyeIndex + 1} · Mouth #{draft.mouthIndex + 1}
                  </div>
                </div>

                {/* Quick Randomize & Toggle */}
                <div className="w-full flex gap-2">
                  <button
                    type="button"
                    onClick={handleRandomize}
                    className="flex-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                  >
                    <Shuffle className="w-3.5 h-3.5 text-orange-400" />
                    <span>Random</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        eyeScale: 1,
                        eyeY: 0,
                        mouthScale: 1,
                        mouthY: 0,
                        faceTint: 'none',
                      }))
                    }
                    className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                    title="Reset Adjustments"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                </div>
              </div>

              {/* Face Color Tint */}
              <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Face Base Color Tint
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FACE_TINT_OPTIONS.map((t) => {
                    const active = (draft.faceTint || 'none') === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, faceTint: t.id }))}
                        className={`px-2 py-1 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center gap-1.5 transition ${
                          active
                            ? 'bg-orange-500/20 border-orange-500 text-white'
                            : 'bg-[#0B0F17] border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full border border-white/25"
                          style={{
                            background:
                              t.hex ||
                              'conic-gradient(from 0deg, #fff, #f97316, #22c55e, #38bdf8, #a855f7, #fff)',
                          }}
                        />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Eye & Mouth Placement Sliders */}
              <div className="bg-[#151D2D] border border-slate-800 rounded-xl p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-semibold w-24">Eye Size</span>
                  <input
                    type="range"
                    min="0.65"
                    max="1.35"
                    step="0.05"
                    value={draft.eyeScale ?? 1}
                    onChange={(e) => setDraft((p) => ({ ...p, eyeScale: Number(e.target.value) }))}
                    className="flex-1 accent-orange-500"
                  />
                  <span className="w-10 text-right font-mono-num text-slate-400">
                    {(draft.eyeScale ?? 1).toFixed(2)}x
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-semibold w-24">Eye Height</span>
                  <input
                    type="range"
                    min="-0.14"
                    max="0.14"
                    step="0.01"
                    value={draft.eyeY ?? 0}
                    onChange={(e) => setDraft((p) => ({ ...p, eyeY: Number(e.target.value) }))}
                    className="flex-1 accent-orange-500"
                  />
                  <span className="w-10 text-right font-mono-num text-slate-400">
                    {Math.round((draft.eyeY ?? 0) * 100)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-semibold w-24">Mouth Size</span>
                  <input
                    type="range"
                    min="0.65"
                    max="1.4"
                    step="0.05"
                    value={draft.mouthScale ?? 1}
                    onChange={(e) => setDraft((p) => ({ ...p, mouthScale: Number(e.target.value) }))}
                    className="flex-1 accent-orange-500"
                  />
                  <span className="w-10 text-right font-mono-num text-slate-400">
                    {(draft.mouthScale ?? 1).toFixed(2)}x
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-300 font-semibold w-24">Mouth Height</span>
                  <input
                    type="range"
                    min="-0.14"
                    max="0.14"
                    step="0.01"
                    value={draft.mouthY ?? 0}
                    onChange={(e) => setDraft((p) => ({ ...p, mouthY: Number(e.target.value) }))}
                    className="flex-1 accent-orange-500"
                  />
                  <span className="w-10 text-right font-mono-num text-slate-400">
                    {Math.round((draft.mouthY ?? 0) * 100)}
                  </span>
                </div>
              </div>

              {/* Save / Disable CTA */}
              <div className="flex gap-2">
                {profile?.customFace?.enabled && (
                  <button
                    type="button"
                    onClick={() => handleSaveAndEquip(false)}
                    className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer transition"
                  >
                    Use Warrior
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleSaveAndEquip(true)}
                  disabled={loading}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-orange-500 to-red-600 hover:brightness-110 text-white font-display font-bold text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-50"
                >
                  <Check className="w-4 h-4" />
                  <span>Equip Custom Face</span>
                </button>
              </div>
            </div>

            {/* Right Column: Sprite Sheet Picker Tabs + Import/Export */}
            <div className="md:col-span-7 flex flex-col gap-3">
              {/* Layer Tabs */}
              <div className="flex gap-1.5 p-1 bg-[#0B0F17] rounded-xl border border-slate-800">
                {[
                  { id: 'faces', label: `Face Base (${FACE_SHEET_SPEC.count})`, icon: User },
                  { id: 'eyes', label: `Eyes (${EYE_SHEET_SPEC.count})`, icon: Eye },
                  { id: 'mouths', label: `Mouth (${MOUTH_SHEET_SPEC.count})`, icon: Smile },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(t.id);
                        setStatusMsg('');
                      }}
                      className={`flex-1 py-2 px-2.5 rounded-lg text-xs font-bold cursor-pointer transition flex items-center justify-center gap-1.5 ${
                        activeTab === t.id
                          ? 'bg-orange-500 text-white shadow'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Sprite Sheet Spec & Upload/Download Bar */}
              <div className="bg-[#151D2D] border border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>
                    Sheet: <strong className="text-white font-mono-num">{activeSpec.width}×{activeSpec.height}px</strong> ({activeSpec.cols}×{activeSpec.rows} transparent)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <label className="px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition">
                    <Upload className="w-3 h-3" />
                    <span>{sheetBusy ? 'Processing...' : 'Load Your Sheet'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={handleUploadSheet}
                      disabled={sheetBusy}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleDownloadTransparentPng}
                    disabled={!activeSheet}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition disabled:opacity-40"
                    title={`Download transparent ${activeSpec.width}x${activeSpec.height} PNG`}
                  >
                    <Download className="w-3 h-3" />
                    <span>PNG</span>
                  </button>
                  {activeSheet?.isCustom && (
                    <button
                      type="button"
                      onClick={handleResetSheet}
                      disabled={sheetBusy}
                      className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      title="Restore default built-in sprite sheet"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>

              {statusMsg && (
                <div className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold">
                  {statusMsg}
                </div>
              )}

              {/* Sliced Cell Grid */}
              <div className="bg-[#0B0F17] border border-slate-800 rounded-xl p-2.5 max-h-[420px] overflow-y-auto custom-scroll">
                {loading || !activeSheet ? (
                  <div className="py-16 text-center text-xs text-slate-400">
                    Slicing transparent sprite sheet cells...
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

                      return (
                        <button
                          key={cell.index}
                          type="button"
                          onClick={() => {
                            if (activeTab === 'faces') {
                              setDraft((p) => ({ ...p, enabled: true, faceIndex: cell.index }));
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
                          title={
                            activeTab === 'faces'
                              ? FACE_SHAPES_META[cell.index]?.name || `Face ${cell.index + 1}`
                              : `#${cell.index + 1}`
                          }
                        >
                          <img
                            src={cell.dataUrl}
                            alt={`Cell ${cell.index + 1}`}
                            className="w-full h-full object-contain pointer-events-none"
                          />
                          <span className="absolute bottom-0.5 right-1 text-[9px] font-mono-num text-slate-500">
                            {cell.index + 1}
                          </span>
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
