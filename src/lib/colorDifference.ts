export type Triplet = [number, number, number];
const rad = (d: number) => d * Math.PI / 180;
const deg = (r: number) => r * 180 / Math.PI;

/** CIEDE2000 with unit lightness, chroma and hue weights. */
export function deltaE2000(a: Triplet, b: Triplet): number {
  const [L1, a1, b1] = a, [L2, a2, b2] = b;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cbar = (C1 + C2) / 2;
  const G = .5 * (1 - Math.sqrt(Cbar ** 7 / (Cbar ** 7 + 25 ** 7)));
  const ap1 = (1 + G) * a1, ap2 = (1 + G) * a2;
  const cp1 = Math.hypot(ap1, b1), cp2 = Math.hypot(ap2, b2);
  const hue = (x: number, y: number) => (deg(Math.atan2(y, x)) + 360) % 360;
  const h1 = cp1 === 0 ? 0 : hue(ap1, b1), h2 = cp2 === 0 ? 0 : hue(ap2, b2);
  const dL = L2 - L1, dC = cp2 - cp1;
  let dh = h2 - h1;
  if (cp1 * cp2 === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(cp1 * cp2) * Math.sin(rad(dh / 2));
  const lm = (L1 + L2) / 2, cm = (cp1 + cp2) / 2;
  let hm = (h1 + h2) / 2;
  if (cp1 * cp2 === 0) hm = h1 + h2;
  else if (Math.abs(h1 - h2) > 180) hm += h1 + h2 < 360 ? 180 : -180;
  const T = 1 - .17 * Math.cos(rad(hm - 30)) + .24 * Math.cos(rad(2 * hm))
    + .32 * Math.cos(rad(3 * hm + 6)) - .20 * Math.cos(rad(4 * hm - 63));
  const Sl = 1 + .015 * (lm - 50) ** 2 / Math.sqrt(20 + (lm - 50) ** 2);
  const Sc = 1 + .045 * cm, Sh = 1 + .015 * cm * T;
  const Rt = -2 * Math.sqrt(cm ** 7 / (cm ** 7 + 25 ** 7))
    * Math.sin(rad(60 * Math.exp(-(((hm - 275) / 25) ** 2))));
  const x = dL / Sl, y = dC / Sc, z = dH / Sh;
  return Math.sqrt(Math.max(0, x * x + y * y + z * z + Rt * y * z));
}

export function rmsDeltaE(errors: number[]): number {
  if (!errors.length) throw new Error('Select at least one angle.');
  return Math.sqrt(errors.reduce((sum, e) => sum + e * e, 0) / errors.length);
}

// Match the converter's XYZ-scaling adaptation: relative sample/illuminant XYZ maps to D65 sRGB.
export function rgbToTargetLab(rgb: Triplet): Triplet {
  const [r, g, b] = rgb.map(v => { const x = v / 255; return x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4; });
  const x = (.4124 * r + .3576 * g + .1805 * b) / .95047;
  const y = .2126 * r + .7152 * g + .0722 * b;
  const z = (.0193 * r + .1192 * g + .9505 * b) / 1.08883;
  const f = (t: number) => t > (6 / 29) ** 3 ? Math.cbrt(t) : t / (3 * (6 / 29) ** 2) + 4 / 29;
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

export function targetLabToRgb(lab: Triplet): { rgb: Triplet; clipped: boolean } {
  const fy = (lab[0] + 16) / 116, fx = fy + lab[1] / 500, fz = fy - lab[2] / 200;
  const inv = (t: number) => t > 6 / 29 ? t ** 3 : 3 * (6 / 29) ** 2 * (t - 4 / 29);
  const x = inv(fx) * .95047, y = inv(fy), z = inv(fz) * 1.08883;
  const linear = [3.2406 * x - 1.5372 * y - .4986 * z, -.9689 * x + 1.8758 * y + .0415 * z, .0557 * x - .2040 * y + 1.0570 * z];
  return { clipped: linear.some(v => v < -.0001 || v > 1.0001), rgb: linear.map(v => Math.round(255 * Math.max(0, Math.min(1, v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)))) as Triplet };
}
export const rgbHex = (rgb: Triplet) => '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
