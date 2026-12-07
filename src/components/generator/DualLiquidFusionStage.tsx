import React, { useState, useRef, useId, useEffect } from 'react';
import { SoapBubbleSurface } from '../soap-bubble';
import { computeGlassBoxShadow, ShadowTone } from '../../types';

interface DualLiquidFusionStageProps {
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  config: any;
  shadowTone: ShadowTone;
  isShadowInverted: boolean;
  darkTintRgba: string;
  borderColorRgba: string;
}

/**
 * Computes a smooth, metaball-inspired Young-Laplace capillary meniscus path.
 * Supports full pass-through: if the two capsules overlap (bLeft <= aRight),
 * they coalesce into a single continuous molten glass body and pinch off cleanly
 * as they separate on either side.
 */
function createLiquidFusionPath(
  x1: number,
  x2: number,
  boxW: number,
  boxH: number,
  radius: number,
  threshold: number
): { path: string; isBridged: boolean; bridgeRatio: number; midX: number; dipY: number } {
  const leftX = Math.min(x1, x2);
  const rightX = Math.max(x1, x2);

  const aLeft = leftX - boxW / 2;
  const aRight = leftX + boxW / 2;
  const bLeft = rightX - boxW / 2;
  const bRight = rightX + boxW / 2;

  const gap = Math.max(0, bLeft - aRight);
  const isBridged = gap < threshold;
  const bridgeRatio = isBridged ? Math.max(0, Math.min(1, (threshold - gap) / threshold)) : 0;
  const midX = (aRight + bLeft) / 2;

  if (!isBridged) {
    const pillA = `M ${aLeft + radius} 0 L ${aRight - radius} 0 Q ${aRight} 0 ${aRight} ${radius} L ${aRight} ${boxH - radius} Q ${aRight} ${boxH} ${aRight - radius} ${boxH} L ${aLeft + radius} ${boxH} Q ${aLeft} ${boxH} ${aLeft} ${boxH - radius} L ${aLeft} ${radius} Q ${aLeft} 0 ${aLeft + radius} 0 Z`;
    const pillB = `M ${bLeft + radius} 0 L ${bRight - radius} 0 Q ${bRight} 0 ${bRight} ${radius} L ${bRight} ${boxH - radius} Q ${bRight} ${boxH} ${bRight - radius} ${boxH} L ${bLeft + radius} ${boxH} Q ${bLeft} ${boxH} ${bLeft} ${boxH - radius} L ${bLeft} ${radius} Q ${bLeft} 0 ${bLeft + radius} 0 Z`;
    return { path: `${pillA} ${pillB}`, isBridged: false, bridgeRatio: 0, midX, dipY: radius };
  }

  // Fully coalesced (touching or passing through one another)
  if (gap <= 0.5) {
    const singlePill = `M ${aLeft + radius} 0 L ${bRight - radius} 0 Q ${bRight} 0 ${bRight} ${radius} L ${bRight} ${boxH - radius} Q ${bRight} ${boxH} ${bRight - radius} ${boxH} L ${aLeft + radius} ${boxH} Q ${aLeft} ${boxH} ${aLeft} ${boxH - radius} L ${aLeft} ${radius} Q ${aLeft} 0 ${aLeft + radius} 0 Z`;
    return { path: singlePill, isBridged: true, bridgeRatio: 1, midX, dipY: 0 };
  }

  // Viscous molten glass catenoid bridge with organic S-curve neck
  const u = Math.pow(bridgeRatio, 1.35);
  const blendW = Math.max(radius * 0.90, radius * (1.32 - u * 0.42));
  const pTopLeft = Math.max(aLeft + radius, aRight - blendW);
  const pTopRight = Math.min(bRight - radius, bLeft + blendW);

  // Smooth concave waist that thins gracefully into a filament before pinch-off
  const dipY = Math.max(0, radius * Math.pow(1 - u, 1.45) * 0.94);

  const spanLeft = Math.max(1, midX - pTopLeft);
  const spanRight = Math.max(1, pTopRight - midX);

  let d = `M ${aLeft + radius} 0 `;
  d += `L ${pTopLeft} 0 `;

  // Top hyperbolic meniscus bridge
  d += `C ${pTopLeft + spanLeft * 0.56} 0, ${midX - spanLeft * 0.28} ${dipY}, ${midX} ${dipY} `;
  d += `C ${midX + spanRight * 0.28} ${dipY}, ${pTopRight - spanRight * 0.56} 0, ${pTopRight} 0 `;

  // Right capsule outer cap
  d += `L ${bRight - radius} 0 `;
  d += `Q ${bRight} 0 ${bRight} ${radius} `;
  d += `L ${bRight} ${boxH - radius} `;
  d += `Q ${bRight} ${boxH} ${bRight - radius} ${boxH} `;
  d += `L ${pTopRight} ${boxH} `;

  // Bottom hyperbolic meniscus bridge
  d += `C ${pTopRight - spanRight * 0.56} ${boxH}, ${midX + spanRight * 0.28} ${boxH - dipY}, ${midX} ${boxH - dipY} `;
  d += `C ${midX - spanLeft * 0.28} ${boxH - dipY}, ${pTopLeft + spanLeft * 0.56} ${boxH}, ${pTopLeft} ${boxH} `;

  // Left capsule outer cap
  d += `L ${aLeft + radius} ${boxH} `;
  d += `Q ${aLeft} ${boxH} ${aLeft} ${boxH - radius} `;
  d += `L ${aLeft} ${radius} `;
  d += `Q ${aLeft} 0 ${aLeft + radius} 0 Z`;

  return { path: d, isBridged: true, bridgeRatio, midX, dipY };
}

