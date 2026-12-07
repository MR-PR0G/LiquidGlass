import React, { useState, useCallback, useEffect } from 'react';
import { DEFAULT_GLASS_STEPS, computeConfigFromSteps } from './types';
import { HomePage } from './pages/HomePage';
import { SplashScreen } from './components/splash/SplashScreen';
import { InteractiveGlassSandbox } from './components/generator/InteractiveGlassSandbox';

class LiquidGlassErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; errorMsg: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, errorMsg: error?.message || 'Unknown rendering error' };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[LiquidGlass Diagnostic]', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen w-full bg-[#040508] text-zinc-200 flex items-center justify-center p-6 font-mono">
          <div className="max-w-md w-full rounded-2xl border border-white/15 bg-black/80 p-6 space-y-4 shadow-2xl">
            <div className="text-amber-400 text-xs uppercase tracking-widest font-bold">
              Liquid Glass Diagnostic Recovery
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              A rendering error occurred (often caused by restricted WebGL2 context or browser hardware acceleration settings):
            </p>
            <pre className="text-[11px] text-rose-300 bg-black/60 p-3 rounded-lg border border-white/10 overflow-x-auto">
              {this.state.errorMsg}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200 text-xs font-bold transition-all cursor-pointer"
            >
              Reload Studio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function DebugDiagnosticHUD() {
  const [info, setInfo] = useState({ fps: 0, webgl2: false, renderer: 'Checking...', dpr: 1 });

  useEffect(() => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    let renderer = 'Software / Unavailable';
    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      renderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'WebGL2 Active';
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let frames = 0;
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      frames++;
      if (now - last >= 500) {
        const fps = Math.round((frames * 1000) / (now - last));
        setInfo({ fps, webgl2: !!gl, renderer, dpr });
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="fixed bottom-3 right-3 z-[9999] px-3 py-2 rounded-xl bg-black/85 border border-cyan-400/40 text-[10px] font-mono text-zinc-300 space-y-0.5 shadow-xl pointer-events-none">
      <div className="text-cyan-400 font-bold">DEBUG DIAGNOSTICS</div>
      <div>FPS: <span className="text-emerald-400 font-bold">{info.fps}</span> | DPR: {info.dpr}</div>
      <div>WebGL2: <span className={info.webgl2 ? 'text-emerald-400' : 'text-rose-400'}>{info.webgl2 ? 'OK' : 'UNAVAILABLE'}</span></div>
      <div className="max-w-[220px] truncate text-zinc-400" title={info.renderer}>GPU: {info.renderer}</div>
    </div>
  );
}

export function App() {
  const isBypass = typeof window !== 'undefined' && (new URLSearchParams(window.location.search).get('showcase') === 'true' || new URLSearchParams(window.location.search).get('clean') === 'true');
  const isDebug = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === 'true';
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const [splashVisible, setSplashVisible] = useState(!isBypass);
  const [pageLoaded, setPageLoaded] = useState(isBypass);
  const [steps, setSteps] = useState(() => (
    isMobile
      ? { ...DEFAULT_GLASS_STEPS, widthStep: 2, heightStep: 1 }
      : DEFAULT_GLASS_STEPS
  ));
  const config = computeConfigFromSteps(steps);

  const handleChangeSteps = (updates: Partial<typeof DEFAULT_GLASS_STEPS>) => {
    setSteps((prev) => ({ ...prev, ...updates }));
  };

  const handleResetSteps = () => {
    const isNowMobile = typeof window !== 'undefined' && window.innerWidth < 640;
    setSteps(
      isNowMobile
        ? { ...DEFAULT_GLASS_STEPS, widthStep: 2, heightStep: 1 }
        : DEFAULT_GLASS_STEPS
    );
  };

  const handleStartFadeOut = useCallback(() => {
    setPageLoaded(true);
  }, []);

  const handleSplashComplete = useCallback(() => {
    setSplashVisible(false);
    setPageLoaded(true);
  }, []);

  if (isBypass) {
    return (
      <LiquidGlassErrorBoundary>
        <div className="relative min-h-screen w-full bg-[#05060a] overflow-hidden">
          {isDebug && <DebugDiagnosticHUD />}
          <InteractiveGlassSandbox
            config={config}
            onChangeSteps={handleChangeSteps}
            onResetSteps={handleResetSteps}
          />
        </div>
      </LiquidGlassErrorBoundary>
    );
  }

  return (
    <LiquidGlassErrorBoundary>
      <div 
        className="relative min-h-screen w-full bg-[#020204] text-slate-100 overflow-x-hidden selection:bg-cyan-500/30"
        data-theme="dark"
      >
        {isDebug && <DebugDiagnosticHUD />}
        {/* Real Splash Screen with Liquid Glass Logo Motion */}
        {splashVisible && (
          <SplashScreen 
            onStartFadeOut={handleStartFadeOut}
            onComplete={handleSplashComplete} 
          />
        )}

        {/* Main Experience */}
        <HomePage 
          config={config}
          onChangeSteps={handleChangeSteps}
          onResetSteps={handleResetSteps}
          isLoaded={pageLoaded}
        />
      </div>
    </LiquidGlassErrorBoundary>
  );
}

export default App;
