"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";

interface ProColorPickerProps {
  label: string;
  value: string;
  disabled?: boolean;
  onChange: (hex: string) => void;
  quickSwatches?: readonly string[];
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const clean = hex.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(clean)) return { h: 215, s: 0.7, v: 0.8 };
  const r = parseInt(clean.slice(1, 3), 16) / 255;
  const g = parseInt(clean.slice(3, 5), 16) / 255;
  const b = parseInt(clean.slice(5, 7), 16) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : d / max;
  const v = max;
  return { h, s, v };
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (n: number) =>
    Math.round((n + m) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function ProColorPicker({
  label,
  value,
  disabled = false,
  onChange,
  quickSwatches,
}: ProColorPickerProps) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [hexDraft, setHexDraft] = useState(value.toUpperCase());
  const boardRef = useRef<HTMLDivElement>(null);

  const displayHex = /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : hexDraft;

  useEffect(() => {
    const clean = value.trim().toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(clean)) return;
    setHexDraft(clean);
    setHsv((prev) => {
      if (hsvToHex(prev.h, prev.s, prev.v) === clean) {
        return prev;
      }
      return hexToHsv(clean);
    });
  }, [value]);

  function updateFromBoard(clientX: number, clientY: number) {
    const el = boardRef.current;
    if (!el || disabled) return;
    const rect = el.getBoundingClientRect();
    const s = clamp01((clientX - rect.left) / Math.max(rect.width, 1));
    const v = 1 - clamp01((clientY - rect.top) / Math.max(rect.height, 1));
    const next = { ...hsv, s, v };
    setHsv(next);
    const nextHex = hsvToHex(next.h, next.s, next.v);
    setHexDraft(nextHex);
    onChange(nextHex);
  }

  function handlePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromBoard(e.clientX, e.clientY);
  }

  function handlePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (disabled || e.buttons !== 1) return;
    updateFromBoard(e.clientX, e.clientY);
  }

  function handleHueChange(nextHue: number) {
    if (disabled) return;
    const next = { ...hsv, h: nextHue };
    setHsv(next);
    const nextHex = hsvToHex(next.h, next.s, next.v);
    setHexDraft(nextHex);
    onChange(nextHex);
  }

  function handleHexInput(raw: string) {
    const upper = raw.toUpperCase();
    setHexDraft(upper);
    if (/^#[0-9A-F]{6}$/.test(upper)) {
      setHsv(hexToHsv(upper));
      onChange(upper);
    }
  }

  return (
    <div className="space-y-3">
      <div
        ref={boardRef}
        role="application"
        aria-label={`${label} saturation and brightness picker`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        className="relative h-36 w-full cursor-crosshair touch-none rounded-2xl border border-border select-none"
      >
        <div
          aria-hidden="true"
          style={{
            backgroundColor: `hsl(${hsv.h} 100% 50%)`,
            backgroundImage:
              "linear-gradient(to top, #000000, transparent), linear-gradient(to right, #ffffff, transparent)",
          }}
          className="absolute inset-0 overflow-hidden rounded-2xl"
        />
        <div
          aria-hidden="true"
          style={{
            left: `${Math.round(hsv.s * 100)}%`,
            top: `${Math.round((1 - hsv.v) * 100)}%`,
            backgroundColor: displayHex,
          }}
          className="pointer-events-none absolute z-10 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white shadow-md"
        />
      </div>

      <div>
        <label className="sr-only" htmlFor={`${label}-hue-slider`}>
          {label} hue
        </label>
        <input
          id={`${label}-hue-slider`}
          type="range"
          min={0}
          max={359}
          disabled={disabled}
          value={hsv.h}
          onChange={(e) => handleHueChange(Number(e.target.value))}
          style={{
            background:
              "linear-gradient(to right, #ef4444, #eab308, #22c55e, #06b6d4, #2563eb, #a855f7, #ef4444)",
          }}
          className="h-3.5 w-full cursor-pointer appearance-none rounded-full border border-border/60 accent-white"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <span
            style={{ backgroundColor: displayHex }}
            className="h-8 w-8 shrink-0 rounded-xl border border-border shadow-xs"
          />
          <input
            type="text"
            aria-label={`${label} hex value`}
            disabled={disabled}
            value={hexDraft}
            onChange={(e) => handleHexInput(e.target.value)}
            placeholder="#2F45FF"
            className="min-h-[38px] w-28 rounded-xl border border-border bg-background px-3 font-mono text-xs uppercase text-foreground"
          />
        </div>

        {quickSwatches && quickSwatches.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {quickSwatches.map((sw) => (
              <button
                key={sw}
                type="button"
                disabled={disabled}
                aria-label={`Select color ${sw}`}
                onClick={() => handleHexInput(sw)}
                style={{ backgroundColor: sw }}
                className="h-6 w-6 rounded-full border border-black/15 transition-transform hover:scale-110"
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
