"use client";

import React, { useEffect, useState, useRef, useMemo, useId } from "react";

interface AnimatedStatNumberProps {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  durationMs?: number;
  className?: string;
  locale?: string;
}

/**
 * Animated numeric counter in tabular-nums that glides smoothly on load & filter/currency changes.
 */
export function AnimatedStatNumber({
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
  durationMs = 750,
  className = "",
  locale = "es-CR",
}: AnimatedStatNumberProps) {
  const [displayValue, setDisplayValue] = useState<number>(0);
  const prevValueRef = useRef<number>(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const target = Number.isFinite(value) ? value : 0;
    const from = prevValueRef.current;
    prevValueRef.current = target;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      setDisplayValue(target);
      return;
    }

    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayValue(from + (target - from) * eased);

      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setDisplayValue(target);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [value, durationMs]);

  const formatted = new Intl.NumberFormat(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(decimals > 0 ? Number(displayValue.toFixed(decimals)) : Math.round(displayValue));

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

interface HatchedProgressBarProps {
  current: number;
  max: number;
  animKey?: string | number;
  barColorClass?: string;
}

/**
 * Corporate progress track with smooth width charge animation (ZxZ Crimson default).
 */
export function VertixHatchedProgressBar({
  current,
  max,
  animKey,
  barColorClass = "bg-[#C02030]",
}: HatchedProgressBarProps) {
  const [chargedPercent, setChargedPercent] = useState(0);
  const targetPercent =
    max > 0 ? Math.min(100, Math.max(current > 0 ? 5 : 0, Math.round((current / max) * 100))) : 0;

  useEffect(() => {
    setChargedPercent(0);
    const timer = setTimeout(() => {
      setChargedPercent(current <= 0 ? 0 : targetPercent);
    }, 35);
    return () => clearTimeout(timer);
  }, [current, max, targetPercent, animKey]);

  return (
    <div className="relative w-full h-2.5 rounded-full overflow-hidden bg-[#F1F5F9] border border-[#E2E8F0]">
      <div
        className={`h-full rounded-full transition-all duration-700 ease-out ${barColorClass}`}
        style={{ width: `${chargedPercent}%` }}
      />
    </div>
  );
}

export interface LineChartDatum {
  key: string;
  label: string;
  subLabel?: string;
  primaryValue: number;
  secondaryValue: number;
  tooltipPrimaryLabel: string;
  tooltipSecondaryLabel?: string;
}

export type CapsuleBarDatum = LineChartDatum;

export interface VertixLineChartProps {
  data: LineChartDatum[];
  title?: string;
  primaryLegendLabel: string;
  secondaryLegendLabel?: string;
  currencyPrefix?: string;
  isCountMetric?: boolean;
  animTriggerKey?: string;
  heightClass?: string;
  variant?: "plain" | "card";
  primaryColor?: string;
  secondaryColor?: string;
  showSumInTooltip?: boolean;
}

function formatAxisCompact(val: number, prefix = ""): string {
  if (val <= 0) return `${prefix}0`;
  if (val >= 1_000_000) {
    return `${prefix}${(val / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  }
  if (val >= 1_000) {
    return `${prefix}${Math.round(val / 1_000)}K`;
  }
  return `${prefix}${Math.round(val)}`;
}

function buildClampedSmoothPath(
  points: { x: number; y: number; originalVal: number }[],
  baseY: number,
  padTop: number
): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  if (points.length === 2) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${points[1].x.toFixed(1)} ${points[1].y.toFixed(1)}`;
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = i > 0 ? points[i - 1] : points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = i < points.length - 2 ? points[i + 2] : p2;

    if (p1.originalVal <= 0 && p2.originalVal <= 0) {
      d += ` L ${p2.x.toFixed(1)} ${baseY.toFixed(1)}`;
      continue;
    }

    let cp1x = p1.x + (p2.x - p0.x) / 6;
    let cp1y = p1.y + (p2.y - p0.y) / 6;
    let cp2x = p2.x - (p3.x - p1.x) / 6;
    let cp2y = p2.y - (p3.y - p1.y) / 6;

    cp1y = Math.min(baseY, Math.max(padTop, cp1y));
    cp2y = Math.min(baseY, Math.max(padTop, cp2y));

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

function buildAreaPath(
  points: { x: number; y: number; originalVal: number }[],
  baseY: number,
  padTop: number
): string {
  if (points.length === 0) return "";
  const linePath = buildClampedSmoothPath(points, baseY, padTop);
  const firstX = points[0].x.toFixed(1);
  const lastX = points[points.length - 1].x.toFixed(1);
  return `${linePath} L ${lastX} ${baseY.toFixed(1)} L ${firstX} ${baseY.toFixed(1)} Z`;
}

/**
 * Metalic / Corporate Executive Dual-Series Area & Line Chart
 * - Measures real pixel width via ResizeObserver for zero SVG blur
 * - ZxZ Crimson (#C02030) primary series + Precision Cobalt (#0284C7) secondary series
 * - Crisp white light-mode hover tooltip card with border #CBD5E1
 */
export function VertixLineChart({
  data,
  title,
  primaryLegendLabel,
  secondaryLegendLabel,
  currencyPrefix = "₡",
  isCountMetric = false,
  animTriggerKey = "",
  heightClass = "h-56",
  variant = "plain",
  primaryColor = "#C02030",
  secondaryColor = "#0284C7",
  showSumInTooltip = false,
}: VertixLineChartProps) {
  const gradientId = useId().replace(/:/g, "-");
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ w: number; h: number }>({ w: 680, h: 210 });
  const [animProgress, setAnimProgress] = useState(0);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const el = plotRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(240, Math.round(entry.contentRect.width));
        const h = Math.max(140, Math.round(entry.contentRect.height));
        setMeasuredSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      setAnimProgress(1);
      return;
    }

    setAnimProgress(0);
    const startTime = performance.now();
    const duration = 640;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setAnimProgress(eased);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        setAnimProgress(1);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [animTriggerKey, data.length]);

  const rawMax = Math.max(
    1,
    ...data.map((d) => Math.max(d.primaryValue, d.secondaryValue || 0))
  );
  const effectiveMax = isCountMetric ? Math.max(4, rawMax) : Math.max(1, Math.round(rawMax * 1.15));
  const yTicks = Array.from(
    new Set([1, 0.75, 0.5, 0.25, 0].map((r) => Math.round(effectiveMax * r)))
  );
  const prefix = isCountMetric ? "" : currencyPrefix;

  const SVG_WIDTH = measuredSize.w;
  const SVG_HEIGHT = measuredSize.h;
  const padLeft = 10;
  const padRight = 10;
  const padTop = 12;
  const padBottom = 10;
  const plotWidth = Math.max(100, SVG_WIDTH - padLeft - padRight);
  const plotHeight = Math.max(80, SVG_HEIGHT - padTop - padBottom);
  const baseY = padTop + plotHeight;

  const hasSecondary = useMemo(() => {
    return Boolean(secondaryLegendLabel && data.some((d) => (d.secondaryValue || 0) > 0));
  }, [secondaryLegendLabel, data]);

  const { primaryPoints, secondaryPoints } = useMemo(() => {
    const N = data.length;
    const primPts: { x: number; y: number; originalVal: number }[] = [];
    const secPts: { x: number; y: number; originalVal: number }[] = [];

    data.forEach((item, idx) => {
      const x = N > 1 ? padLeft + (idx / (N - 1)) * plotWidth : padLeft + plotWidth / 2;
      const targetYP = baseY - (Math.max(0, item.primaryValue) / effectiveMax) * plotHeight;
      const currentYP = baseY - (baseY - targetYP) * animProgress;
      primPts.push({
        x,
        y: Math.min(baseY, Math.max(padTop, currentYP)),
        originalVal: item.primaryValue,
      });

      const targetYS = baseY - (Math.max(0, item.secondaryValue || 0) / effectiveMax) * plotHeight;
      const currentYS = baseY - (baseY - targetYS) * animProgress;
      secPts.push({
        x,
        y: Math.min(baseY, Math.max(padTop, currentYS)),
        originalVal: item.secondaryValue || 0,
      });
    });

    return { primaryPoints: primPts, secondaryPoints: secPts };
  }, [data, effectiveMax, animProgress, plotWidth, plotHeight, baseY, padLeft, padTop]);

  const primaryLinePath = useMemo(
    () => buildClampedSmoothPath(primaryPoints, baseY, padTop),
    [primaryPoints, baseY, padTop]
  );
  const primaryAreaPath = useMemo(
    () => buildAreaPath(primaryPoints, baseY, padTop),
    [primaryPoints, baseY, padTop]
  );
  const secondaryLinePath = useMemo(
    () => (hasSecondary ? buildClampedSmoothPath(secondaryPoints, baseY, padTop) : ""),
    [hasSecondary, secondaryPoints, baseY, padTop]
  );
  const secondaryAreaPath = useMemo(
    () => (hasSecondary ? buildAreaPath(secondaryPoints, baseY, padTop) : ""),
    [hasSecondary, secondaryPoints, baseY, padTop]
  );

  const isCard = variant === "card";

  return (
    <div
      className={
        isCard
          ? "bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl p-4 sm:p-5 flex flex-col justify-between relative overflow-visible"
          : "w-full flex flex-col justify-between relative overflow-visible"
      }
    >
      <div className={`flex flex-wrap items-center gap-2 mb-3 ${title ? "justify-between" : "justify-end"}`}>
        {title ? (
          <span className="text-xs sm:text-sm font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: primaryColor }} />
            <span>{title}</span>
          </span>
        ) : null}

        <div className="flex flex-wrap items-center gap-3.5 text-[11px] font-semibold text-[#334155]">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: primaryColor }} />
            <span>{primaryLegendLabel}</span>
          </span>
          {secondaryLegendLabel && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: secondaryColor }} />
              <span>{secondaryLegendLabel}</span>
            </span>
          )}
        </div>
      </div>

      <div className={`relative flex flex-col justify-between w-full ${heightClass}`}>
        <div className="relative flex-1 flex items-stretch gap-2 min-h-0">
          <div className="flex flex-col justify-between text-[10px] font-mono tabular-nums text-[#64748B] select-none shrink-0 z-10 w-10 sm:w-11 pr-1">
            {yTicks.map((tick, idx) => (
              <span key={idx} className="leading-none text-right">
                {formatAxisCompact(tick, prefix)}
              </span>
            ))}
          </div>

          <div ref={plotRef} className="relative flex-1 h-full min-h-0 overflow-visible">
            <div className="absolute inset-0 flex flex-col justify-between pointer-events-none">
              {yTicks.map((_, idx) => (
                <div key={idx} className="w-full border-b border-[#E2E8F0] border-dashed" />
              ))}
            </div>

            <div className="absolute inset-0 overflow-hidden pointer-events-none">
              <svg
                viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
                className="w-full h-full block"
              >
                <defs>
                  <linearGradient id={`${gradientId}-primary`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={primaryColor} stopOpacity="0.18" />
                    <stop offset="75%" stopColor={primaryColor} stopOpacity="0.03" />
                    <stop offset="100%" stopColor={primaryColor} stopOpacity="0" />
                  </linearGradient>
                  <linearGradient id={`${gradientId}-secondary`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={secondaryColor} stopOpacity="0.14" />
                    <stop offset="75%" stopColor={secondaryColor} stopOpacity="0.02" />
                    <stop offset="100%" stopColor={secondaryColor} stopOpacity="0" />
                  </linearGradient>
                </defs>

                {hasSecondary && (
                  <>
                    <path d={secondaryAreaPath} fill={`url(#${gradientId}-secondary)`} />
                    <path
                      d={secondaryLinePath}
                      fill="none"
                      stroke={secondaryColor}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </>
                )}

                <path d={primaryAreaPath} fill={`url(#${gradientId}-primary)`} />
                <path
                  d={primaryLinePath}
                  fill="none"
                  stroke={primaryColor}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {hoveredIdx !== null && primaryPoints[hoveredIdx] && (
                  <line
                    x1={primaryPoints[hoveredIdx].x}
                    y1={padTop}
                    x2={primaryPoints[hoveredIdx].x}
                    y2={baseY}
                    stroke="#64748B"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                    opacity={0.55}
                  />
                )}

                {primaryPoints.map((pt, idx) => {
                  const isHovered = hoveredIdx === idx;
                  const secPt = secondaryPoints[idx];
                  return (
                    <g key={`pt-${idx}`}>
                      {hasSecondary && secPt && (
                        <circle
                          cx={secPt.x}
                          cy={secPt.y}
                          r={isHovered ? 4 : 2.2}
                          fill="#FFFFFF"
                          stroke={secondaryColor}
                          strokeWidth={isHovered ? 2.2 : 1.5}
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={isHovered ? 4.5 : 2.6}
                        fill="#FFFFFF"
                        stroke={primaryColor}
                        strokeWidth={isHovered ? 2.4 : 1.8}
                      />
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="absolute inset-0 flex items-stretch z-30 overflow-visible">
              {data.map((item, idx) => {
                const isHovered = hoveredIdx === idx;
                const primY = primaryPoints[idx]?.y ?? baseY;
                const secY = secondaryPoints[idx]?.y ?? baseY;
                const minY = hasSecondary ? Math.min(primY, secY) : primY;
                const isNearTop = minY < SVG_HEIGHT * 0.44;
                const alignClass =
                  idx <= 1
                    ? "left-0 translate-x-0"
                    : idx >= data.length - 2
                    ? "right-0 left-auto translate-x-0"
                    : "left-1/2 -translate-x-1/2";

                return (
                  <div
                    key={`slice-${item.key}`}
                    className="flex-1 relative flex flex-col justify-end cursor-crosshair overflow-visible"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onClick={() => setHoveredIdx(isHovered ? null : idx)}
                  >
                    {isHovered && (
                      <div
                        className={`absolute z-50 bg-white text-[#0F172A] text-[11px] rounded-xl px-3 py-2.5 shadow-xl whitespace-nowrap pointer-events-none border border-[#CBD5E1] ${alignClass} ${
                          isNearTop ? "top-8" : "-top-20"
                        }`}
                      >
                        <p className="font-bold text-[#0F172A] pb-1 mb-1 border-b border-[#E2E8F0] text-[11px]">
                          {item.subLabel || item.label}
                        </p>
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between gap-4">
                            <span className="inline-flex items-center gap-1.5 text-[#334155]">
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: primaryColor }}
                              />
                              <span>{item.tooltipPrimaryLabel}</span>
                            </span>
                            <span className="font-mono font-bold tabular-nums text-[#0F172A]">
                              {prefix}
                              {item.primaryValue.toLocaleString("en-US")}
                            </span>
                          </div>
                          {secondaryLegendLabel && item.tooltipSecondaryLabel && (
                            <div className="flex items-center justify-between gap-4">
                              <span className="inline-flex items-center gap-1.5 text-[#334155]">
                                <span
                                  className="w-2 h-2 rounded-full"
                                  style={{ backgroundColor: secondaryColor }}
                                />
                                <span>{item.tooltipSecondaryLabel}</span>
                              </span>
                              <span className="font-mono font-bold tabular-nums text-[#0F172A]">
                                {prefix}
                                {(item.secondaryValue || 0).toLocaleString("en-US")}
                              </span>
                            </div>
                          )}
                          {showSumInTooltip && hasSecondary && (
                            <div className="flex items-center justify-between gap-4 pt-1 mt-0.5 border-t border-[#E2E8F0] font-bold">
                              <span className="text-[#64748B]">Total</span>
                              <span className="font-mono tabular-nums text-[#065F46]">
                                {prefix}
                                {(item.primaryValue + (item.secondaryValue || 0)).toLocaleString("en-US")}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2.5 pl-10 sm:pl-11 select-none shrink-0">
          {data.map((item, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <span
                key={`label-${item.key}`}
                className={`text-[10px] font-mono tabular-nums leading-none transition-colors text-center flex-1 truncate px-0.5 ${
                  isHovered ? "text-[#0F172A] font-bold" : "text-[#64748B] font-medium"
                }`}
              >
                {item.label}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export const VertixCapsuleBarChart = VertixLineChart;

/* ============================================================================
   METALIC SEMI-DONUT GAUGE CHART (Matches Screenshots 1 & 3)
   ============================================================================ */
export interface SemiDonutSegment {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface MetalicSemiDonutGaugeProps {
  segments: SemiDonutSegment[];
  centerLabel: string;
  centerValue: number;
  currencyPrefix?: string;
  decimals?: number;
  isCount?: boolean;
}

export function MetalicSemiDonutGauge({
  segments,
  centerLabel,
  centerValue,
  currencyPrefix = "₡",
  decimals = 0,
  isCount = false,
}: MetalicSemiDonutGaugeProps) {
  const [anim, setAnim] = useState(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced) {
      setAnim(1);
      return;
    }
    setAnim(0);
    const start = performance.now();
    let raf: number | null = null;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 560);
      setAnim(1 - Math.pow(1 - p, 3));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      if (raf !== null) cancelAnimationFrame(raf);
    };
  }, [centerValue, segments.length]);

  const positiveSegments = segments.filter((s) => s.value > 0);
  const total = positiveSegments.reduce((acc, s) => acc + s.value, 0);

  const radius = 84;
  const cx = 110;
  const cy = 104;
  const strokeWidth = 22;
  const halfCircumference = Math.PI * radius;

  let cumulativeFraction = 0;

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="relative flex flex-col items-center justify-center pt-1">
        <svg viewBox="0 0 220 120" className="w-full max-w-[240px] overflow-visible">
          {/* Base background track */}
          <path
            d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
            fill="none"
            stroke="#F1F5F9"
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
          />

          {total > 0 &&
            positiveSegments.map((seg) => {
              const frac = seg.value / total;
              const segLen = Math.max(0, frac * halfCircumference - (positiveSegments.length > 1 ? 2.5 : 0));
              const offset = halfCircumference * (1 - cumulativeFraction * anim);
              const visibleLen = segLen * anim;
              cumulativeFraction += frac;

              return (
                <path
                  key={seg.key}
                  d={`M ${cx - radius} ${cy} A ${radius} ${radius} 0 0 1 ${cx + radius} ${cy}`}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${visibleLen} ${halfCircumference * 2}`}
                  strokeDashoffset={offset - halfCircumference}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>

        <div className="-mt-11 text-center">
          <span className="text-[11px] font-medium text-[#64748B] block">{centerLabel}</span>
          <AnimatedStatNumber
            value={centerValue}
            prefix={isCount ? "" : currencyPrefix}
            decimals={isCount ? 0 : decimals}
            className="text-lg sm:text-xl font-bold text-[#0F172A] block mt-0.5"
          />
        </div>
      </div>

      {/* Legend Rows */}
      <div className="mt-4 pt-3 border-t border-[#E2E8F0] space-y-2">
        {segments.map((seg) => {
          const pct = total > 0 ? Math.round((Math.max(0, seg.value) / total) * 100) : 0;
          return (
            <div key={seg.key} className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: seg.color }}
                />
                <span className="text-[#334155] font-medium truncate">{seg.label}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                <span className="text-[#0F172A] font-semibold">
                  {isCount ? "" : currencyPrefix}
                  {seg.value.toLocaleString("en-US", {
                    minimumFractionDigits: isCount ? 0 : decimals,
                    maximumFractionDigits: isCount ? 0 : decimals,
                  })}
                </span>
                <span className="text-[#64748B] text-[11px] w-9 text-right">{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ============================================================================
   METALIC GROUPED BAR COMPARATOR CHART (Multi-Month Taxes / Revenue vs Costs)
   ============================================================================ */
export interface ComparisonBarItem {
  key: string;
  label: string;
  firstValue: number;
  secondValue: number;
}

interface MetalicGroupedBarChartProps {
  items: ComparisonBarItem[];
  firstLabel: string;
  secondLabel: string;
  firstColor?: string;
  secondColor?: string;
  currencyPrefix?: string;
}

export function MetalicGroupedBarChart({
  items,
  firstLabel,
  secondLabel,
  firstColor = "#C02030",
  secondColor = "#059669",
  currencyPrefix = "₡",
}: MetalicGroupedBarChartProps) {
  const [grown, setGrown] = useState(false);

  useEffect(() => {
    setGrown(false);
    const t = setTimeout(() => setGrown(true), 40);
    return () => clearTimeout(t);
  }, [items.length, firstLabel, secondLabel]);

  const maxVal = Math.max(
    1,
    ...items.map((i) => Math.max(i.firstValue, i.secondValue))
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-end gap-4 text-[11px] font-semibold text-[#334155]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: firstColor }} />
          <span>{firstLabel}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: secondColor }} />
          <span>{secondLabel}</span>
        </span>
      </div>

      <div className="h-48 flex items-end gap-2 sm:gap-4 pt-4 pb-1 px-2 border-b border-[#E2E8F0]">
        {items.map((item, idx) => {
          const h1 = Math.round((Math.max(0, item.firstValue) / maxVal) * 100);
          const h2 = Math.round((Math.max(0, item.secondValue) / maxVal) * 100);
          return (
            <div
              key={item.key}
              className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1.5 group relative"
            >
              {/* Hover summary card */}
              <div className="opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none absolute -top-2 z-20 bg-white border border-[#CBD5E1] shadow-lg rounded-lg px-2.5 py-1.5 text-[10px] whitespace-nowrap">
                <div className="font-bold text-[#0F172A] mb-0.5">{item.label}</div>
                <div className="font-mono tabular-nums" style={{ color: firstColor }}>
                  {firstLabel}: {currencyPrefix}
                  {Math.round(item.firstValue).toLocaleString("en-US")}
                </div>
                <div className="font-mono tabular-nums" style={{ color: secondColor }}>
                  {secondLabel}: {currencyPrefix}
                  {Math.round(item.secondValue).toLocaleString("en-US")}
                </div>
              </div>

              <div className="w-full max-w-[44px] flex-1 flex items-end justify-center gap-1">
                <div
                  className="flex-1 rounded-t-md transition-all duration-500 ease-out"
                  style={{
                    backgroundColor: firstColor,
                    height: grown ? `${Math.max(item.firstValue > 0 ? 4 : 1, h1)}%` : "0%",
                    transitionDelay: `${idx * 30}ms`,
                  }}
                />
                <div
                  className="flex-1 rounded-t-md transition-all duration-500 ease-out"
                  style={{
                    backgroundColor: secondColor,
                    height: grown ? `${Math.max(item.secondValue > 0 ? 4 : 1, h2)}%` : "0%",
                    transitionDelay: `${idx * 30 + 20}ms`,
                  }}
                />
              </div>
              <span className="text-[10px] font-mono tabular-nums text-[#64748B] truncate max-w-full">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
