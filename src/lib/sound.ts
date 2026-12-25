"use client";
let ctx: AudioContext | null = null;

/** Browsers only allow sound after a tap, so call this from the first one. */
export function unlockSound() {
  try { ctx ??= new AudioContext(); if (ctx.state === "suspended") void ctx.resume(); } catch { /* no audio */ }
}
function note(freq: number, at: number, length: number) {
  if (!ctx) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain(), t = ctx.currentTime + at;
  osc.type = "triangle"; osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.35, t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(gain).connect(ctx.destination); osc.start(t); osc.stop(t + length);
}
export const chime = {
  order: () => { note(784, 0, 0.35); note(988, 0.13, 0.35); note(1319, 0.26, 0.6); },
  call: () => { note(1319, 0, 0.5); note(1319, 0.22, 0.6); },
};
