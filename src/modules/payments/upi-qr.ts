import QRCode from "qrcode";
import { UserFacingError } from "@/lib/errors";

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,64}$/;
const MAX_AMOUNT_MINOR = 100_000_000;
const QR_MARGIN_MODULES = 4;
const QR_MODULE_PX = 4;

export interface UpiDeepLinkInput {
  upiId: string;
  payeeName: string;
  amountMinor: number;
  orderRef: string;
  currency?: string;
}

function validateUpiId(rawUpiId: string): string {
  const clean = rawUpiId.trim();
  if (!UPI_VPA_REGEX.test(clean) || clean.includes("..")) {
    throw new UserFacingError("Invalid UPI ID format (expected handle@bank)");
  }
  const [handle, psp] = clean.split("@");
  if (
    !handle ||
    !psp ||
    handle.startsWith(".") ||
    handle.endsWith(".") ||
    psp.startsWith(".") ||
    psp.endsWith(".")
  ) {
    throw new UserFacingError("Invalid UPI ID format (expected handle@bank)");
  }
  return clean;
}

/**
 * Builds an NPCI-compatible amount-locked `upi://pay` deep link from integer minor units (paise).
 */
export function buildUpiDeepLink(input: UpiDeepLinkInput): string {
  const upiId = validateUpiId(input.upiId);
  const payeeName = input.payeeName.trim().slice(0, 80);
  if (!payeeName) {
    throw new UserFacingError("Payee name is required for UPI payment links");
  }

  const orderRef = input.orderRef.trim().slice(0, 64);
  if (!orderRef) {
    throw new UserFacingError("Order reference is required for UPI payment links");
  }

  const currency = (input.currency ?? "INR").trim().toUpperCase();
  if (currency !== "INR") {
    throw new UserFacingError("Direct UPI supports INR payments only");
  }

  if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0 || input.amountMinor > MAX_AMOUNT_MINOR) {
    throw new UserFacingError("UPI payment amount must be a positive integer in paise");
  }

  const amountMajor = (input.amountMinor / 100).toFixed(2);
  const params = [
    `pa=${encodeURIComponent(upiId)}`,
    `pn=${encodeURIComponent(payeeName)}`,
    `am=${amountMajor}`,
    `cu=INR`,
    `tn=${encodeURIComponent(orderRef)}`,
    `tr=${encodeURIComponent(orderRef)}`,
  ];

  return `upi://pay?${params.join("&")}`;
}

/**
 * Synchronously generates an XML-safe, standard-scannable SVG QR matrix for a `upi://pay` URI.
 */
export function renderUpiQrSvg(uri: string): string {
  const clean = typeof uri === "string" ? uri.trim() : "";
  if (!clean || !clean.startsWith("upi://pay?") || clean.length > 1024) {
    throw new UserFacingError("Valid upi://pay URI is required to render QR code");
  }

  const qr = QRCode.create(clean, { errorCorrectionLevel: "M" });
  const moduleCount = qr.modules.size;
  const totalModules = moduleCount + QR_MARGIN_MODULES * 2;
  const pixelSize = totalModules * QR_MODULE_PX;

  const rects: string[] = [
    `<rect width="${totalModules}" height="${totalModules}" fill="#FFFFFF"/>`,
  ];

  // Coalesce adjacent dark modules per row to keep generated SVG compact and crisp.
  for (let row = 0; row < moduleCount; row++) {
    let col = 0;
    while (col < moduleCount) {
      if (!qr.modules.get(row, col)) {
        col++;
        continue;
      }
      const startCol = col;
      while (col < moduleCount && qr.modules.get(row, col)) {
        col++;
      }
      const runWidth = col - startCol;
      rects.push(
        `<rect x="${startCol + QR_MARGIN_MODULES}" y="${row + QR_MARGIN_MODULES}" width="${runWidth}" height="1" fill="#000000"/>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="UPI Payment QR Code" shape-rendering="crispEdges">${rects.join("")}</svg>`;
}
