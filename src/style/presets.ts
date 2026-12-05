export type FontId = 'itim' | 'sriracha';

export interface HandStyle {
  id: string;
  name: string;
  font: FontId;
  /** shear, positive leans right (tan of angle) */
  slant: number;
  /** max random rotation per cluster, degrees */
  wobble: number;
  /** max random baseline shift, fraction of size */
  bounce: number;
  /** max random size change, fraction */
  sizeJitter: number;
  /** extra space between clusters, fraction of size */
  tracking: number;
}

export const PRESETS: HandStyle[] = [
  { id: 'neat', name: 'เรียบร้อย', font: 'itim', slant: 0, wobble: 1, bounce: 0.01, sizeJitter: 0.02, tracking: 0.01 },
  { id: 'casual', name: 'สบาย ๆ', font: 'sriracha', slant: 0.04, wobble: 2.5, bounce: 0.025, sizeJitter: 0.04, tracking: 0.015 },
  { id: 'round', name: 'กลมน่ารัก', font: 'itim', slant: -0.03, wobble: 2, bounce: 0.02, sizeJitter: 0.05, tracking: 0.03 },
  { id: 'quick', name: 'เอียงเร็ว', font: 'sriracha', slant: 0.18, wobble: 2, bounce: 0.02, sizeJitter: 0.03, tracking: -0.01 },
  { id: 'messy', name: 'ยุ่งนิด ๆ', font: 'itim', slant: 0.08, wobble: 5, bounce: 0.045, sizeJitter: 0.08, tracking: 0.02 },
];

/** Small deterministic PRNG so the same text renders the same way in preview and in the PDF. */
export function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 0x100000000;
  };
}
