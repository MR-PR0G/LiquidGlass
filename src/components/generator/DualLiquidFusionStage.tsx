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
 * Builds the authentic Molten Liquid Glass boundary path.
 * - Separated (gap >= threshold): Two independent rounded pills.
 * - Coalesced (gap <= 0.5): One seamless unified liquid glass capsule.
 * - Bridging (0.5 < gap < threshold): Smooth C1/C2 Young-Laplace catenoid meniscus
 *   connecting top and bottom corners with viscous neck thinning.
 */
function createLiquidFusionPath(
  x1: number,
  x2: number,
  boxW: number,
  boxH: number,
  radius: number,
  threshold: number
): { path: string; isBridged: boolean; gap: number; bridgeRatio: number } {
  const leftX = Math.min(x1, x2);
  const rightX = Math.max(x1, x2);

  const aLeft = leftX - boxW / 2;
  const aRight = leftX + boxW / 2;
  const bLeft = rightX - boxW / 2;
  const bRight = rightX + boxW / 2;

  const gap = Math.max(0, bLeft - aRight);
  const isBridged = gap < threshold;
  const bridgeRatio = isBridged ? Math.max(0, Math.min(1, (threshold - gap) / threshold)) : 0;

  if (!isBridged) {
    const pillA = `M ${aLeft + radius} 0 L ${aRight - radius} 0 Q ${aRight} 0 ${aRight} ${radius} L ${aRight} ${boxH - radius} Q ${aRight} ${boxH} ${aRight - radius} ${boxH} L ${aLeft + radius} ${boxH} Q ${aLeft} ${boxH} ${aLeft} ${boxH - radius} L ${aLeft} ${radius} Q ${aLeft} 0 ${aLeft + radius} 0 Z`;
    const pillB = `M ${bLeft + radius} 0 L ${bRight - radius} 0 Q ${bRight} 0 ${bRight} ${radius} L ${bRight} ${boxH - radius} Q ${bRight} ${boxH} ${bRight - radius} ${boxH} L ${bLeft + radius} ${boxH} Q ${bLeft} ${boxH} ${bLeft} ${boxH - radius} L ${bLeft} ${radius} Q ${bLeft} 0 ${bLeft + radius} 0 Z`;
    return { path: `${pillA} ${pillB}`, isBridged: false, gap, bridgeRatio: 0 };
  }

  if (gap <= 0.5) {
    const singlePill = `M ${aLeft + radius} 0 L ${bRight - radius} 0 Q ${bRight} 0 ${bRight} ${radius} L ${bRight} ${boxH - radius} Q ${bRight} ${boxH} ${bRight - radius} ${boxH} L ${aLeft + radius} ${boxH} Q ${aLeft} ${boxH} ${aLeft} ${boxH - radius} L ${aLeft} ${radius} Q ${aLeft} 0 ${aLeft + radius} 0 Z`;
    return { path: singlePill, isBridged: true, gap, bridgeRatio: 1 };
  }

  // Viscous molten glass progression
  const u = Math.pow(bridgeRatio, 1.45);

  // Tangential attachment span along top & bottom edges
  const blendW = Math.max(radius * 0.78, radius * (1.22 - u * 0.48));
  const pTopLeft = Math.max(aLeft + radius, aRight - blendW);
  const pTopRight = Math.min(bRight - radius, bLeft + blendW);
  const midX = (aRight + bLeft) / 2;

  // Neck dip: deep concave waist when stretched, smoothly flattening to 0 at contact
  const dipY = Math.max(0, radius * Math.pow(1 - u, 1.65) * 0.94);

  const spanLeft = midX - pTopLeft;
  const spanRight = pTopRight - midX;

  let d = `M ${aLeft + radius} 0 `;
  d += `L ${pTopLeft} 0 `;

  // Top meniscus bridge
  d += `C ${pTopLeft + spanLeft * 0.45} 0, ${midX - spanLeft * 0.35} ${dipY}, ${midX} ${dipY} `;
  d += `C ${midX + spanRight * 0.35} ${dipY}, ${pTopRight - spanRight * 0.45} 0, ${pTopRight} 0 `;

  // Right capsule outer cap
  d += `L ${bRight - radius} 0 `;
  d += `Q ${bRight} 0 ${bRight} ${radius} `;
  d += `L ${bRight} ${boxH - radius} `;
  d += `Q ${bRight} ${boxH} ${bRight - radius} ${boxH} `;
  d += `L ${pTopRight} ${boxH} `;

  // Bottom meniscus bridge
  d += `C ${pTopRight - spanRight * 0.45} ${boxH}, ${midX + spanRight * 0.35} ${boxH - dipY}, ${midX} ${boxH - dipY} `;
  d += `C ${midX - spanLeft * 0.35} ${boxH - dipY}, ${pTopLeft + spanLeft * 0.45} ${boxH}, ${pTopLeft} ${boxH} `;

  // Left capsule outer cap
  d += `L ${aLeft + radius} ${boxH} `;
  d += `Q ${aLeft} ${boxH} ${aLeft} ${boxH - radius} `;
  d += `L ${aLeft} ${radius} `;
  d += `Q ${aLeft} 0 ${aLeft + radius} 0 Z`;

  return { path: d, isBridged: true, gap, bridgeRatio };
}

