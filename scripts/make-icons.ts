// Draws the app's icons and launch screens from the mark in public/favicon.svg, in headless
// Chromium. Re-run after changing the mark.
//
// - The web app (public/icons): the rounded mark at 192 and 512 px, a full-bleed one with the mark
//   inside the safe middle for Android's masks, and a full-bleed one at 180 px for iOS.
// - The iOS app (ios/App/App/Assets.xcassets): the icon at 1024 px, full-bleed with no clear
//   pixels (iOS rounds it), and the launch image, a square the launch screen crops to the phone.
// - The Android app (android/app/src/main/res): the launcher icons at each density (square, round,
//   and the foreground of the adaptive icon, whose ground is a colour), and the launch images.
//
// Usage: npm run icons
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { chromium } from '@playwright/test';

const mark = readFileSync('public/favicon.svg', 'utf8');
const ground = /fill="(#[0-9a-f]{6})"/i.exec(mark)?.[1] ?? '#000000';
/** The mark without its rounded square: the wave and the sun alone. */
const bare = mark.replace(/<rect[^>]*\/>/, '');

interface Picture {
  readonly path: string;
  readonly width: number;
  readonly height: number;
  /** The width of the mark as a share of the picture's shorter side. */
  readonly scale: number;
  /**
   * `rounded`: the mark with its own corners on a clear ground. `full`: the bare mark on the
   * ground colour, edge to edge. `round`: the same inside a circle. `clear`: the bare mark alone.
   */
  readonly kind: 'rounded' | 'full' | 'round' | 'clear';
}

const WEB = 'public/icons';
const IOS = 'ios/App/App/Assets.xcassets';
const RES = 'android/app/src/main/res';
/** Android's screen densities, as multiples of the base one. */
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
/** The launch images Capacitor's Android project holds: the short and long side at each density. */
const SPLASH = {
  mdpi: [320, 480],
  hdpi: [480, 800],
  xhdpi: [720, 1280],
  xxhdpi: [960, 1600],
  xxxhdpi: [1280, 1920],
};

const square = (path: string, size: number, kind: Picture['kind'], scale: number): Picture => ({
  path,
  width: size,
  height: size,
  kind,
  scale,
});

const PICTURES: Picture[] = [
  square(`${WEB}/icon-192.png`, 192, 'rounded', 1),
  square(`${WEB}/icon-512.png`, 512, 'rounded', 1),
  square(`${WEB}/icon-maskable-512.png`, 512, 'full', 0.72),
  square(`${WEB}/apple-touch-icon.png`, 180, 'full', 0.9),
  square(`${IOS}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 'full', 0.9),
  // The launch screen fills the phone with this square, so only its middle is seen.
  ...['', '-1', '-2'].map((n) =>
    square(`${IOS}/Splash.imageset/splash-2732x2732${n}.png`, 2732, 'full', 0.16),
  ),
  ...Object.entries(DENSITIES).flatMap(([density, times]) => [
    square(`${RES}/mipmap-${density}/ic_launcher.png`, 48 * times, 'rounded', 1),
    square(`${RES}/mipmap-${density}/ic_launcher_round.png`, 48 * times, 'round', 0.8),
    // An adaptive icon shows the middle two thirds of its foreground at most.
    square(`${RES}/mipmap-${density}/ic_launcher_foreground.png`, 108 * times, 'clear', 0.5),
  ]),
  ...Object.entries(SPLASH).flatMap(([density, [short = 0, long = 0]]): Picture[] => [
    {
      path: `${RES}/drawable-port-${density}/splash.png`,
      width: short,
      height: long,
      kind: 'full',
      scale: 0.4,
    },
    {
      path: `${RES}/drawable-land-${density}/splash.png`,
      width: long,
      height: short,
      kind: 'full',
      scale: 0.4,
    },
  ]),
  { path: `${RES}/drawable/splash.png`, width: 480, height: 320, kind: 'full', scale: 0.4 },
];

const browser = await chromium.launch();
try {
  for (const picture of PICTURES) {
    const { width, height, kind } = picture;
    const page = await browser.newPage({ viewport: { width, height } });
    const inner = Math.round(Math.min(width, height) * picture.scale);
    const clear = kind === 'rounded' || kind === 'clear' || kind === 'round';
    const disc = kind === 'round' ? `background:${ground};border-radius:50%;` : '';
    await page.setContent(
      `<body style="margin:0;height:100vh;background:${clear ? 'transparent' : ground}">` +
        `<div style="display:grid;place-items:center;height:100%;${disc}">` +
        `<div style="width:${inner}px;height:${inner}px">${kind === 'rounded' ? mark : bare}</div>` +
        `</div></body>`,
    );
    mkdirSync(dirname(picture.path), { recursive: true });
    writeFileSync(picture.path, await page.screenshot({ omitBackground: clear }));
    await page.close();
    console.log(picture.path);
  }
} finally {
  await browser.close();
}
