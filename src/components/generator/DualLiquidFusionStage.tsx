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

interface BoxDims {
  w: number;
  h: number;
}

/**
 * Computes a smooth, metaball-inspired Young-Laplace capillary meniscus path
 * where each capsule's physical glass geometry (width & height) responds
 * independently to elastic squash-and-stretch wobble.
 */
function createLiquidFusionPath(
  x1: number,
  x2: number,
  dims1: BoxDims,
  dims2: BoxDims,
  baseBoxH: number,
  padY: number,
  threshold: number
): { path: string; isBridged: boolean; bridgeRatio: number; midX: number } {
  const aIsLeft = x1 <= x2;
  const leftX = aIsLeft ? x1 : x2;
  const rightX = aIsLeft ? x2 : x1;
  const leftDims = aIsLeft ? dims1 : dims2;
  const rightDims = aIsLeft ? dims2 : dims1;

  const cy = padY + baseBoxH / 2;

  const aLeft = leftX - leftDims.w / 2;
  const aRight = leftX + leftDims.w / 2;
  const aTop = cy - leftDims.h / 2;
  const aBot = cy + leftDims.h / 2;
  const rA = Math.round(leftDims.h / 2);

  const bLeft = rightX - rightDims.w / 2;
  const bRight = rightX + rightDims.w / 2;
  const bTop = cy - rightDims.h / 2;
  const bBot = cy + rightDims.h / 2;
  const rB = Math.round(rightDims.h / 2);

  const gap = Math.max(0, bLeft - aRight);
  const isBridged = gap < threshold;
  const bridgeRatio = isBridged ? Math.max(0, Math.min(1, (threshold - gap) / threshold)) : 0;
  const midX = (aRight + bLeft) / 2;

  if (!isBridged) {
    const pillA = `M ${aLeft + rA} ${aTop} L ${aRight - rA} ${aTop} Q ${aRight} ${aTop} ${aRight} ${aTop + rA} L ${aRight} ${aBot - rA} Q ${aRight} ${aBot} ${aRight - rA} ${aBot} L ${aLeft + rA} ${aBot} Q ${aLeft} ${aBot} ${aLeft} ${aBot - rA} L ${aLeft} ${aTop + rA} Q ${aLeft} ${aTop} ${aLeft + rA} ${aTop} Z`;
    const pillB = `M ${bLeft + rB} ${bTop} L ${bRight - rB} ${bTop} Q ${bRight} ${bTop} ${bRight} ${bTop + rB} L ${bRight} ${bBot - rB} Q ${bRight} ${bBot} ${bRight - rB} ${bBot} L ${bLeft + rB} ${bBot} Q ${bLeft} ${bBot} ${bLeft} ${bBot - rB} L ${bLeft} ${bTop + rB} Q ${bLeft} ${bTop} ${bLeft + rB} ${bTop} Z`;
    return { path: `${pillA} ${pillB}`, isBridged: false, bridgeRatio: 0, midX };
  }

  // Fully coalesced (touching or passing through one another)
  if (gap <= 0.5) {
    const top = Math.min(aTop, bTop);
    const bot = Math.max(aBot, bBot);
    const r = Math.round((bot - top) / 2);
    const singlePill = `M ${aLeft + r} ${top} L ${bRight - r} ${top} Q ${bRight} ${top} ${bRight} ${top + r} L ${bRight} ${bot - r} Q ${bRight} ${bot} ${bRight - r} ${bot} L ${aLeft + r} ${bot} Q ${aLeft} ${bot} ${aLeft} ${bot - r} L ${aLeft} ${top + r} Q ${aLeft} ${top} ${aLeft + r} ${top} Z`;
    return { path: singlePill, isBridged: true, bridgeRatio: 1, midX };
  }

  // Viscous molten glass catenoid bridge with organic S-curve neck
  const u = Math.pow(bridgeRatio, 1.35);
  const avgR = (rA + rB) * 0.5;
  const blendW = Math.max(avgR * 0.90, avgR * (1.32 - u * 0.42));
  const pTopLeft = Math.max(aLeft + rA, aRight - blendW);
  const pTopRight = Math.min(bRight - rB, bLeft + blendW);

  const dip = Math.max(0, avgR * Math.pow(1 - u, 1.45) * 0.94);
  const topMidY = (aTop + bTop) * 0.5 + dip;
  const botMidY = (aBot + bBot) * 0.5 - dip;

  const spanLeft = Math.max(1, midX - pTopLeft);
  const spanRight = Math.max(1, pTopRight - midX);

  let d = `M ${aLeft + rA} ${aTop} `;
  d += `L ${pTopLeft} ${aTop} `;

  // Top hyperbolic meniscus bridge
  d += `C ${pTopLeft + spanLeft * 0.56} ${aTop}, ${midX - spanLeft * 0.28} ${topMidY}, ${midX} ${topMidY} `;
  d += `C ${midX + spanRight * 0.28} ${topMidY}, ${pTopRight - spanRight * 0.56} ${bTop}, ${pTopRight} ${bTop} `;

  // Right capsule outer cap
  d += `L ${bRight - rB} ${bTop} `;
  d += `Q ${bRight} ${bTop} ${bRight} ${bTop + rB} `;
  d += `L ${bRight} ${bBot - rB} `;
  d += `Q ${bRight} ${bBot} ${bRight - rB} ${bBot} `;
  d += `L ${pTopRight} ${bBot} `;

  // Bottom hyperbolic meniscus bridge
  d += `C ${pTopRight - spanRight * 0.56} ${bBot}, ${midX + spanRight * 0.28} ${botMidY}, ${midX} ${botMidY} `;
  d += `C ${midX - spanLeft * 0.28} ${botMidY}, ${pTopLeft + spanLeft * 0.56} ${aBot}, ${pTopLeft} ${aBot} `;

  // Left capsule outer cap
  d += `L ${aLeft + rA} ${aBot} `;
  d += `Q ${aLeft} ${aBot} ${aLeft} ${aBot - rA} `;
  d += `L ${aLeft} ${aTop + rA} `;
  d += `Q ${aLeft} ${aTop} ${aLeft + rA} ${aTop} Z`;

  return { path: d, isBridged: true, bridgeRatio, midX };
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
  const padY = 14; // Vertical headroom for elastic glass squash & stretch
  const totalH = boxH + padY * 2;
  const radius = Math.round(boxH / 2);
  const threshold = Math.round(boxH * 0.44);
  const maxTravel = Math.max(120, Math.round((stageWidth - boxW) / 2 - 10));

  const [posX, setPosX] = useState({ a: -96, b: 96 });
  const [activeTarget, setActiveTarget] = useState<'a' | 'b' | null>(null);

  // Independent physical glass wobble per capsule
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

  const triggerBoxWobble = (target: 'a' | 'b', intensity = 0.085) => {
    const ref = target === 'a' ? animARef : animBRef;
    const setter = target === 'a' ? setWobbleA : setWobbleB;
    if (ref.current) cancelAnimationFrame(ref.current);
    const startTime = performance.now();
    const duration = 480;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const decay = Math.exp(-progress * 4.8);
      const wave = Math.sin(progress * Math.PI * 4.2);
      const offset = intensity * decay * wave;

      setter({
        scaleX: 1 + offset * 1.15,
        scaleY: 1 - offset * 0.90,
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

  const dimsA: BoxDims = { w: boxW * wobbleA.scaleX, h: boxH * wobbleA.scaleY };
  const dimsB: BoxDims = { w: boxW * wobbleB.scaleX, h: boxH * wobbleB.scaleY };

  const stageMinX = Math.min(posX.a - dimsA.w / 2, posX.b - dimsB.w / 2);
  const stageMaxX = Math.max(posX.a + dimsA.w / 2, posX.b + dimsB.w / 2);
  const stageW = Math.max(boxW, stageMaxX - stageMinX);

  const localA = posX.a - stageMinX;
  const localB = posX.b - stageMinX;

  const { path: fusionPath, isBridged, bridgeRatio, midX } = createLiquidFusionPath(
    localA,
    localB,
    dimsA,
    dimsB,
    boxH,
    padY,
    threshold
  );

  // Trigger physical glass-body recoil ONLY at the moment of coalescence or pinch-off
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
        </defs>
      </svg>

      <div
        className="relative flex items-center pointer-events-auto"
        style={{
          width: `${stageW}px`,
          height: `${totalH}px`,
          transform: `translate3d(${stageMinX + stageW / 2}px, 0, 0)`,
          willChange: 'width, transform',
        }}
      >
        {/* Layer 1: True WebGL Physical Snell Refraction masked to wobbling molten glass boundary */}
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
              className="absolute pointer-events-none"
              style={{
                top: `${padY}px`,
                bottom: `${padY}px`,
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
          style={{ width: `${stageW}px`, height: `${totalH}px` }}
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

        {/* Layer 3: Interactive Glass Cores (labels stay centered inside their wobbling glass body) */}
        <div
          onPointerDown={startDrag('a')}
          onPointerMove={onDragMove}
          onPointerUp={stopDrag}
          onPointerCancel={stopDrag}
          className="absolute z-20 flex items-center justify-center cursor-grab active:cursor-grabbing touch-none select-none"
          style={{
            left: `${localA - dimsA.w / 2}px`,
            top: `${padY}px`,
            width: `${dimsA.w}px`,
            height: `${boxH}px`,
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
            left: `${localB - dimsB.w / 2}px`,
            top: `${padY}px`,
            width: `${dimsB.w}px`,
            height: `${boxH}px`,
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
