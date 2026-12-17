/**
 * Shared perceptual thermal color scale for both 2D Canvas & 3D WebGL textures.
 * Maps winter indoor comfort temperatures (8°C cold draft .. 28°C hearth warmth)
 * to Glacier Teal -> Cool Indigo -> Warm Amber -> Marigold Ember.
 */
export function tempToRgb(tempC: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, (tempC - 9) / 18)); // 9°C..27°C normalized

  const stops: Array<[number, [number, number, number]]> = [
    [0.0, [26, 98, 138]],    // 9°C: Cold glacier teal-blue
    [0.28, [44, 146, 174]],  // 14°C: Winter draft cyan
    [0.48, [68, 102, 134]],  // 17.6°C: Cool borderline slate
    [0.62, [158, 128, 76]],  // 20.1°C: Mild warm amber
    [0.78, [224, 152, 46]],  // 23°C: Cozy marigold comfort
    [1.0, [240, 108, 42]],   // 27°C+: Radiant brazier ember
  ];

  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t >= t0 && t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return [
        Math.round(c0[0] + (c1[0] - c0[0]) * f),
        Math.round(c0[1] + (c1[1] - c0[1]) * f),
        Math.round(c0[2] + (c1[2] - c0[2]) * f),
      ];
    }
  }
  return stops[stops.length - 1][1];
}

export function tempToCss(tempC: number, alpha = 1): string {
  const [r, g, b] = tempToRgb(tempC);
  return alpha === 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
