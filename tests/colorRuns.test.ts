import { describe, expect, it } from 'vitest';
import { bucketOf, inkColor, runsToBoxes, type TextRun } from '../src/pdf/colorRuns';

describe('colour names', () => {
  it.each([
    [[200, 20, 30], 'red'],
    [[20, 60, 200], 'blue'],
    [[20, 20, 25], 'black'],
    [[30, 150, 60], 'green'],
    [[130, 130, 130], 'gray'],
  ] as const)('%j → %s', (rgb, id) => expect(bucketOf([...rgb]).id).toBe(id));
});

describe('ink sampling', () => {
  it('ignores white paper and averages the ink', () => {
    const px = new Uint8ClampedArray([255, 255, 255, 255, 200, 0, 0, 255, 210, 10, 10, 255, 190, 0, 0, 255, 255, 255, 255, 255]);
    const c = inkColor(px)!;
    expect(bucketOf(c).id).toBe('red');
  });
  it('returns null for blank areas', () => expect(inkColor(new Uint8ClampedArray(16).fill(255))).toBeNull());
});

describe('runs → boxes', () => {
  const run = (page: number, x: number, y: number, w: number): TextRun => ({ page, x, y, w, h: 14, rgb: [200, 0, 0] });
  it('joins pieces on one line and stacked lines into one box, keeps far-apart answers separate', () => {
    const boxes = runsToBoxes([
      run(0, 70, 624, 120), run(0, 195, 624, 60), // one line, two pieces
      run(0, 70, 472, 300), run(0, 70, 452, 200), // two-line paragraph
      run(1, 70, 624, 100),
    ]);
    expect(boxes).toHaveLength(3);
    expect(boxes[0].page).toBe(0);
    expect(boxes[0].w).toBeGreaterThan(185);
    expect(boxes[1].h).toBeGreaterThan(30);
    expect(boxes[2].page).toBe(1);
  });
});
