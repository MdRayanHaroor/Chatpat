"use client";
import QRCode from "qrcode";
import { textOn } from "./theme";

/** `site` is the address the platform owner saved. Until then, use wherever the app is running. */
export const baseUrl = (site: string) => site || window.location.origin;
export const qrUrl = (site: string, code: string) => `${baseUrl(site)}/q/${code}`;
/** An address that will not survive on a printed sticker. */
export const isTemporaryAddress = (url: string) => !/^https:\/\//.test(url) || /localhost|127\.0\.0\.1|-git-|-[a-z0-9]{9}-/.test(url);

type Look = { name: string; emoji: string; logo_url: string; theme_color: string };

const loadLogo = (url: string) => new Promise<HTMLImageElement | null>((done) => {
  if (!url) return done(null);
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => done(img);
  img.onerror = () => done(null);
  img.src = url;
});

/** Draws a print-ready 900 x 1200 sticker. The QR itself is always dark on white so any phone reads it. */
export async function drawSticker(url: string, code: string, look: Look, tableLabel?: string) {
  const [logo] = await Promise.all([loadLogo(look.logo_url), document.fonts.load('800 80px "Baloo 2 Variable"'), document.fonts.load('600 34px "Hind"')]);
  const canvas = document.createElement("canvas");
  canvas.width = 900; canvas.height = 1200;
  const c = canvas.getContext("2d")!;
  const on = textOn(look.theme_color);
  c.fillStyle = look.theme_color; c.fillRect(0, 0, 900, 1200);
  c.fillStyle = "#fff"; c.beginPath(); c.arc(450, 118, 78, 0, 7); c.fill();
  c.textAlign = "center"; c.textBaseline = "middle";
  if (logo) {
    const s = 156 / Math.max(logo.width, logo.height), w = logo.width * s, h = logo.height * s;
    c.save(); c.beginPath(); c.arc(450, 118, 76, 0, 7); c.clip(); c.drawImage(logo, 450 - w / 2, 118 - h / 2, w, h); c.restore();
  } else { c.font = "92px sans-serif"; c.fillText(look.emoji, 450, 124); }
  c.fillStyle = on;
  let size = 76;
  const font = () => { c.font = `800 ${size}px "Baloo 2 Variable", sans-serif`; };
  font(); while (c.measureText(look.name).width > 800 && size > 30) { size -= 2; font(); }
  c.fillText(look.name, 450, 258);

  c.fillStyle = "#fff"; c.beginPath(); c.roundRect(130, 320, 640, 640, 56); c.fill();
  const qr = QRCode.create(url, { errorCorrectionLevel: "Q" });
  const n = qr.modules.size, cell = Math.floor(540 / n), start = 450 - (cell * n) / 2, top = 640 - (cell * n) / 2;
  c.fillStyle = "#1c0d23";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) c.fillRect(start + x * cell, top + y * cell, cell, cell);

  c.fillStyle = on;
  c.font = '800 66px "Baloo 2 Variable", sans-serif';
  c.fillText(tableLabel ? `Table ${tableLabel}` : "Scan to order", 450, 1034);
  c.font = '600 32px "Hind", sans-serif';
  c.fillText(tableLabel ? "Scan to order and pay" : "Menu, order and bill on your phone", 450, 1096);
  c.font = '600 24px "Hind", sans-serif'; c.globalAlpha = 0.85;
  c.fillText(code, 450, 1150);
  return canvas.toDataURL("image/png");
}
