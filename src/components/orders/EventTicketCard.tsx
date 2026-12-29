"use client";

import QRCode from "qrcode";
import { Calendar, Download, MapPin, Ticket } from "lucide-react";
import { useMemo } from "react";

interface EventTicketCardProps {
  orderId: string;
  productTitle: string;
  creatorDisplayName: string;
  buyerEmail: string;
  startsAt: string | null;
  location: string | null;
}

export function EventTicketCard({
  orderId,
  productTitle,
  creatorDisplayName,
  buyerEmail,
  startsAt,
  location,
}: EventTicketCardProps) {
  const qrMatrix = useMemo(() => {
    const payload = `tapflow:ticket:${orderId}:${buyerEmail}`;
    const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
    const size = qr.modules.size;
    const margin = 2;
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
  }, [orderId, buyerEmail]);

  function handleDownloadCalendarIcs() {
    const startDate = startsAt ? new Date(startsAt) : new Date(Date.now() + 86_400_000);
    const validStart = Number.isNaN(startDate.getTime())
      ? new Date(Date.now() + 86_400_000)
      : startDate;
    const endDate = new Date(validStart.getTime() + 60 * 60_000);

    const fmtIcs = (d: Date) => d.toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
    const safeSummary = productTitle.replace(/[\r\n,;]/g, " ");
    const safeLocation = (location || "Online Event").replace(/[\r\n,;]/g, " ");

    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//TapFlow//EventTicket//EN",
      "BEGIN:VEVENT",
      `UID:${orderId}@tapflow.bio`,
      `DTSTAMP:${fmtIcs(new Date())}`,
      `DTSTART:${fmtIcs(validStart)}`,
      `DTEND:${fmtIcs(endDate)}`,
      `SUMMARY:${safeSummary} (${creatorDisplayName})`,
      `LOCATION:${safeLocation}`,
      `DESCRIPTION:Ticket ID ${orderId} for ${buyerEmail}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `tapflow-ticket-${orderId}.ics`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section
      aria-label="Event pass and QR ticket"
      className="rounded-3xl border border-border bg-background p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-verified-surface px-3 py-1 font-mono text-xs font-semibold text-verified-ink">
            <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Verified Event Pass</span>
          </span>
          <h2 className="text-lg font-semibold text-foreground">{productTitle}</h2>
          <p className="font-mono text-xs text-muted-foreground">
            Attendee: <span className="text-foreground">{buyerEmail}</span> · Ticket #{orderId.slice(-8)}
          </p>

          <div className="space-y-1.5 pt-1 text-xs text-foreground">
            {startsAt ? (
              <p className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>{startsAt}</span>
              </p>
            ) : null}
            {location ? (
              <p className="flex items-center gap-2">
                <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>{location}</span>
              </p>
            ) : null}
          </div>

          <button
            type="button"
            onClick={handleDownloadCalendarIcs}
            className="mt-3 inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-border bg-surface-subtle px-4 text-xs font-semibold text-foreground hover:border-primary"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add to Calendar (.ics)</span>
          </button>
        </div>

        <div className="shrink-0 self-start rounded-2xl border border-border bg-white p-3 text-center">
          <svg
            viewBox={`0 0 ${qrMatrix.total} ${qrMatrix.total}`}
            width={132}
            height={132}
            role="img"
            aria-label={`Event check-in QR code for ticket ${orderId}`}
            shapeRendering="crispEdges"
          >
            <rect width={qrMatrix.total} height={qrMatrix.total} fill="#FFFFFF" />
            {qrMatrix.rects.map((r, i) => (
              <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill="#001389" />
            ))}
          </svg>
          <p className="mt-1.5 font-mono text-[10px] text-muted-foreground">Scan at Check-In</p>
        </div>
      </div>
    </section>
  );
}
