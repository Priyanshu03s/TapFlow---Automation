"use client";

import QRCode from "qrcode";
import { Check, Copy, Download, X } from "lucide-react";
import { useMemo } from "react";
import { renderStorefrontQrSvg } from "@/modules/storefront/settings";

interface StorefrontQrPopoverProps {
  workspaceHandle: string;
  accentHex: string;
  copied: boolean;
  onCopyLink: () => Promise<void>;
  onClose: () => void;
  onStatusMessage: (msg: string) => void;
}

export function StorefrontQrPopover({
  workspaceHandle,
  accentHex,
  copied,
  onCopyLink,
  onClose,
  onStatusMessage,
}: StorefrontQrPopoverProps) {
  const storefrontUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/@${workspaceHandle}`
      : `https://tapflow.bio/@${workspaceHandle}`;

  const qrMatrix = useMemo(() => {
    const qr = QRCode.create(storefrontUrl, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;
    const margin = 3;
    const total = size + margin * 2;
    const rects: Array<{ x: number; y: number; w: number }> = [];
    for (let row = 0; row < size; row++) {
      let col = 0;
      while (col < size) {
        if (!qr.modules.get(row, col)) {
          col++;
          continue;
        }
        const start = col;
        while (col < size && qr.modules.get(row, col)) col++;
        rects.push({ x: start + margin, y: row + margin, w: col - start });
      }
    }
    return { total, rects };
  }, [storefrontUrl]);

  function handleDownloadQrSvg() {
    const svgString = renderStorefrontQrSvg(storefrontUrl, {
      accentHex,
      label: `QR Code for @${workspaceHandle}`,
    });
    const blob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `tapflow-${workspaceHandle}-qr.svg`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onStatusMessage(`Downloaded scannable QR SVG for @${workspaceHandle}.`);
  }

  return (
    <section
      aria-label="Share storefront link and QR code"
      className="rounded-3xl border border-border bg-background p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Share @{workspaceHandle} Everywhere
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Add your direct URL to social bios, or print this scannable QR code on product cards and event slides.
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close share options"
          className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full border border-border bg-surface-subtle text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <div className="shrink-0 rounded-2xl border border-border bg-white p-3">
          <svg
            viewBox={`0 0 ${qrMatrix.total} ${qrMatrix.total}`}
            width={136}
            height={136}
            role="img"
            aria-label={`Scannable QR code for @${workspaceHandle}`}
            shapeRendering="crispEdges"
          >
            <rect width={qrMatrix.total} height={qrMatrix.total} fill="#FFFFFF" />
            {qrMatrix.rects.map((r, i) => (
              <rect
                key={i}
                x={r.x}
                y={r.y}
                width={r.w}
                height={1}
                fill={accentHex}
              />
            ))}
          </svg>
        </div>

        <div className="min-w-0 flex-1 space-y-3">
          <div className="rounded-2xl border border-border bg-surface-subtle px-3.5 py-2.5">
            <p className="text-[11px] font-medium text-muted-foreground">Your public link</p>
            <p className="mt-0.5 truncate font-mono text-xs font-semibold text-foreground">
              {storefrontUrl}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={onCopyLink}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copied Link</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy Storefront Link</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadQrSvg}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-border bg-background px-4 text-xs font-semibold text-foreground hover:bg-surface-subtle"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Download QR Code SVG</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