export const DualLiquidFusionStage: React.FC<DualLiquidFusionStageProps> = ({
  canvasRef,
  config,
  shadowTone,
  isShadowInverted,
  darkTintRgba,
  borderColorRgba,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(600);

  // Responsive capsule sizing based on available stage width
  const boxW = stageWidth >= 740 ? 172 : stageWidth >= 520 ? 152 : 124;
  const boxH = stageWidth >= 740 ? 76 : stageWidth >= 520 ? 68 : 58;
  const radius = Math.round(boxH / 2);
  const threshold = Math.round(boxH * 0.44);
  const maxTravel = Math.max(120, Math.round((stageWidth - boxW) / 2 - 10));

  const [posX, setPosX] = useState({ a: -96, b: 96 });
  const [activeTarget, setActiveTarget] = useState<'a' | 'b' | null>(null);

  // Independent wobble per capsule so moving one NEVER shakes the other
  const [wobbleA, setWobbleA] = useState({ scaleX: 1, scaleY: 1 });
  const [wobbleB, setWobbleB] = useState({ scaleX: 1, scaleY: 1 });

  const lastMovedRef = useRef<'a' | 'b'>('a');
  const wasBridgedRef = useRef(false);
  const animARef = useRef<number | null>(null);
  const animBRef = useRef<number | null>(null);
  const activePointersRef = useRef<Map<number, { target: 'a' | 'b'; startClientX: number; startPos: number }>>(new Map());

  const clipId = useId().replace(/:/g, '_');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setStageWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const triggerBoxWobble = (target: 'a' | 'b', intensity = 0.07) => {
    const ref = target === 'a' ? animARef : animBRef;
    const setter = target === 'a' ? setWobbleA : setWobbleB;
    if (ref.current) cancelAnimationFrame(ref.current);
    const startTime = performance.now();
    const duration = 460;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const decay = Math.exp(-progress * 5.0);
      const wave = Math.sin(progress * Math.PI * 4.0);
      const offset = intensity * decay * wave;

      setter({
        scaleX: 1 + offset * 1.15,
        scaleY: 1 - offset * 0.85,
      });

      if (progress < 1) {
        ref.current = requestAnimationFrame(step);
      } else {
        setter({ scaleX: 1, scaleY: 1 });
        ref.current = null;
      }
    };
    ref.current = requestAnimationFrame(step);
  };

  const stageMinX = Math.min(posX.a, posX.b) - boxW / 2;
  const stageMaxX = Math.max(posX.a, posX.b) + boxW / 2;
  const stageW = Math.max(boxW, stageMaxX - stageMinX);

  const localA = posX.a - stageMinX;
  const localB = posX.b - stageMinX;

  const { path: fusionPath, isBridged, bridgeRatio, midX } = createLiquidFusionPath(
    localA,
    localB,
    boxW,
    boxH,
    radius,
    threshold
  );

  // Trigger realistic surface-tension recoil ONLY at the moment of coalescence or pinch-off
  useEffect(() => {
    if (isBridged !== wasBridgedRef.current) {
      const primary = lastMovedRef.current;
      const secondary = primary === 'a' ? 'b' : 'a';
      if (isBridged) {
        triggerBoxWobble(primary, 0.085);
        triggerBoxWobble(secondary, 0.035);
      } else {
        triggerBoxWobble(primary, 0.115);
        triggerBoxWobble(secondary, 0.045);
      }
      wasBridgedRef.current = isBridged;
    }
  }, [isBridged]);

  useEffect(() => {
    return () => {
      if (animARef.current) cancelAnimationFrame(animARef.current);
      if (animBRef.current) cancelAnimationFrame(animBRef.current);
    };
  }, []);

  const startDrag = (target: 'a' | 'b') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    lastMovedRef.current = target;

    activePointersRef.current.set(e.pointerId, {
      target,
      startClientX: e.clientX,
      startPos: target === 'a' ? posX.a : posX.b,
    });
    setActiveTarget(target);
  };

  const onDragMove = (e: React.PointerEvent) => {
    const pointerData = activePointersRef.current.get(e.pointerId);
    if (!pointerData) return;

    const dx = e.clientX - pointerData.startClientX;
    const clamped = Math.max(-maxTravel, Math.min(maxTravel, pointerData.startPos + dx));

    // Free pass-through: capsules can slide through each other from left to right and detach on the other side
    setPosX((prev) =>
      pointerData.target === 'a'
        ? { ...prev, a: clamped }
        : { ...prev, b: clamped }
    );
  };

  const stopDrag = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch (_) {}
    if (activePointersRef.current.size === 0) {
      setActiveTarget(null);
      // Gentle surface-tension coalescence snap when released very close to contact on either side
      setPosX((prev) => {
        const left = Math.min(prev.a, prev.b);
        const right = Math.max(prev.a, prev.b);
        const currentGap = right - left - boxW;
        if (currentGap > 0 && currentGap < 10) {
          const mid = (left + right) / 2;
          return prev.a <= prev.b
            ? { a: mid - boxW / 2, b: mid + boxW / 2 }
            : { a: mid + boxW / 2, b: mid - boxW / 2 };
        }
        return prev;
      });
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[150px] flex items-center justify-center select-none overflow-visible pointer-events-auto my-auto"
    >
      <svg width="0" height="0" className="absolute pointer-events-none">
        <defs>
          <clipPath id={clipId} clipPathUnits="userSpaceOnUse">
            <path d={fusionPath} />
          </clipPath>
          <linearGradient id="specularRim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.50)" />
            <stop offset="45%" stopColor="rgba(255, 255, 255, 0.14)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0.38)" />
          </linearGradient>
          <radialGradient id="meniscusCaustic" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.22)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0)" />
          </radialGradient>
        </defs>
      </svg>

      <div
        className="relative flex items-center pointer-events-auto"
        style={{
          width: `${stageW}px`,
          height: `${boxH}px`,
          transform: `translate3d(${stageMinX + stageW / 2}px, 0, 0)`,
          willChange: 'width, transform',
        }}
      >
        {/* Layer 1: True WebGL Physical Snell Refraction masked to unified molten boundary */}
        <div
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            clipPath: `url(#${clipId})`,
            WebkitClipPath: `url(#${clipId})`,
            boxShadow: computeGlassBoxShadow(
              config.shadowStep,
              shadowTone,
              config.borderOpacity,
              config.thicknessStep,
              isShadowInverted
            ),
          }}
        >
          <SoapBubbleSurface
            backdrop={canvasRef}
            interactive={false}
            wobble={0}
            tilt={0}
            radius={radius}
            topRadius={radius}
            bottomRadius={radius}
            glass={config.glass}
            refraction={
              config.thicknessStep >= 9
                ? config.refraction * 2.85
                : config.refraction * (0.7 + (config.thicknessStep / 10) * 0.75)
            }
            bevel={Math.round(
              config.thicknessStep >= 9
                ? config.bevel * 2.3
                : config.bevel * (0.75 + (config.thicknessStep / 10) * 0.55)
            )}
            dispersion={config.dispersion}
            blur={0}
            clearCenter={config.clearCenter}
            paused={false}
            speed={0}
            oilCoverage={0}
            oilOpacity={0}
            iridescence={0}
            glintIntensity={0}
            reflectivity={0.0}
            thickness={config.thickness}
            tint={darkTintRgba}
            className="absolute inset-0 w-full h-full pointer-events-none overflow-hidden"
            style={{
              backgroundColor: darkTintRgba,
              border: `1px solid ${borderColorRgba}`,
              backdropFilter: config.blur > 0 ? `blur(${config.blur}px)` : undefined,
              WebkitBackdropFilter: config.blur > 0 ? `blur(${config.blur}px)` : undefined,
            }}
          />

          {/* Subtle optical caustic sheen concentrated at the meniscus neck when bridging */}
          {isBridged && (
            <div
              className="absolute top-0 bottom-0 pointer-events-none"
              style={{
                left: `${midX - boxH * 0.45}px`,
                width: `${boxH * 0.9}px`,
                background: 'radial-gradient(ellipse at center, rgba(255,255,255,0.14) 0%, transparent 72%)',
                opacity: bridgeRatio * 0.85,
              }}
            />
          )}
        </div>

        {/* Layer 2: Continuous Subtle Glass Specular Rim Contour */}
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-10"
          style={{ width: `${stageW}px`, height: `${boxH}px` }}
        >
          <path
            d={fusionPath}
            fill="none"
            stroke="url(#specularRim)"
            strokeWidth={1.15}
            style={{
              filter: isBridged
                ? `drop-shadow(0 0 ${Math.round(4 + bridgeRatio * 4)}px rgba(255, 255, 255, ${(0.12 + bridgeRatio * 0.12).toFixed(2)}))`
                : 'none',
              transition: activeTarget ? 'none' : 'filter 240ms ease',
            }}
          />
        </svg>

        {/* Layer 3: Independent Glass Cores (each wobbles independently, zero cross-shake) */}
        <div
          onPointerDown={startDrag('a')}
          onPointerMove={onDragMove}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          className="absolute z-20 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
          style={{
            left: `${localA - boxW / 2}px`,
            top: 0,
            width: `${boxW}px`,
            height: `${boxH}px`,
            transform: `scale(${wobbleA.scaleX}, ${wobbleA.scaleY})`,
            transformOrigin: 'center center',
            willChange: 'transform, left',
          }}
          title="Drag Glass A freely across or away from Glass B"
        >
          <div className="flex items-center justify-center gap-2 pointer-events-none">
            <span className="w-2 h-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse" />
            <span className="font-mono text-xs font-bold text-white tracking-widest uppercase drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              Glass A
            </span>
          </div>
        </div>

        <div
          onPointerDown={startDrag('b')}
          onPointerMove={onDragMove}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          className="absolute z-20 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
          style={{
            left: `${localB - boxW / 2}px`,
            top: 0,
            width: `${boxW}px`,
            height: `${boxH}px`,
            transform: `scale(${wobbleB.scaleX}, ${wobbleB.scaleY})`,
            transformOrigin: 'center center',
            willChange: 'transform, left',
          }}
          title="Drag Glass B freely across or away from Glass A"
        >
          <div className="flex items-center justify-center gap-2 pointer-events-none">
            <span className="w-2 h-2 rounded-full bg-indigo-400 shadow-[0_0_8px_#818cf8] animate-pulse" />
            <span className="font-mono text-xs font-bold text-white tracking-widest uppercase drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
              Glass B
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
