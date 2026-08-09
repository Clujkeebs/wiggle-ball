// The classic DMG-01 Game Boy LCD only ever drew 4 shades of green. Every
// other color in the game gets quantized down into this set so the whole
// thing reads as one real dot-matrix screen instead of a themed skin.
window.WB = window.WB || {};

WB.GB = (function () {
  // darkest -> lightest, matching real Game Boy DMG hardware shades
  const DARKEST = '#0f380f';
  const DARK = '#306230';
  const LIGHT = '#8bac0f';
  const LIGHTEST = '#9bbc0f';
  const SHADES = [DARKEST, DARK, LIGHT, LIGHTEST];

  function hexToRgb(hex) {
    let h = hex.replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }

  function luminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  // Reduce any color down to the nearest of the 4 real shades. `half` can
  // clamp the result to the darker or lighter pair, so callers can keep a
  // color legible against a background they know is light or dark.
  function quantize(hex, half) {
    const lum = luminance(hex);
    let idx = lum < 64 ? 0 : lum < 128 ? 1 : lum < 192 ? 2 : 3;
    if (half === 'dark' && idx > 1) idx = 1;
    if (half === 'light' && idx < 2) idx = 2;
    return SHADES[idx];
  }

  return { DARKEST, DARK, LIGHT, LIGHTEST, SHADES, quantize };
})();
