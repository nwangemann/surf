// Measures what a frame of the game costs (ADR 9's budgets): builds the app, serves it, runs the
// fixture ride with the autopilot riding in headless Chromium on this machine's GPU, and prints the frame's script
// time, its drawing time, the frame intervals, the draw calls and the triangles.
//
// Usage: npm run measure [-- --throttle=4] [--seconds=10] [--query='t=28']
//   --throttle  slow the page's processor by this factor (4 is roughly a mid-range phone)
//   --seconds   how long to measure, after two seconds of warm-up
//   --query     the game's URL parameters. Default: the fixture ride from 20 s, ridden by the autopilot
//   --scale     hold the scene at this scale, 0.5 to 1 (adds `scale=`), instead of letting
//               dynamic resolution choose
//   --viewport  the page's size in CSS pixels, at two device pixels each. Default 390x844. A
//               larger one stands in for a slower GPU: 780x1688 is four times the pixels
//   --list      measure the song list's preview instead of a ride (opens `?list=1`, no start
//               button; the preview's canvas is the one watched)
//   --alloc     also sample what the page allocates while it plays, by function (builds
//               unminified so the names can be read)
//   --profile   also sample where the processor's time goes while it plays, by function
//               (unminified too). The sampling itself slows the frame a little
//
// "Script" is the time the frame's callback takes: the simulation, laying out the scene and
// handing the draw calls over. "Drawing" is the wait that follows until the GPU has finished
// them: one pixel is read back, which cannot return sooner. It needs a real GPU: on a software
// renderer the numbers say nothing about a phone.
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';

const PORT = 4188;
const args = process.argv.slice(2);
const option = (name: string, fallback: string) =>
  args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const throttle = Number(option('throttle', '1'));
const seconds = Number(option('seconds', '10'));
const held = option('scale', '');
const [width = 390, height = 844] = option('viewport', '390x844').split('x').map(Number);
const alloc = args.includes('--alloc');
const list = args.includes('--list');
const profile = args.includes('--profile');
const query = `${option('query', list ? 'list=1' : 'bot=1&t=20')}${held ? `&scale=${held}` : ''}`;

// Runs in the page before the app: counts draws and times each frame. It keeps its numbers in
// arrays made once, so it adds nothing to what the page allocates.
const PROBE = `(() => {
  const SIZE = 1 << 16;
  const frames = {
    n: 0,
    script: new Float32Array(SIZE),
    drawing: new Float32Array(SIZE),
    gaps: new Float32Array(SIZE),
    draws: new Float32Array(SIZE),
    triangles: new Float32Array(SIZE),
  };
  window.__frames = frames;
  // How long a fixed piece of arithmetic takes, to see the processor throttle at work.
  window.__spin = () => {
    const start = performance.now();
    let x = 0;
    for (let i = 0; i < 2e7; i++) x += Math.sqrt(i);
    return performance.now() - start + (x > 0 ? 0 : 1);
  };
  let gl = null, draws = 0, triangles = 0, last = 0;
  const pixel = new Uint8Array(4);
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    const context = getContext.call(this, type, ...rest);
    if (context && type === 'webgl2' && !context.__probed) {
      context.__probed = true;
      gl = context;
      const drawElements = context.drawElements.bind(context);
      context.drawElements = (mode, n, type, offset) => {
        draws++;
        if (mode === context.TRIANGLES) triangles += n / 3;
        drawElements(mode, n, type, offset);
      };
      const drawArrays = context.drawArrays.bind(context);
      context.drawArrays = (mode, first, n) => {
        draws++;
        if (mode === context.TRIANGLES) triangles += n / 3;
        drawArrays(mode, first, n);
      };
      const drawElementsInstanced = context.drawElementsInstanced.bind(context);
      context.drawElementsInstanced = (mode, n, type, offset, instances) => {
        draws++;
        if (mode === context.TRIANGLES) triangles += (n / 3) * instances;
        drawElementsInstanced(mode, n, type, offset, instances);
      };
      const drawArraysInstanced = context.drawArraysInstanced.bind(context);
      context.drawArraysInstanced = (mode, first, n, instances) => {
        draws++;
        if (mode === context.TRIANGLES) triangles += (n / 3) * instances;
        drawArraysInstanced(mode, first, n, instances);
      };
    }
    return context;
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    raf((now) => {
      const start = performance.now();
      draws = 0;
      triangles = 0;
      callback(now);
      if (draws === 0 || frames.n >= SIZE) return;
      const handed = performance.now();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const i = frames.n++;
      frames.script[i] = handed - start;
      frames.drawing[i] = performance.now() - handed;
      frames.gaps[i] = last ? now - last : 0;
      frames.draws[i] = draws;
      frames.triangles[i] = triangles;
      last = now;
    });
})();`;

interface Frames {
  script: number[];
  drawing: number[];
  gaps: number[];
  draws: number[];
  triangles: number[];
}

/** A node of the processor profile, as the DevTools protocol gives it. */
interface CpuNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
}

/** A node of the sampling heap profile, as the DevTools protocol gives it. */
interface HeapNode {
  callFrame: { functionName: string; url: string; lineNumber: number };
  selfSize: number;
  children: HeapNode[];
}

const at = (values: readonly number[], share: number) =>
  values.toSorted((a, b) => a - b)[
    Math.min(values.length - 1, Math.floor(values.length * share))
  ] ?? 0;
const ms = (value: number) => `${value.toFixed(1)} ms`;
const spread = (values: readonly number[]) =>
  `median ${ms(at(values, 0.5))}   95% ${ms(at(values, 0.95))}   worst ${ms(at(values, 1))}`;

