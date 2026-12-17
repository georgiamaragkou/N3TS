import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  Glasses,
  Home,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SkipForward,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getSolidMeta, getTotalNetCount, NETS_BY_SOLID, SOLIDS_CATALOG } from './geometry/solidsCatalog';
import { AppSnapshot } from './geometry/types';
import { SceneController } from './xr/SceneController';

const INITIAL_SNAPSHOT: AppSnapshot = {
  screen: 'menu',
  activeSolidId: null,
  activeNetIndex: null,
  step: 'select',
  prediction: null,
  foldProgress: 0,
  isAutoPlaying: false,
  isAutoRotating: false,
  scaleFactor: 1,
  xrMode: 'inline',
  xrSupport: { ar: false, vr: false },
  xrStatusNotice: null,
  progress: {},
  soundMuted: false,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<SceneController | null>(null);
  const [snap, setSnap] = useState<AppSnapshot>(INITIAL_SNAPSHOT);
  const [dockCollapsed, setDockCollapsed] = useState(false);

  useEffect(() => {
    if (!mountRef.current) return;
    const ctrl = new SceneController(mountRef.current, (next) => {
      setSnap(next);
    });
    controllerRef.current = ctrl;
    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  const totalNets = getTotalNetCount();
  const completedCount = Object.values(snap.progress).filter((r) => r.completed).length;
  const activeSolid = snap.activeSolidId ? getSolidMeta(snap.activeSolidId) : null;
  const activeNet =
    snap.activeSolidId !== null && snap.activeNetIndex !== null
      ? NETS_BY_SOLID[snap.activeSolidId][snap.activeNetIndex]
      : null;

  const predictionMatched =
    activeNet !== null &&
    ((snap.prediction === 'valid' && activeNet.isValid) ||
      (snap.prediction === 'invalid' && !activeNet.isValid));

  const isInXR = snap.xrMode !== 'inline';

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#edf4fa] text-slate-900 select-none">
      {/* Isolated WebGL / WebXR Viewport */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Τρισδιάστατη σκηνή αναπτυγμάτων στερεών"
      />

      {/* Minimal Top Bar (hidden during immersive XR) */}
      {!isInXR && (
        <header className="pointer-events-none fixed top-0 inset-x-0 z-20 flex items-center justify-between gap-4 px-5 py-3">
          {/* Zone 1: Brand Title & Clean Unboxed Progress Metadata */}
          <div className="pointer-events-auto flex items-center gap-3 bg-white/95 border border-slate-200 rounded-xl px-4 py-2 shadow-sm">
            <h1 className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
              Αναπτύγματα Στερεών
            </h1>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="text-xs sm:text-sm font-semibold text-slate-600 tabular-nums whitespace-nowrap shrink-0">
              Πρόοδος: {completedCount}/{totalNets}
            </span>
          </div>

          {/* Zone 2: WebXR Mode Entry & Audio Mute */}
          <div className="pointer-events-auto flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => controllerRef.current?.toggleXRMode('immersive-ar')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white/95 border border-slate-200 text-slate-800 hover:bg-blue-50 hover:border-blue-300 transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              title="Μικτή Πραγματικότητα (Quest 3 AR Passthrough)"
            >
              <Eye className="w-4 h-4 text-blue-600" />
              <span>AR Θρανίο</span>
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.toggleXRMode('immersive-vr')}
              className="flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-white/95 border border-slate-200 text-slate-800 hover:bg-blue-50 hover:border-blue-300 transition-colors shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
              title="Εικονική Τάξη (Quest 3 VR)"
            >
              <Glasses className="w-4 h-4 text-indigo-600" />
              <span>VR Τάξη</span>
            </button>
            <button
              type="button"
              onClick={() => controllerRef.current?.toggleMute()}
              className="p-2 rounded-xl bg-white/95 border border-slate-200 text-slate-700 hover:bg-slate-100 transition-colors shadow-sm cursor-pointer"
              aria-label={snap.soundMuted ? 'Ενεργοποίηση ήχου' : 'Σίγαση ήχου'}
            >
              {snap.soundMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>
      )}

      {/* Non-blocking XR notice banner */}
      {snap.xrStatusNotice && !isInXR && (
        <div className="fixed top-16 right-5 z-30 max-w-sm bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-md flex items-start justify-between gap-3">
          <p className="text-xs sm:text-sm text-slate-700 leading-snug">{snap.xrStatusNotice}</p>
          <button
            type="button"
            onClick={() => controllerRef.current?.clearXRNotice()}
            className="text-xs font-bold text-slate-500 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Ergonomic Collapsible Bottom Dock (Zero center viewport occlusion) */}
      {!isInXR && (
        <div
          className={`fixed bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(920px,95vw)] transition-transform duration-200 ease-out ${
            dockCollapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
          }`}
        >
          {/* Collapse / Expand Handle */}
          <div className="flex justify-center mb-1">
            <button
              type="button"
              onClick={() => setDockCollapsed((c) => !c)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-t-lg bg-white/95 border border-b-0 border-slate-200 text-xs font-semibold text-slate-600 hover:text-slate-900 shadow-sm cursor-pointer"
            >
              {dockCollapsed ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Εμφάνιση Χειριστηρίων</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Απόκρυψη Χειριστηρίων</span>
                </>
              )}
            </button>
          </div>

          <div className="bg-white/95 border border-slate-200 rounded-2xl shadow-lg px-4 py-3">
            {snap.screen === 'menu' ? (
              /* Main Menu Quick Solid Strip (mirrors the floating 3D Spatial Menu for quick keyboard/touch access) */
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    Πάτησε ένα στερεό στη 3D οθόνη ή διάλεξε από κάτω:
                  </span>
                  <span className="hidden sm:inline text-slate-500">
                    Σύρε με το ποντίκι για περιστροφή · Ροδέλα για ζουμ
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {SOLIDS_CATALOG.map((solid) => {
                    const done = NETS_BY_SOLID[solid.id].filter(
                      (n) => snap.progress[n.id]?.completed
                    ).length;
                    return (
                      <button
                        key={solid.id}
                        type="button"
                        onClick={() => controllerRef.current?.selectSolid(solid.id)}
                        title={solid.name}
                        className="flex flex-col items-center justify-center px-2.5 py-2 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50 hover:border-blue-300 transition-colors text-center cursor-pointer"
                      >
                        <span className="font-display text-xs font-semibold text-slate-900 leading-tight">
                          {solid.shortName}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 tabular-nums mt-0.5">
                          {done}/4
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              /* Explore Mode Unified Control Dock */
              <div className="flex flex-col gap-2.5">
                {/* Top Row: Solid + 4 Net Tabs + Feedback Status */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                      {activeSolid?.name}
                    </span>
                    <span aria-hidden="true" className="text-slate-300">
                      /
                    </span>
                    <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
                      {snap.activeSolidId &&
                        NETS_BY_SOLID[snap.activeSolidId].map((net) => {
                          const isSelected = snap.activeNetIndex === net.index;
                          const isDone = Boolean(snap.progress[net.id]?.completed);
                          return (
                            <button
                              key={net.id}
                              type="button"
                              onClick={() => controllerRef.current?.selectNet(net.index)}
                              className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                isSelected
                                  ? 'bg-white text-blue-700 shadow-sm'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {net.label}
                              {isDone ? (net.isValid ? ' ✓' : ' ✕') : ''}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  {/* Step / Feedback Line */}
                  {snap.step === 'feedback' && activeNet ? (
                    <div
                      className={`text-xs sm:text-sm font-bold ${
                        activeNet.isValid ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {activeNet.isValid
                        ? '✓ Μπράβο! Έκλεισε σωστά!'
                        : '✕ Δεν έκλεισε! Γύρισε γύρω-γύρω για να δεις γιατί.'}{' '}
                      <span className="font-medium text-slate-600">
                        {predictionMatched
                          ? '(Σωστή πρόβλεψη!)'
                          : '(Δες τι έγινε στη δίπλωση!)'}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs font-medium text-slate-600">
                      {snap.step === 'predict'
                        ? 'Βήμα 1: Κάνε πρόβλεψη πριν διπλώσεις!'
                        : 'Βήμα 2: Δίπλωσε από 0% έως 100% και παρατήρησε!'}
                    </span>
                  )}
                </div>

                {/* Middle Row: Predict Buttons OR Fold Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {snap.step === 'predict' ? (
                    <div className="flex flex-wrap items-center gap-2.5 flex-1">
                      <button
                        type="button"
                        onClick={() => controllerRef.current?.makePrediction('valid')}
                        className="flex-1 min-w-[180px] px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display text-sm font-semibold transition-colors shadow-sm whitespace-nowrap cursor-pointer"
                      >
                        ✓ Φτιάχνει το στερεό
                      </button>
                      <button
                        type="button"
                        onClick={() => controllerRef.current?.makePrediction('invalid')}
                        className="flex-1 min-w-[180px] px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-display text-sm font-semibold transition-colors shadow-sm whitespace-nowrap cursor-pointer"
                      >
                        ✕ Δεν το φτιάχνει
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5 flex-1">
                      <button
                        type="button"
                        onClick={() => controllerRef.current?.toggleAutoFold()}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {snap.isAutoPlaying ? (
                          <>
                            <Pause className="w-4 h-4" />
                            <span>Παύση</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-4 h-4" />
                            <span>Αυτόματη Αργή Δίπλωση</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => controllerRef.current?.replayAutoFold()}
                        className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        <span>Επανάληψη</span>
                      </button>

                      {/* Manual Fold Slider */}
                      <label className="flex items-center gap-2.5 flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                          Δίπλωσε μόνος σου
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={Math.round(snap.foldProgress * 100)}
                          onChange={(e) =>
                            controllerRef.current?.setManualFold(Number(e.target.value) / 100)
                          }
                          className="fold-slider flex-1"
                          aria-label="Δίπλωσε μόνος σου"
                        />
                        <span className="text-xs font-bold text-blue-700 tabular-nums w-9 text-right">
                          {Math.round(snap.foldProgress * 100)}%
                        </span>
                      </label>
                    </div>
                  )}
                </div>

                {/* Bottom Row: Spatial Tools Strip (always accessible) */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => controllerRef.current?.adjustScale(0.15)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Μεγέθυνση (+)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => controllerRef.current?.adjustScale(-0.15)}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                      <span>Σμίκρυνση (−)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => controllerRef.current?.toggleAutoRotate()}
                      className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        snap.isAutoRotating
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
                      }`}
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                      <span>Περιστροφή</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => controllerRef.current?.resetViewAndFold()}
                      className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Επαναφορά</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => controllerRef.current?.nextNet()}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Επόμενο Ανάπτυγμα</span>
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => controllerRef.current?.goToMainMenu()}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>Αρχικό Μενού</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
