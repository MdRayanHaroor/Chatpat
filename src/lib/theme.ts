"use client";
import { useLayoutEffect } from "react";

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = channels(hex).map((c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

/** Whichever of ink or white is easier to read on the colour an owner picked. */
export const textOn = (hex: string) => (contrast(hex, "#2a1533") >= contrast(hex, "#ffffff") ? "#2a1533" : "#ffffff");
export const darker = (hex: string, by = 0.76) => "#" + channels(hex).map((c) => Math.round(c * by).toString(16).padStart(2, "0")).join("");

/** Repaint the app in a restaurant's colour while it is on screen. */
export function useTheme(hex: string | null) {
  useLayoutEffect(() => {
    if (!hex || !/^#[0-9a-f]{6}$/.test(hex)) return;
    const root = document.documentElement.style;
    root.setProperty("--color-brand", hex);
    root.setProperty("--color-brand-deep", darker(hex));
    root.setProperty("--color-on-brand", textOn(hex));
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", hex);
    return () => { for (const v of ["--color-brand", "--color-brand-deep", "--color-on-brand"]) root.removeProperty(v); };
  }, [hex]);
}

export const THEMES = ["#ffb200", "#f26b1d", "#d7263d", "#c2185b", "#7b3fa0", "#2557a7", "#0d8a8a", "#0f7b55", "#6b4a2f", "#2a1533"];