await build({ logLevel: 'warn', ...(alloc || profile ? { build: { minify: false } } : {}) });
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'warn' });
const browser = await chromium.launch({
  args: [
    '--use-angle=metal',
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: true,
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await page.addInitScript(PROBE);
  await page.goto(`http://localhost:${PORT}/?${query}`);
  const spinBefore = (await page.evaluate('window.__spin()')) as number;
  if (list) {
    await page.waitForSelector('canvas.menu-preview[data-preview=riding]', { timeout: 30_000 });
  } else {
    await page.getByRole('button', { name: 'Tap to start' }).click();
    await page.waitForSelector('main[data-phase=playing]', { timeout: 30_000 });
  }
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await page.waitForTimeout(2000);
  if (alloc) await cdp.send('HeapProfiler.startSampling', { samplingInterval: 512 });
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  await page.evaluate('window.__frames.n = 0');
  // The scene scale, read twice a second: what dynamic resolution did.
  const canvas = page.locator(list ? 'canvas.menu-preview' : 'canvas.game-canvas');
  const scales: string[] = [];
  for (let elapsed = 0; elapsed < seconds; elapsed += 0.5) {
    await page.waitForTimeout(500);
    const now = (await canvas.getAttribute('data-scale')) ?? '1';
    if (scales.at(-1) !== now) scales.push(now);
  }
  const frames = (await page.evaluate(`(() => {
    const f = window.__frames;
    const out = {};
    for (const key of ['script', 'drawing', 'gaps', 'draws', 'triangles']) {
      out[key] = Array.from(f[key].subarray(key === 'gaps' ? 1 : 0, f.n));
    }
    return out;
  })()`)) as Frames;
  const cpu = profile
    ? ((await cdp.send('Profiler.stop')) as unknown as {
        profile: { nodes: CpuNode[]; samples: number[]; timeDeltas: number[] };
      })
    : null;
  const heap = alloc
    ? ((await cdp.send('HeapProfiler.stopSampling')) as unknown as { profile: { head: HeapNode } })
    : null;
  const phase = list ? 'list' : await page.locator('main.game').getAttribute('data-phase');
  const spinAfter = (await page.evaluate('window.__spin()')) as number;
  const renderer = (await page.evaluate(`(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
    return gl && info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  })()`)) as string;

  const count = frames.script.length;
  if (count === 0) throw new Error('No frames were drawn.');
  const slow = frames.gaps.filter((gap) => gap > 1000 / 60 + 4).length;
  console.log(
    `?${query}   ${width * 2} × ${height * 2} pixels   ${seconds} s   ${count} frames   scene scale: ${scales.join(' → ')}${held ? ' (held)' : ''}   phase: ${phase ?? '?'}`,
  );
  console.log(`GPU: ${renderer}`);
  console.log(
    `processor ×${throttle} asked; a fixed sum took ${ms(spinBefore)} before and ${ms(spinAfter)} after (×${(spinAfter / spinBefore).toFixed(1)})`,
  );
  console.log(`script          ${spread(frames.script)}`);
  console.log(`drawing         ${spread(frames.drawing)}`);
  console.log(
    `frame interval  median ${ms(at(frames.gaps, 0.5))}   95% ${ms(at(frames.gaps, 0.95))}   over 20.7 ms: ${slow} of ${frames.gaps.length}`,
  );
  console.log(
    `draw calls      ${at(frames.draws, 1)} at most   triangles ${Math.round(at(frames.triangles, 1)).toLocaleString('en')} at most`,
  );

  if (cpu) {
    // Sampled time by the function it was spent in itself, longest first.
    const { nodes, samples, timeDeltas } = cpu.profile;
    const names = new Map<number, string>();
    for (const node of nodes) {
      const { functionName, url, lineNumber } = node.callFrame;
      names.set(
        node.id,
        `${functionName || '(anonymous)'}  ${url.split('/').at(-1) ?? ''}:${lineNumber + 1}`,
      );
    }
    const by = new Map<string, number>();
    samples.forEach((id, i) => {
      const where = names.get(id) ?? '?';
      by.set(where, (by.get(where) ?? 0) + (timeDeltas[i] ?? 0) / 1000);
    });
    console.log('processor time a frame, by function:');
    for (const [where, time] of [...by].toSorted((a, b) => b[1] - a[1]).slice(0, 16)) {
      console.log(`  ${(time / count).toFixed(2).padStart(6)} ms  ${where}`);
    }
  }

  if (heap) {
    // Sampled bytes by the function that allocated them, largest first.
    const by = new Map<string, number>();
    const walk = (node: HeapNode) => {
      if (node.selfSize > 0) {
        const { functionName, url, lineNumber } = node.callFrame;
        const where = `${functionName || '(anonymous)'}  ${url.split('/').at(-1) ?? ''}:${lineNumber + 1}`;
        by.set(where, (by.get(where) ?? 0) + node.selfSize);
      }
      node.children.forEach(walk);
    };
    walk(heap.profile.head);
    const total = [...by.values()].reduce((sum, bytes) => sum + bytes, 0);
    console.log(
      `allocated       ${Math.round(total / 1024).toLocaleString('en')} KB sampled, ${Math.round(total / count)} bytes a frame`,
    );
    for (const [where, bytes] of [...by].toSorted((a, b) => b[1] - a[1]).slice(0, 12)) {
      console.log(`  ${String(Math.round(bytes / count)).padStart(6)} bytes a frame  ${where}`);
    }
  }
} finally {
  await browser.close();
  await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
}