export const DualLiquidFusionStage: React.FC<DualLiquidFusionStageProps> = ({
  canvasRef,
  config,
  shadowTone,
  isShadowInverted,
  darkTintRgba,
  borderColorRgba,
}) => {
  const [posX, setPosX] = useState({ a: -92, b: 92 });
  const [activeTarget, setActiveTarget] = useState<'a' | 'b' | null>(null);
  const [jellyWobble, setJellyWobble] = useState({ scaleX: 1, scaleY: 1 });

  const wasBridgedRef = useRef(false);
  const animFrameRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activePointersRef = useRef<Map<number, { target: 'a' | 'b'; startClientX: number; startPos: number }>>(new Map());

  const boxW = 145;
  const boxH = 68;
  const radius = Math.round(boxH / 2);
  const threshold = 18; // Tighter close-range molten glass activation

  const clipId = useId().replace(/:/g, '_');

  const triggerJellyWobble = (intensity = 0.08) => {
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    const startTime = performance.now();
    const duration = 520;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const decay = Math.exp(-progress * 4.5);
      const wave = Math.sin(progress * Math.PI * 4.5);
      const offset = intensity * decay * wave;

      setJellyWobble({
        scaleX: 1 + offset * 1.3,
        scaleY: 1 - offset * 0.9,
      });

      if (progress < 1) {
        animFrameRef.current = requestAnimationFrame(step);
      } else {
        setJellyWobble({ scaleX: 1, scaleY: 1 });
        animFrameRef.current = null;
      }
    };
    animFrameRef.current = requestAnimationFrame(step);
  };

  const stageMinX = Math.min(posX.a, posX.b) - boxW / 2;
  const stageMaxX = Math.max(posX.a, posX.b) + boxW / 2;
  const stageW = stageMaxX - stageMinX;

  const localA = posX.a - stageMinX;
  const localB = posX.b - stageMinX;

  const { path: fusionPath, isBridged, bridgeRatio } = createLiquidFusionPath(
    localA,
    localB,
    boxW,
    boxH,
    radius,
    threshold
  );

  useEffect(() => {
    if (isBridged !== wasBridgedRef.current) {
      triggerJellyWobble(isBridged ? 0.065 : 0.095);
      wasBridgedRef.current = isBridged;
    }
  }, [isBridged]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, []);

  const startDrag = (target: 'a' | 'b') => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);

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
    const nextVal = pointerData.startPos + dx;

    setPosX((prev) => {
      if (pointerData.target === 'a') {
        const maxA = prev.b - boxW;
        return { ...prev, a: Math.max(-260, Math.min(maxA, nextVal)) };
      } else {
        const minB = prev.a + boxW;
        return { ...prev, b: Math.max(minB, Math.min(260, nextVal)) };
      }
    });
  };

  const stopDrag = (e: React.PointerEvent) => {
    activePointersRef.current.delete(e.pointerId);
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch (_) {}
    if (activePointersRef.current.size === 0) {
      setActiveTarget(null);
      // Gentle surface-tension snap when released very close to contact (< 8px gap)
      setPosX((prev) => {
        const left = Math.min(prev.a, prev.b);
        const right = Math.max(prev.a, prev.b);
        const currentGap = right - left - boxW;
        if (currentGap > 0 && currentGap < 8) {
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
            <stop offset="0%" stopColor="rgba(255, 255, 255, 0.48)" />
            <stop offset="45%" stopColor="rgba(255, 255, 255, 0.14)" />
            <stop offset="100%" stopColor="rgba(255, 255, 255, 0.36)" />
          </linearGradient>
        </defs>
      </svg>

      <div
        className="relative flex items-center pointer-events-auto"
        style={{
          width: `${stageW}px`,
          height: `${boxH}px`,
          transform: `translate3d(${stageMinX + stageW / 2}px, 0, 0) scale(${jellyWobble.scaleX}, ${jellyWobble.scaleY})`,
          transformOrigin: 'center center',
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

        {/* Layer 3: Interactive Glass Cores */}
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
          }}
          title="Drag Glass A with finger or mouse"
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
          }}
          title="Drag Glass B with finger or mouse"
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
