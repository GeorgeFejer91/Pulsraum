import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';

const site = process.argv[2] ?? '.';
const screenshots = process.env.PULSRAUM_VISUAL_DIR ?? '.for-ai-local/visual';
const contentTypes = { html: 'text/html', css: 'text/css', js: 'text/javascript', webp: 'image/webp', mp4: 'video/mp4', png: 'image/png', svg: 'image/svg+xml', blend: 'application/octet-stream' };
const server = createServer(async (request, response) => {
  const pathname = request.url === '/' ? '/index.html' : request.url;
  if (!/^\/(?:index\.html|styles\.css|site\.js|theme\.js|assets\/pretext\/[\w/-]+\.js|assets\/models\/polar-h10-worn\.blend|assets\/illustrations\/(?:polar-h10(?:-breathing)?\.webp|polar-h10-worn\.mp4|(?:polar-stream|excite-o-meter)-logo\.png|vernier-go-direct-spirometer\.svg|breathing-validation\.webp|(?:signals|overview-icons|polar-plane|polar-stream-mini|breathing-benchmark|polar-plane-logo|ec-gaming-logo)\.svg)|assets\/team\/[\w-]+\.(?:webp|png|svg))$/.test(pathname)) {
    response.writeHead(404).end();
    return;
  }
  try {
    const contents = await readFile(join(site, pathname));
    response.writeHead(200, { 'Content-Type': contentTypes[pathname.split('.').at(-1)] });
    response.end(contents);
  } catch {
    response.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = process.env.PULSRAUM_VISUAL_URL ?? `http://127.0.0.1:${server.address().port}/`;

async function checkEcgBelt(drawing) {
  const belt = drawing.locator('.device > g').first();
  const poses = [];
  // The lettering is unlit at both times. The entire strap should look identical.
  for (const ms of [0, 1900]) {
    await drawing.evaluate(async (svg, time) => {
      for (const animation of svg.getAnimations({ subtree: true })) {
        animation.pause();
        await animation.ready;
        animation.currentTime = time;
      }
    }, ms);
    poses.push(await belt.screenshot());
      }
  assert.ok(poses[0].equals(poses[1]), 'Breathing motion must be absent from the ECG strap');
}

async function checkRespirationBelt(belt) {
  const { frames, skew } = await belt.evaluate(async svg => {
    const clock = svg.getAnimations()[0];
    const trace = svg.closest('.signal-readout').querySelector('.signal-trace').getAnimations()[0];
    const skew = clock.startTime - trace.startTime;
    clock.pause();
    await clock.ready;
    const frames = [0, .04, .083, .12, .17].map(fraction => {
      clock.currentTime = fraction * clock.effect.getTiming().duration;
      const transform = getComputedStyle(svg.querySelector('.h10-belt-frames')).transform;
      return { tile: -new DOMMatrix(transform).f / 140, lungs: svg.querySelector('.belt-lungs').getBoundingClientRect().width };
    });
    clock.play();
    return { frames, skew };
  });
  assert.ok(Math.abs(skew) <= 1, 'The respiration belt must follow the displayed trace');
  const [start, rising, full, falling, rest] = frames;
  assert.equal(full.tile, 48);
  assert.equal(Math.abs(rest.tile), 0);
  for (const part of ['tile', 'lungs']) {
    assert.ok(start[part] < rising[part] && rising[part] < full[part]);
    assert.ok(full[part] > falling[part] && falling[part] > rest[part]);
  }
}

async function checkLocalRecording(drawing) {
  const frames = await drawing.evaluate(async svg => {
    const animations = svg.getAnimations({ subtree: true });
    animations.forEach(animation => animation.pause());
    await Promise.all(animations.map(animation => animation.ready));
    const style = selector => getComputedStyle(svg.querySelector(selector));
    return [.04, .23, .46, .58, .65, .98, 1.01].map(fraction => {
      for (const animation of animations) animation.currentTime = fraction * animation.effect.getTiming().duration;
      return {
        packet: new DOMMatrix(style('.sync-packet').transform).e,
        trace: parseFloat(style('.sync-received').strokeDashoffset),
        rates: Number(style('.metric-values').opacity),
        gap: Number(style('.recording-gap').opacity),
        neutral: Number(style('.neutral-mouth').opacity),
        smile: Number(style('.smile').opacity),
      };
    });
  });
  const [start, received, rates, gap, reaction, fading, restart] = frames;
  assert.ok(start.packet < received.packet && start.trace === 100 && start.rates === 0);
  assert.ok(rates.trace === 0 && rates.rates === 1 && rates.gap === 0);
  assert.ok(gap.rates === 1 && gap.gap === 1 && restart.gap === 0);
  for (const waiting of [start, received, rates, gap, fading, restart]) {
    assert.ok(waiting.neutral === 1 && waiting.smile === 0, 'Keep a neutral expression before the reaction and on reset');
  }
  assert.ok(reaction.rates === 1 && reaction.gap === 1 && reaction.smile === 1 && reaction.neutral === 0,
    'The reader smiles after the example results are visible');
}

async function checkOvernightRecording(drawing) {
  const frames = await drawing.evaluate(async svg => {
    const animations = svg.getAnimations({ subtree: true });
    animations.forEach(animation => animation.pause());
    await Promise.all(animations.map(animation => animation.ready));
    const period = animations[0].effect.getTiming().duration;
    return [0, .5, 1].map(fraction => {
      for (const animation of animations) animation.currentTime = period * fraction;
      const scale = selector => new DOMMatrix(getComputedStyle(svg.querySelector(selector)).transform);
      return { sweep: scale('.night-sweep').a, chest: scale('.sleep-breath').d };
    });
  });
  const [start, peak, next] = frames;
  assert.ok(start.sweep === 0 && Math.abs(peak.sweep - .5) < .01 && next.sweep === 0);
  assert.ok(peak.chest > start.chest && Math.abs(next.chest - start.chest) < .01,
    'The bedside traces advance over the same breath as the phone on the abdomen');
}

async function checkPhaseFacts(stage, index, english = false) {
  const expected = english
    ? ['Goal', index < 2 ? 'Deliverable' : 'Planned deliverable', 'Builds on']
    : ['Ziel', index < 2 ? 'Ergebnis' : 'Geplantes Ergebnis', 'Vorarbeiten'];
  const facts = stage.locator('.milestone-facts > div');
  assert.deepEqual(await facts.locator('dt').allTextContents(), expected);
  const descriptions = await facts.locator('dd > p').allTextContents();
  assert.equal(descriptions.length, 3);
  assert.ok(descriptions.every(text => text.trim().length > 0));
}

async function checkValidationBreath(drawing) {
  const samples = await drawing.evaluate(async svg => {
    const [clock] = svg.getAnimations();
    clock.pause();
    await clock.ready;
    const position = selector => new DOMMatrix(getComputedStyle(svg.querySelector(selector)).transform);
    return [0, 750, 1749, 1750, 3000, 4500].map(ms => {
      clock.currentTime = ms;
      const avatar = position('.avatar-frames');
      return { tile: [-avatar.e / 186, -avatar.f / 248].map(Math.round),
        shift: position('.validation-sweep').e };
    });
  });
  for (const [i, ms] of [0, 750, 1749, 1750, 3000, 4500].entries()) {
    const tile = Math.floor(ms * 12 / 1000) % 54;
    assert.deepEqual(samples[i].tile.map(v => v || 0), [tile % 9, Math.floor(tile / 9)],
      'The worn instruments and avatar must advance through the rendered breathing cycle');
    assert.ok(Math.abs(samples[i].shift + 160 * (ms % 4500) / 4500) < .01,
      'The phone must receive samples on the same clock as the avatar');
  }
  // Measure the actual rendered silhouettes at their inline display size.
  const poses = await drawing.evaluate(async svg => {
    const image = new Image();
    image.src = svg.querySelector('.avatar-frames').href.baseVal;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 186;
    canvas.height = 248;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tileW = image.width / 9, tileH = image.height / 6;
    return [0, 10, 21, 35, 53].map(tile => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, tile % 9 * tileW, Math.floor(tile / 9) * tileH, tileW, tileH,
        0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      function edge(y, fromRight = false) {
        for (let step = 0; step < canvas.width; step++) {
          const x = fromRight ? canvas.width - 1 - step : step;
          if (pixels[4 * (y * canvas.width + x) + 3] > 32) return x;
        }
        throw Error(`Missing silhouette at row ${y}`);
      }
      return { chest: edge(170), spirometerArm: edge(140), phoneArm: edge(180, true) };
    });
  });
  const [rest, rising, full, falling, finish] = poses;
  for (const part of Object.keys(rest)) {
    assert.ok(rest[part] - full[part] >= 5 && rising[part] < rest[part] &&
      falling[part] > full[part] && Math.abs(finish[part] - rest[part]) <= 1,
    `${part} must visibly travel with the breath and return at the loop boundary: ${poses.map(p => p[part])}`);
  }
}

async function checkBreathingPhases(drawing) {
  await drawing.evaluate(async svg => {
    const rig = svg.querySelector('.breathing-rig');
    const plot = rig.querySelector('.breath-plot');
    const cursor = rig.querySelector('.breath-cursor');
    const waves = rig.querySelector('.phone-waves');
    const phone = rig.querySelector('.phone-assembly rect');
    const belly = rig.querySelector('.abdomen-motion');
    const segments = [...plot.querySelectorAll('polyline')];
    const endX = segments.at(-1).points.getItem(segments.at(-1).points.length - 1).x;
    const [clock] = rig.getAnimations();
    const duration = clock.effect.getTiming().duration;
    clock.pause();
    await clock.ready;
    const seek = x => { clock.currentTime = duration * x / endX; };
    const edge = () => belly.getBoundingClientRect().right;
    // The middle of each stroke becomes visible only after the cursor reaches it.
    for (const line of segments) {
      const sample = line.getPointAtLength(line.getTotalLength() / 2);
      const screen = sample.matrixTransform(line.getScreenCTM());
      const painted = () => document.elementsFromPoint(screen.x, screen.y).includes(line);
      seek(sample.x - 4);
      if (painted()) throw Error('The waveform is visible ahead of the cursor');
      seek(sample.x + 4);
      if (!painted()) throw Error('The waveform is missing behind the cursor');
    }
    const airflow = rig.querySelector('.mouth-air');
    if (!airflow?.querySelector('path')) throw Error('The mouth needs visible airflow particles');
    const airOffset = () => parseFloat(getComputedStyle(airflow.querySelector('path')).strokeDashoffset);
    seek(0);
    let lastEdge = edge();
    const restEdge = lastEdge;
    const phoneWidth = phone.getBoundingClientRect().width;
    const restPhoneX = phone.getBoundingClientRect().x;
    const mouth = rig.querySelector('.breath-mouth');
    const restOpening = mouth.getBoundingClientRect().height;
    const colors = new Set();
    for (const line of segments) {
      const ink = getComputedStyle(line).stroke;
      colors.add(ink);
      const rising = line.dataset.phase === 'inhale';
      let previousAir = airOffset();
      for (let i = 1; i < line.points.length; i++) {
        const a = line.points.getItem(i - 1), b = line.points.getItem(i);
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        seek(x);
        const point = new DOMPoint().matrixTransform(cursor.getScreenCTM()).matrixTransform(plot.getScreenCTM().inverse());
        if (Math.abs(point.x - x) > .05 || Math.abs(point.y - y) > .05) throw Error('Cursor left the breath trace');
        if (getComputedStyle(waves).stroke !== ink || getComputedStyle(cursor).fill !== ink) throw Error('Breath phase color mismatch');
        const air = airOffset();
        if (getComputedStyle(airflow).stroke !== ink || !(rising ? air > previousAir : air < previousAir)) {
          throw Error('Air particles must move toward the mouth on inhale and away on exhale in the phase color');
        }
        previousAir = air;
        const currentEdge = edge();
        if (rising ? currentEdge <= lastEdge : currentEdge >= lastEdge) throw Error('Belly movement reversed relative to the graph');
        if (Math.abs((phone.getBoundingClientRect().x - restPhoneX) - (currentEdge - restEdge)) > .05) throw Error('Phone drifted from the belly');
        if (Math.abs(phone.getBoundingClientRect().width - phoneWidth) > .05) throw Error('The phone changed shape');
        lastEdge = currentEdge;
      }
      // Start the next direction comparison at the actual turning point.
      seek(line.points.getItem(line.points.length - 1).x);
      const opening = mouth.getBoundingClientRect().height;
      if (rising ? opening < restOpening * 1.4 : Math.abs(opening - restOpening) > .1) {
        throw Error('The cartoon mouth must open with inhalation and return to rest after exhalation');
      }
      lastEdge = edge();
    }
    if (colors.size !== 2 || Math.abs(lastEdge - restEdge) > .05 ||
        getComputedStyle(waves).stroke !== getComputedStyle(segments[0]).stroke) throw Error('Breath did not loop back to inhalation');
    clock.play();
  });
}

async function checkMapMotion(map) {
  await map.evaluate(async figure => {
    const breath = figure.getAnimations()[0];
    const lungs = document.querySelector('.signal-resp .organ-motion').getAnimations()[0];
    const nodes = [...figure.querySelectorAll('.idea-node, .map-hub')];
    const paths = [...figure.querySelectorAll('.map-spoke')];
    const paint = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
    const periods = new Set();
    for (const node of nodes) {
      const axes = ['drift-across', 'drift-vertically'].map(name => node.getAnimations().find(a => a.animationName === name));
      if (axes.some(a => a?.playState !== 'running')) throw Error('Each node needs two running drift axes');
      const starts = axes.map(a => a.startTime);
      periods.add(axes[0].effect.getTiming().duration);
      axes.forEach(a => a.pause());
      await Promise.all(axes.map(a => a.ready));
      const positions = [];
      for (const phase of [0, .5]) {
        for (const a of axes) {
          const { duration, delay } = a.effect.getTiming();
          a.currentTime = duration * (1 + phase) + delay;
        }
        await paint();
        const frame = figure.getBoundingClientRect();
        const icon = node.querySelector('.map-icon').getBoundingClientRect();
        if (icon.left < frame.left - 1 || icon.right > frame.right + 1 ||
            icon.top < frame.top - 1 || icon.bottom > frame.bottom + 1) {
          throw Error('Floating icons must fit inside the map');
        }
        const isHub = node.classList.contains('map-hub');
        for (const path of isHub ? paths : [paths[nodes.indexOf(node) - 1]]) {
          const point = path.getPointAtLength(isHub ? path.getTotalLength() : 0).matrixTransform(path.getScreenCTM());
          const offset = Math.hypot(point.x - (icon.left + icon.width / 2), point.y - (icon.top + icon.height / 2));
          if (offset > 1) throw Error(`${path.classList} must meet the ${isHub ? 'hub' : 'node'} center while floating (${offset.toFixed(2)}px off)`);
        }
        const css = getComputedStyle(node);
        positions.push({ x: new DOMMatrix(css.transform).e, y: parseFloat(css.translate.split(' ')[1]) || 0 });
      }
      const [a, b] = positions;
      if (a.x - b.x < 3 || b.y - a.y < 8) {
        throw Error('Each node must visibly float on both axes');
      }
      axes.forEach((animation, i) => { animation.startTime = starts[i]; });
    }
    if (periods.size !== 6) throw Error('All six nodes must float at independent speeds');
    if (Math.abs(breath.startTime - lungs.startTime) > 1 || breath.effect.getTiming().duration !== lungs.effect.getTiming().duration) {
      throw Error('The whole map and lungs must share the breathing cycle');
    }
    const breathStart = breath.startTime;
    breath.pause();
    await breath.ready;
    try {
      const duration = breath.effect.getTiming().duration;
      breath.currentTime = duration * .17;
      const rest = figure.getBoundingClientRect();
      breath.currentTime = duration * .083;
      const full = figure.getBoundingClientRect();
      if (full.width < rest.width * 1.035 || full.height < rest.height * 1.035 ||
          Math.abs(full.x + full.width / 2 - rest.x - rest.width / 2) > 1) throw Error('The map must breathe around its center');
    } finally {
      breath.startTime = breathStart;
    }

    for (const channel of ['signal-resp', 'signal-ecg']) {
      const wave = figure.querySelector(`.map-wave.${channel}`);
      const curve = figure.querySelector(`.map-spoke.${channel}`);
      const trace = document.querySelector(`.signal-figure.${channel} .signal-trace`);
      const clock = figure.querySelector(`.idea-node.${channel} .organ-motion`).getAnimations()[0];
      const start = clock.startTime;
      clock.pause();
      await clock.ready;
      try {
        const source = trace.querySelector('use').getAttribute('href');
        const svg = new DOMParser().parseFromString(await (await fetch(source)).text(), 'image/svg+xml');
        const samples = Array.from(svg.getElementById(source.split('#')[1]).points);
        const baseline = trace.querySelector('.signal-baseline').getPointAtLength(0).y;
        const peak = samples.filter(p => p.x > 440 && p.x < 520).reduce((a, b) => a.y < b.y ? a : b);
        const length = curve.getTotalLength();
        const links = curve.ownerSVGElement;
        const sx = links.clientWidth / links.viewBox.baseVal.width;
        const sy = links.clientHeight / links.viewBox.baseVal.height;
        function hasPeakAt(fraction) {
          const distance = length * fraction;
          const base = curve.getPointAtLength(distance);
          const before = curve.getPointAtLength(distance - .5), after = curve.getPointAtLength(distance + .5);
          const dx = (after.x - before.x) * sx, dy = (after.y - before.y) * sy;
          const amplitude = (baseline - peak.y) * .32 / Math.hypot(dx, dy);
          const x = (base.x * sx - wave.offsetLeft + dy * amplitude) * wave.width / wave.clientWidth;
          const y = (base.y * sy - wave.offsetTop - dx * amplitude) * wave.height / wave.clientHeight;
          const pixels = wave.getContext('2d').getImageData(Math.round(x) - 2, Math.round(y) - 2, 5, 5).data;
          return pixels.some((value, i) => i % 4 === 3 && value > 60);
        }
        for (const fraction of [.3, .7]) {
          // A sample takes a quarter of its loop to cross the whole spoke.
          clock.currentTime = clock.effect.getTiming().duration * ((peak.x - 440) / 880 + fraction / 4);
          await paint();
          const earlier = channel === 'signal-resp' ? 1 - fraction : fraction - .075;
          if (!hasPeakAt(fraction) || hasPeakAt(earlier)) {
            throw Error(`The sampled ${channel} peak must travel from its icon toward the hub`);
          }
        }
      } finally {
        clock.startTime = start;
      }
    }
  });
}

async function checkZoomedMapSignals(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: .5 });
  try {
    await page.goto(url);
    const map = page.locator('.idea-map');
    for (const wave of await map.locator('.map-wave').all()) await wave.waitFor({ state: 'visible' });
    const results = await map.evaluate(async figure => {
      const paint = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      const results = [];
      for (const channel of ['signal-resp', 'signal-ecg']) {
        const wave = figure.querySelector(`.map-wave.${channel}`);
        const clock = figure.querySelector(`.idea-node.${channel} .organ-motion`).getAnimations()[0];
        const ctx = wave.getContext('2d');
        const pixels = () => ctx.getImageData(0, 0, wave.width, wave.height).data;
        clock.pause();
        await clock.ready;
        const duration = clock.effect.getTiming().duration;
        clock.currentTime = duration * .3;
        await paint();
        clock.currentTime = duration * .6;
        await paint();
        const afterPreviousFrame = pixels();

        // Compare the same frame after explicitly clearing the entire bitmap.
        ctx.save();
        ctx.resetTransform();
        ctx.clearRect(0, 0, wave.width, wave.height);
        ctx.restore();
        await new Promise(done => requestAnimationFrame(done));
        const cleanFrame = pixels();
        const painted = cleanFrame.some((alpha, i) => i % 4 === 3 && alpha > 16);
        const leftover = afterPreviousFrame.filter((alpha, i) => i % 4 === 3 && alpha - cleanFrame[i] > 16).length;
        results.push({ channel, painted, leftover });
      }
      return results;
    });
    for (const { channel, painted, leftover } of results) {
      assert.ok(painted, `${channel} must draw at 50% pixel scale`);
      assert.equal(leftover, 0, `${channel} must clear its previous frame at 50% pixel scale`);
    }
    console.log('Chromium 50% pixel scale: waveform frames clear completely');
  } finally {
    await page.close();
  }
}

async function checkLayout(page) {
  const issues = await page.evaluate(() => {
    const issues = [];
    const centeredX = rect => (rect.left + rect.right) / 2;
    const centeredY = rect => (rect.top + rect.bottom) / 2;
    const evenlySpaced = distances => Math.max(...distances) - Math.min(...distances) <= 1.5;
    const team = document.querySelector('#team .team-grid');
    const people = [...team.querySelectorAll('.person')];
    const frames = people.map(card => card.getBoundingClientRect());
    const columns = matchMedia('(max-width: 680px)').matches ? 1 : 2;
    const gridGap = parseFloat(getComputedStyle(team).gap);
    const close = (a, b) => Math.abs(a - b) <= 1;
    if (people.length !== 4) issues.push('The team grid must contain four profiles');
    for (const [i, frame] of frames.entries()) {
      const rowStart = frames[i - i % columns];
      const column = frames[i % columns];
      if (!close(frame.width, frames[0].width) || !close(frame.left, column.left) ||
          !close(frame.top, rowStart.top) || !close(frame.height, rowStart.height) ||
          (i >= columns && !close(frame.top - frames[i - columns].bottom, gridGap)) ||
          (i % columns && !close(frame.left - frames[i - 1].right, gridGap))) {
        issues.push('Team cards must form evenly spaced, matching columns and aligned rows in reading order');
        break;
      }
    }
    for (const [i, card] of people.entries()) {
      const frame = frames[i];
      const header = card.querySelector('.person-heading').getBoundingClientRect();
      const photo = card.querySelector('.portrait').getBoundingClientRect();
      const name = card.querySelector('h3').getBoundingClientRect();
      if (!close(centeredX(header), centeredX(frame)) || !close(photo.width, photo.height) ||
          photo.width > frame.width / 2 || name.right > header.right + 1 ||
          (name.left < photo.right && name.top < photo.bottom)) {
        issues.push(`Misaligned compact portrait or name for ${card.getAttribute('aria-labelledby')}`);
      }
    }
    const danielPortrait = team.querySelector('.person[aria-labelledby="daniel-artamendi"] .portrait');
    if (!danielPortrait?.matches('img.portrait[src="assets/team/daniel-artamendi.webp"][alt=""]') ||
        !danielPortrait.complete || !danielPortrait.naturalWidth) {
      issues.push('Daniel’s portrait must load and leave his name to the adjacent heading');
    }
    for (const card of document.querySelectorAll('.box-grid > .knowledge-box')) {
      const frame = card.getBoundingClientRect();
      let previousBottom = frame.top + card.clientTop;
      const gaps = [];
      for (const child of card.children) {
        const rect = child.getBoundingClientRect();
        const style = getComputedStyle(child);
        gaps.push(rect.top - parseFloat(style.marginTop) - previousBottom);
        previousBottom = rect.bottom + parseFloat(style.marginBottom);
        if (Math.abs(centeredX(frame) - centeredX(rect)) > 1) {
          issues.push(`Off-center group in ${card.querySelector('h3').textContent}`);
        }
      }
      gaps.push(frame.bottom - card.clientTop - previousBottom);
      if (!card.classList.contains('person') && !evenlySpaced(gaps)) {
        issues.push(`Uneven vertical gaps in ${card.querySelector('h3').textContent}: ${gaps}`);
      }
    }
    const logoRow = document.querySelector('.affiliation-logos');
    const edges = logoRow.closest('article').getBoundingClientRect();
    const [mpi, konstanz] = [...logoRow.querySelectorAll('img')].map(img => img.getBoundingClientRect());
    if ([...team.querySelectorAll('.affiliation-logos img')].some(logo => logo.getBoundingClientRect().width < 60)) {
      issues.push('Each institutional wordmark must render at a readable width');
    }
    if (konstanz.top >= mpi.bottom) {
      if ([mpi, konstanz].some(logo => Math.abs(centeredX(edges) - centeredX(logo)) > 1)) {
        issues.push('Each stacked wordmark must be centered in the card');
      }
    } else if (!evenlySpaced([mpi.left - edges.left, konstanz.left - mpi.right, edges.right - konstanz.right]) ||
               Math.abs(centeredY(mpi) - centeredY(konstanz)) > 1) {
      issues.push('Both wordmarks must share a centerline and equal visible gaps to each other and the card edges');
    }
    for (const row of document.querySelectorAll('.milestone-layout')) {
      const frame = row.getBoundingClientRect();
      const [copy, art] = [...row.children].map(el => el.getBoundingClientRect());
      if (art.top >= copy.bottom) {
        if ([copy, art].some(rect => Math.abs(centeredX(rect) - centeredX(frame)) > 1)) issues.push('Off-center stacked milestone');
      } else if (!evenlySpaced([centeredX(copy) - frame.left, frame.right - centeredX(art)]) ||
                 Math.abs(centeredY(copy) - centeredY(art)) > 1) {
        issues.push('Milestone copy and illustration must be centered in opposing cells');
      }
    }
    const map = document.querySelector('.idea-map');
    const nodes = [...map.querySelectorAll('.idea-node')];
    const expectedIcons = ['open-source', 'lungs', 'benchmarking', 'heart', 'biofeedback'];
    const spokes = [...map.querySelectorAll('.map-spoke')];
    if (nodes.length !== 5 || spokes.length !== 5) issues.push('Each of the five ideas needs its own spoke');
    const hub = map.querySelector('.map-hub');
    const hubRect = hub.querySelector('.map-icon').getBoundingClientRect();
    if (!hub.querySelector('use[href$="#suite"]')?.getBBox().width) issues.push('The suite pictogram must render');
    const ring = map.querySelector('circle.map-ring');
    const rim = ring.getBoundingClientRect();
    if (Math.abs(rim.width - rim.height) > 1 || getComputedStyle(ring).strokeDasharray === 'none') {
      issues.push('One circular dashed perimeter must enclose the project nodes');
    }
    const boxes = [hub.getBoundingClientRect()];
    for (const [i, node] of nodes.entries()) {
      if (!document.getElementById(node.getAttribute('aria-controls') ?? node.hash.slice(1))) issues.push('Missing concept link destination');
      const use = node.querySelector('use');
      if (!use?.getAttribute('href').endsWith('#' + expectedIcons[i]) || !use.getBBox().height) {
        issues.push('Each concept needs its own visible SVG symbol');
      }
      const box = node.getBoundingClientRect();
      // A rotated 44px target can lose a fraction of a pixel in its bounding rect.
      const touchTargetFits = box.width >= 43.99 && box.height >= 43.99;
      if (!touchTargetFits) {
        issues.push('Each concept needs a full touch target');
      }
      if (boxes.some(b => box.left < b.right - 1 && box.right > b.left + 1 && box.top < b.bottom - 1 && box.bottom > b.top + 1)) {
        issues.push('The suite and its five concepts must remain distinct');
      }
      boxes.push(box);
      const path = spokes[i];
      if (!path) continue;
      const start = path.getPointAtLength(0).matrixTransform(path.getScreenCTM());
      const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(path.getScreenCTM());
      const icon = node.querySelector('.map-icon').getBoundingClientRect();
      if (Math.hypot(centeredX(icon) - centeredX(rim), centeredY(icon) - centeredY(rim)) + icon.width / 2 > rim.width / 2 + 1)
        issues.push('Every node must sit inside the perimeter');
      if (Math.hypot(start.x - icon.x - icon.width / 2, start.y - icon.y - icon.height / 2) > 4 ||
          Math.hypot(end.x - hubRect.x - hubRect.width / 2, end.y - hubRect.y - hubRect.height / 2) > 1) {
        issues.push('Each branch must connect its concept to the central software suite');
      }
    }
    const frame = map.getBoundingClientRect();
    for (const item of boxes) {
      if (item.left < frame.left - 1 || item.right > frame.right + 1 ||
          item.top < frame.top - 1 || item.bottom > frame.bottom + 1) {
        issues.push('The map must contain all six icons');
      }
    }
    for (const section of document.querySelectorAll('main > section:not(#projekt)')) {
      const boxes = [...section.querySelectorAll('.knowledge-box')];
      if (boxes.length < 2) issues.push(`${section.id} needs separate content boxes`);
      let previous;
      for (const box of boxes) {
        const label = box.querySelector('h2, h3');
        const bounds = box.getBoundingClientRect();
        const css = getComputedStyle(box);
        if (!label?.textContent.trim() || !label.getClientRects().length) issues.push(`${section.id} has an unlabeled box`);
        if (!Number.parseFloat(css.borderTopWidth) || css.borderTopStyle === 'none') issues.push(`${section.id} has a box without a visible border`);
        if (box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1) {
          issues.push(`Content overflows its box: ${label?.textContent.trim()}`);
        }
        if (innerWidth <= 680 && previous && previous.bottom >= bounds.top) {
          issues.push(`${section.id} boxes must stack with space between them`);
        }
        previous = bounds;
      }
    }
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) {
      issues.push('Page horizontal overflow');
    }
    const navigation = document.querySelector('.site-header nav');
    const header = navigation.parentElement;
    const brand = header.querySelector('.wordmark').getBoundingClientRect();
    const headerRect = header.getBoundingClientRect();
    const padding = getComputedStyle(header);
    const leadingEdge = headerRect.left + parseFloat(padding.paddingLeft);
    if (Math.abs(brand.left - leadingEdge) > 1) issues.push('The brand must start at the leading header inset');
    const sidebar = matchMedia('(min-width: 52rem) and (pointer: fine)').matches;
    if (sidebar) {
      if (Math.abs(brand.top - headerRect.top - parseFloat(padding.paddingTop)) > 1) issues.push('The sidebar must start at the top inset');
      for (const link of navigation.querySelectorAll('a')) {
        const text = document.createRange();
        text.selectNodeContents(link.querySelector('span'));
        const inset = link.getBoundingClientRect().left + parseFloat(getComputedStyle(link).paddingLeft);
        if (Math.abs(text.getClientRects()[0].left - inset) > 1) issues.push('Sidebar link labels must start at their leading inset');
      }
    }
    const switches = [...header.querySelectorAll('.menu-switch:not([hidden])')];
    if (switches.length) {
      const menu = navigation.getBoundingClientRect();
      const [theme, language] = switches.map(control => control.getBoundingClientRect());
      const links = [...navigation.querySelectorAll('a')].map(link => link.getBoundingClientRect());
      if (!sidebar && !matchMedia('(width < 23rem)').matches &&
          links.some(link => Math.abs(link.top - links[0].top) > 1)) {
        issues.push('The wide phone menu links must share a row');
      }
      if (switches.some(control => !navigation.contains(control)) ||
          Math.min(theme.top, language.top) < Math.max(...links.map(link => link.bottom)) - 1) {
        issues.push('The theme and language switches must sit below the menu links');
      }
      if (Math.abs(theme.top - language.top) > 1 || theme.right >= language.left ||
          Math.abs(theme.left + language.right - menu.left - menu.right) > 2) {
        issues.push('The switch pair must be centered side by side in the menu');
      }
    }
    if (navigation.scrollWidth > navigation.clientWidth + 1) issues.push('Navigation horizontal overflow');
    for (const element of header.querySelectorAll('nav a, .menu-switch:not([hidden])')) {
      if (element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1) {
        issues.push(`Navigation label overflows: ${element.textContent.trim()}`);
      }
    }
    return issues;
  });
  assert.deepEqual(issues, []);
}

async function checkNavigation(page, phone) {
  const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
  const initial = await navigation.boundingBox();
  const affiliation = page.locator('.site-header .sidebar-affiliation');
  const logo = await affiliation.boundingBox();
  const references = page.locator('.sidebar-references');
  if (phone) {
    assert.equal(logo, null, 'The affiliation belongs in the desktop sidebar');
    assert.equal(await references.isVisible(), false);
  } else {
    const destinations = await page.locator('#projekt .inline-link[href^="https://"]').evaluateAll(links => links.map(a => a.href));
    const shortcuts = await references.getByRole('link').evaluateAll(links => links.map(a => a.href));
    assert.deepEqual(shortcuts.sort(), [...new Set(destinations)].sort(), 'Each Foundations destination needs one sidebar box');
    const list = await references.boundingBox();
    assert.ok(list && logo && list.y >= initial.y + initial.height && list.y + list.height <= logo.y,
      'The references must sit between the main menu and the MPI wordmark');
    assert.ok(logo && logo.y >= initial.y + initial.height && logo.y + logo.height <= page.viewportSize().height,
      'The MPI link must be visible below the desktop menu');
    assert.equal(await affiliation.getByRole('img', { name: 'Max-Planck-Institut für Bildungsforschung' }).getAttribute('src'),
      'assets/team/mpib-de.svg');
  }
  const timeline = navigation.getByRole('link', { name: 'Projektverlauf' });
  if (phone) await timeline.tap();
  else await timeline.press('Enter');
  assert.equal(new URL(page.url()).hash, '#projektverlauf');
  const timelineHeading = await page.locator('#milestones-title').boundingBox();
  assert.ok(timelineHeading.y >= 0 && timelineHeading.y < page.viewportSize().height,
    'Navigation must reveal the destination heading');
  const teamLink = navigation.getByRole('link', { name: 'Team' });
  await teamLink.focus();
  await teamLink.press('Enter');
  assert.equal(new URL(page.url()).hash, '#team');
  const teamScroll = await page.evaluate(() => window.scrollY);
  assert.ok(teamScroll > 0, 'Section links must scroll the page');

  const pinned = await navigation.boundingBox();
  assert.ok(Math.abs(pinned.y - initial.y) < 2, 'The main menu must stay in place when the page scrolls');
  if (!phone) {
    assert.deepEqual(await affiliation.boundingBox(), logo, 'The MPI link must stay in place when scrolling');
    const content = await page.getByRole('main').boundingBox();
    assert.ok(pinned.x + pinned.width <= content.x, 'The desktop menu must sit to the left of the content');
  } else {
    const teamHeading = await page.locator('#team-title').boundingBox();
    assert.ok(Math.abs(pinned.y + pinned.height - page.viewportSize().height) < 2, 'The phone menu must sit at the bottom');
    assert.ok(teamHeading.y >= 0 && teamHeading.y + teamHeading.height <= pinned.y, 'The phone menu must leave the destination heading visible');
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const footerLink = await page.locator('footer a').last().boundingBox();
    assert.ok(footerLink.y + footerLink.height <= pinned.y + 1, 'The phone menu must leave the footer links reachable');
  }

  const projectLink = navigation.getByRole('link', { name: 'Grundlagen', exact: true });
  await projectLink.focus();
  await projectLink.press('Enter');
  assert.equal(new URL(page.url()).hash, '#projekt');
  assert.ok(await page.evaluate(() => window.scrollY) < teamScroll, 'The project link must scroll back up');
  await page.evaluate(() => window.scrollTo(0, 0));
}

async function checkWheelLabels(map, { english = false, role = 'button' } = {}) {
  assert.equal((await map.locator('.map-wheel').innerText()).trim(), '', 'The animation wheel must show no written labels');
  assert.equal(await map.locator('svg text:visible').count(), 0, 'Wheel icons must contain no visible lettering');
  const names = english
    ? ['Pulsraum, open software suite', 'Open-source data', 'Breathing', 'Breathing sensor benchmark', 'ECG', 'Creative biofeedback']
    : ['Pulsraum, offene Software-Suite', 'Open-Source-Daten', 'Atmung', 'Atemsensoren im Vergleich', 'EKG', 'Kreatives Biofeedback'];
  for (const name of names) {
    assert.equal(await map.getByRole(role, { name, exact: true }).count(), 1, `The wheel needs a control named ${name}`);
  }
}

async function overviewPosition(page) {
  return page.evaluate(() => {
    const wheel = document.querySelector('.idea-map').getBoundingClientRect();
    const timeline = document.querySelector('#projektverlauf').getBoundingClientRect();
    return [wheel.x + wheel.width / 2, wheel.y + wheel.height / 2 + scrollY,
      timeline.top + scrollY].map(Math.round);
  });
}

const foundationLinks = {
  herzsignal: 'https://georgefejer91.github.io/polar-stream-mini/',
  atemsignal: 'https://doi.org/10.1109/JBHI.2014.2307913',
  'kreatives-biofeedback': 'https://github.com/GeorgeFejer91/ECGaming',
};
const primaryFoundationLinks = {
  atemsignal: 'https://github.com/lynphan/Mobile-Phone-Breathing-Detection',
};

// Each pair has one authored drawing and the same resource boxes in both contexts.
async function checkSharedTopics(page) {
  for (const [topic, phase] of [['herzsignal', 1], ['atemsignal', 2], ['sensorvergleich', 3], ['anwendungen', 4]]) {
    const foundation = page.locator('#' + topic);
    const milestone = page.locator('.milestone-card').nth(phase - 1);
    const drawing = foundation.locator('.milestone-figure');
    assert.equal(await drawing.count(), 1, topic + ' must contain the matching phase illustration');
    assert.equal(await drawing.getAttribute('viewBox'), await milestone.locator('.milestone-figure').getAttribute('viewBox'));
    const title = await drawing.locator('title').textContent();
    assert.equal(title, await milestone.locator('.milestone-figure title').textContent());
    for (const link of await foundation.locator('a.inline-link').all()) {
      const copy = milestone.locator('a.inline-link[href="' + await link.getAttribute('href') + '"]');
      assert.equal(await copy.count(), 1, 'The phase must contain one matching resource box');
      assert.equal((await copy.textContent()).trim(), (await link.textContent()).trim());
    }
    const toTopic = milestone.locator('.model-link');
    assert.equal(await foundation.locator('a[href^="#phase-"]').count(), 0);
    assert.equal(await drawing.evaluate(svg => svg.closest('a') === null), true);
    assert.equal(await toTopic.getAttribute('href'), '#' + topic);
    await toTopic.press('Enter');
    assert.ok(await foundation.locator('h2').evaluate(el => el === document.activeElement));
    assert.ok(await drawing.isVisible());
    if (topic === 'anwendungen') {
      assert.equal(await foundation.locator('a[href*="github.com"]').count(), 0);
      assert.equal(await milestone.locator('a[href="https://github.com/GeorgeFejer91/Pulsraum"]').count(), 0);
      assert.ok(await drawing.evaluate(svg => ['.metric-values', '.smile'].every(selector =>
        getComputedStyle(svg.querySelector(selector)).opacity === '1')), 'The reduced-motion scene shows the results and smile');
    }
  }
  const repeatedIds = await page.locator('[id]').evaluateAll(elements => {
    const ids = elements.map(element => element.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  assert.deepEqual(repeatedIds, [], 'Each instance needs independent SVG and accessible label IDs');
}

async function checkFoundationLinks(details, topic) {
  const visible = await details.locator('a:visible').evaluateAll(links => links.map(link => link.href));
  const topicLinks = [...Object.values(primaryFoundationLinks), ...Object.values(foundationLinks)];
  assert.deepEqual(visible.filter(href => topicLinks.includes(href)),
    [primaryFoundationLinks[topic], foundationLinks[topic]].filter(Boolean),
    'Show the links in order in their matching topic');
  if (topic === 'atemsignal') {
    const belt = details.locator('#atemsignal .h10-respiration');
    assert.ok(await belt.isVisible());
    assert.ok(await belt.locator('.belt-lungs').evaluate(icon => icon.getBBox().width > 0));
    assert.equal(await belt.evaluate(svg => svg.getAnimations().length), 0,
      'Reduced motion and the JavaScript-free page show the resting belt and lungs');
  }
  if (topic === 'herzsignal') {
    const ecg = details.locator('#herzsignal');
    const mini = ecg.getByRole('link', { name: 'Polar Stream Mini', exact: true });
    assert.equal(await mini.count(), 1, 'Show the quick start once alongside the upstream projects');
    assert.ok(await mini.locator('img').evaluate(image => image.complete && image.naturalWidth > 0),
      'The Polar Stream Mini logo must load inside the link');
  }
  if (topic === 'kreatives-biofeedback') {
    const credit = details.getByRole('link', { name: 'Excite-O-Meter', exact: true });
    assert.equal(await credit.getAttribute('href'), 'https://sites.google.com/view/exciteometer/eom');
    assert.ok(await credit.locator('img').evaluate(async logo => {
      await logo.decode();
      return logo.naturalWidth > 0;
    }), 'Show the local Excite-O-Meter logo inside the project link');
  }
}

async function checkBenchmarkTopic(details, english = false) {
  const topic = details.locator('#sensorvergleich');
  assert.ok(await topic.getByRole('heading', {
    name: english ? 'Breathing sensor benchmark' : 'Atemsensoren im Vergleich',
  }).isVisible());
  assert.match(await topic.locator('.topic-copy p').innerText(), english
    ? /acceleration.*phone.*Polar H10.*Vernier spirometer.*airflow and breath volume/s
    : /Beschleunigungssignale.*Smartphone.*Polar H10.*Vernier-Spirometer.*Atemfluss und Atemvolumen/s);
  assert.equal(await topic.getByRole('link', { name: english ? 'Vernier Go Direct Spirometer' : 'Go Direct Spirometer von Vernier' }).getAttribute('href'),
    'https://www.vernier.com/product/go-direct-spirometer/');
  const drawing = topic.locator('.validation-phone');
  assert.ok(await drawing.getByText('Smartphone', { exact: true }).isVisible());
  assert.ok(await drawing.locator('.avatar-frames').evaluate(image => image.getBBox().width > 0));
}

async function checkTopicFit(details) {
  const overflow = await details.evaluate(panel => {
    const article = [...panel.querySelectorAll(':scope > article')].find(element => element.getClientRects().length);
    const panelBox = panel.getBoundingClientRect();
    return [panel, article, ...panel.querySelectorAll('.close-topic'), ...article.querySelectorAll('[data-measure], .topic-team li')]
      .filter(element => {
        if (!element.getClientRects().length) return false;
        const box = element.getBoundingClientRect();
        const { overflowX, overflowY } = getComputedStyle(element);
        return [overflowX, overflowY].some(value => value === 'auto' || value === 'scroll') ||
          element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1 ||
          box.left < panelBox.left - 1 || box.right > panelBox.right + 1 || box.bottom > panelBox.bottom + 1;
      })
      .map(element => element.id || element.className || element.textContent.trim());
  });
  assert.deepEqual(overflow, [], 'Each topic must expose its full content without a nested scroller');
  const matchesLayout = await details.evaluate(panel => {
    const wheel = panel.closest('.hero').querySelector('.idea-map').getBoundingClientRect();
    const heading = panel.closest('.hero').querySelector('.hero-heading').getBoundingClientRect();
    if (heading.right > wheel.left) return true;
    const article = [...panel.querySelectorAll(':scope > article')].find(element => element.getClientRects().length);
    const copy = article.querySelector('.topic-copy')?.getBoundingClientRect();
    const team = article.querySelector('.topic-team').getBoundingClientRect();
    return !!copy && copy.right <= wheel.left && team.top >= wheel.bottom - 1 &&
      team.right >= wheel.left + wheel.width / 2;
  });
  assert.ok(matchesLayout, 'Wide topics need their main content left of the wheel and their profiles below it');
}

async function checkOverviewAutoplay(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const start = new Date('2026-01-01T12:00:00Z');
    await page.clock.install({ time: start });
    await page.clock.pauseAt(new Date(+start + 1000));
    await page.goto(url);
    await page.locator('.hero.in-view').waitFor();
    const hero = page.locator('.hero');
    await checkWheelLabels(hero.locator('.idea-map'));
    const title = hero.locator('h1');
    const details = hero.locator('.overview-details');
    const sharedTiming = await page.evaluate(() => {
      const styles = [
        getComputedStyle(document.querySelector('.map-wheel')),
        getComputedStyle(document.querySelector('.idea-node')),
        ...[...document.querySelectorAll('.menu-switch-track')].map(track => getComputedStyle(track, '::before')),
      ];
      return styles.map(style => [style.transitionDuration, style.transitionTimingFunction]);
    });
    assert.ok(sharedTiming.length >= 4 && sharedTiming.every(([duration, easing]) =>
      duration === '0.62s' && easing === 'linear'), 'The wheel, icons, and both switch knobs need the same linear timing');
    const selection = () => hero.locator('button[aria-expanded="true"]').getAttribute('aria-controls', { timeout: 1000 });
    const intro = await title.boundingBox();
    const position = await overviewPosition(page);
    const introScroll = await page.evaluate(() => window.scrollY);
    await hero.screenshot({ path: `${screenshots}/overview-intro.png` });
    await page.clock.runFor(14999);
    assert.ok(await details.isHidden(), 'The introduction must have a full 15 seconds');
    await page.clock.runFor(1);
    assert.equal(await selection(), 'anwendungen');
    await checkTopicFit(details);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'BODY', 'Autoplay must preserve focus');
    assert.equal(await page.evaluate(() => window.scrollY), introScroll, 'Autoplay must preserve scroll position');
    const revealTiming = await details.locator('article:visible').evaluate(article => article.getAnimations()[0]?.effect.getTiming());
    assert.equal(revealTiming?.duration, 620);
    assert.equal(revealTiming.easing, 'linear');
    const turnWithTopic = await hero.locator('.map-wheel').evaluate(wheel => getComputedStyle(wheel).getPropertyValue('--turn'));
    assert.notEqual(turnWithTopic, '0deg', 'Autoplay must turn the wheel');
    await title.evaluate(async heading => {
      const [morph] = heading.getAnimations();
      if (!morph) throw Error('The same title must animate into the reading position');
      morph.pause();
      await morph.ready;
      morph.currentTime = morph.effect.getTiming().duration / 4;
    });
    const quarter = await title.boundingBox();
    await title.evaluate(async heading => {
      const [morph] = heading.getAnimations();
      const article = document.querySelector('.overview-details article:not([hidden])');
      const [reveal] = article.getAnimations();
      reveal.pause();
      await reveal.ready;
      morph.currentTime = reveal.currentTime = morph.effect.getTiming().duration / 2;
      if (heading.getBoundingClientRect().bottom > article.getBoundingClientRect().top &&
          Number(getComputedStyle(article).opacity) > .01) {
        throw Error('The incoming topic must give the moving title room to clear it');
      }
    });
    assert.deepEqual(await overviewPosition(page), position, 'The wheel and next section must stay in place during the title morph');
    const mid = await title.boundingBox();
    await hero.screenshot({ path: `${screenshots}/overview-morph.png` });
    await title.evaluate(heading => heading.getAnimations()[0].finish());
    const compact = await title.boundingBox();
    assert.ok(intro.width > mid.width && mid.width > compact.width &&
      intro.y > mid.y && mid.y > compact.y, 'The title must move and shrink through an intermediate frame');
    for (const key of ['width', 'y']) {
      const expected = intro[key] + (compact[key] - intro[key]) / 4;
      assert.ok(Math.abs(quarter[key] - expected) < 1, 'Overview title must make one quarter of its movement in one quarter of the morph');
    }
    await details.evaluate(panel => panel.getAnimations({ subtree: true })
      .filter(animation => animation.effect.getTiming().iterations !== Infinity).forEach(animation => animation.finish()));
    await hero.screenshot({ path: `${screenshots}/overview-autoplay.png` });

    const panelHeight = await details.evaluate(panel => panel.offsetHeight);
    for (const id of ['sensorvergleich', 'kreatives-biofeedback', 'herzsignal', 'atemsignal', 'anwendungen']) {
      await page.clock.runFor(15000);
      assert.deepEqual(await overviewPosition(page), position, 'Autoplay must keep the wheel and following section in place');
      assert.equal(await details.evaluate(panel => panel.offsetHeight), panelHeight, 'All topics must share one panel height');
      assert.equal(await selection(), id, 'Autoplay must visit the spokes in order and wrap around');
    }

    await page.clock.runFor(14000);
    // The virtual timer advances faster than the browser paints the wheel transition.
    await hero.locator('.map-wheel').evaluate(wheel => Promise.all(wheel.getAnimations().map(animation => animation.finished)));
    const ecg = await hero.locator('button.signal-ecg .map-icon').boundingBox();
    await page.mouse.click(ecg.x + ecg.width / 2, ecg.y + ecg.height / 2);
    assert.equal(await selection(), 'herzsignal', 'Clicking a topic must select it immediately');
    await page.clock.runFor(14999);
    assert.equal(await selection(), 'herzsignal', 'A click must give the new topic a full 15 seconds');
    await page.clock.runFor(1);
    assert.equal(await selection(), 'atemsignal');

    await hero.locator('button[aria-expanded="true"]').press('Enter');
    assert.ok(await details.isHidden(), 'The selected topic must remain dismissible');
    assert.equal(await title.evaluate(heading => heading.getAnimations().length), 1, 'The title must also morph back');
    await hero.locator('button.signal-ecg').press('Enter');
    await page.clock.runFor(15000);
    assert.equal(await selection(), 'herzsignal', 'Autoplay must preserve a topic with keyboard focus inside it');
    await page.keyboard.press('Escape');
    assert.ok(await details.isHidden());

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.clock.runFor(30000);
    assert.ok(await details.isHidden(), 'Reduced motion must disable automatic topic changes');
    assert.equal(await title.evaluate(heading => heading.getAnimations().length), 0);
    const game = hero.locator('.flight-preview');
    await hero.locator('button.map-creative').press('Enter');
    await game.scrollIntoViewIfNeeded();
    const flightFrame = () => game.evaluate(figure => ({
      altitudeY: figure.querySelector('.flight-plane').transform.baseVal.getItem(0).matrix.f,
      gauge: new DOMMatrix(getComputedStyle(figure.querySelector('.flight-gauge i')).transform).a,
      ecg: figure.querySelector('.flight-ecg g').getAttribute('transform'),
      ring: figure.querySelector('.flight-rings circle:last-child').getAttribute('transform'),
    }));
    const still = await flightFrame();
    await page.clock.runFor(500);
    assert.deepEqual(await flightFrame(), still, 'Reduced motion must keep the gameplay preview still');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const frames = [];
    for (let i = 0; i < 16; i++) {
      await page.clock.runFor(450);
      frames.push(await flightFrame());
    }
    const high = frames.reduce((a, b) => a.gauge > b.gauge ? a : b);
    const low = frames.reduce((a, b) => a.gauge < b.gauge ? a : b);
    assert.ok(high.gauge - low.gauge > .7 && low.altitudeY - high.altitudeY > 50,
      'A rising excitement signal must lift the plane through the course');
    assert.ok(new Set(frames.map(frame => frame.ecg)).size > 8 && new Set(frames.map(frame => frame.ring)).size > 8,
      'The ECG strip and approaching rings must advance during flight');
    await game.screenshot({ path: `${screenshots}/polar-plane-flight.png` });
    console.log('chromium desktop overview autoplay and title morph: passed');
  } finally {
    await page.close();
  }
}

async function checkTopicTeam(details, topic, { english = false, measured = true } = {}) {
  const scientists = ['George Fejer', 'Dr. Alexandros Kastrinogiannis'];
  const hardware = 'Alex Cuthbertson';
  const software = 'Daniel Artamendi';
  const teams = {
    anwendungen: [software],
    sensorvergleich: [...scientists, hardware],
    atemsignal: [...scientists, hardware],
    herzsignal: [...scientists, hardware],
    'kreatives-biofeedback': [...scientists, software],
    signale: [...scientists, hardware, software],
  };
  const team = details.getByRole('list', { name: english ? 'Responsible team members' : 'Verantwortliche Teammitglieder' });
  assert.equal(await team.count(), 1, `${topic} must show its own team at the bottom`);
  assert.deepEqual(await team.locator('.topic-person-name:visible').allInnerTexts(), teams[topic]);
  const rows = await team.locator('li:visible').evaluateAll((items, software) => items.map(item => {
    const portrait = item.querySelector('.portrait');
    const name = item.querySelector('.topic-person-name').textContent;
    const danielPortrait = document.querySelector('.person[aria-labelledby="daniel-artamendi"] .portrait');
    const bio = item.querySelector('p:last-child');
    const photo = portrait.getBoundingClientRect();
    const text = bio.getBoundingClientRect();
    return {
      sideBySide: photo.width > 0 && Math.abs(photo.width - photo.height) < 1 && photo.right < text.left,
      avatar: portrait.matches('img[alt=""]') && portrait.complete && portrait.naturalWidth > 0 &&
        (name !== software || portrait.currentSrc === danielPortrait?.currentSrc),
      fits: bio.scrollWidth <= bio.clientWidth + 1 && bio.scrollHeight <= bio.clientHeight + 1,
      measured: Number(bio.dataset.measuredLines) > 0,
      translated: bio.textContent === bio.dataset.en,
    };
  }), software);
  assert.ok(rows.every(row => row.sideBySide && row.avatar && row.fits &&
    (!measured || row.measured) && row.translated === english), `${topic} must show readable, localized profiles beside portraits`);
}

async function checkTeamHover(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  try {
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('html[data-text-measurement="ready"]').waitFor({ state: 'attached' });
    const cards = page.locator('#team .person');
    const first = cards.first();
    const second = cards.nth(1);
    const open = cards.locator('.person-details[open]');
    await page.clock.install();
    await page.clock.pauseAt(new Date(Date.now() + 1000));

    await first.hover();
    await page.clock.fastForward(4999);
    assert.equal(await open.count(), 0, 'A short mouse hover keeps the profile compact');
    await page.mouse.move(0, 0);
    await page.clock.fastForward(5000);
    assert.equal(await open.count(), 0, 'Leaving a card cancels its hover delay');

    await first.hover();
    await page.clock.fastForward(4999);
    assert.equal(await open.count(), 0, 'Returning to a card starts a fresh delay');
    await page.clock.fastForward(1);
    assert.equal(await first.locator('.person-details[open]').count(), 1,
      'Five seconds over the card opens its profile');
    await page.mouse.move(0, 0);
    assert.equal(await open.count(), 1, 'Leaving an expanded profile keeps it open');

    const detailLink = first.locator('.person-extra a').first();
    await detailLink.focus();
    await second.hover();
    await page.clock.fastForward(5000);
    assert.ok(await detailLink.evaluate(link => link === document.activeElement),
      'A hover must leave a focused link in an open profile available');
    await detailLink.blur();
    await page.mouse.move(0, 0);

    await second.hover();
    await page.clock.fastForward(5000);
    assert.equal(await open.count(), 1, 'A hover-opened profile closes its peer');
    assert.equal(await second.locator('.person-details[open]').count(), 1);
    await second.locator('.portrait').click();
    await page.clock.fastForward(5000);
    assert.equal(await open.count(), 0, 'Clicking the expanded card closes it without restarting the delay');
    console.log(`${browser.browserType().name()} team hover: passed`);
  } finally {
    await page.close();
  }
}
async function checkTeamMorph(browser, name, viewport, phone = false) {
  const page = await browser.newPage({
    viewport, hasTouch: phone, isMobile: phone, colorScheme: phone ? 'dark' : 'light', reducedMotion: 'no-preference',
  });
  try {
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('html[data-text-measurement="ready"]').waitFor({ state: 'attached' });
    const card = page.locator('#team .person[aria-labelledby="alex-cuthbertson"]');
    const summary = card.locator('summary');
    await card.scrollIntoViewIfNeeded();
    if (!phone) {
      await page.locator('.idea-map button.signal-ecg').press('Enter');
      const polar = page.locator('#herzsignal').getByRole('link', { name: 'Polar Stream Mini', exact: true });
      for (const [box, label, theme] of [[polar, 'polar-stream', 'light'], [card, 'team', 'light'], [card, 'team-dark', 'dark']]) {
        await page.emulateMedia({ colorScheme: theme });
        await page.locator(`html[data-theme="${theme}"]`).waitFor({ state: 'attached' });
        await box.hover();
        const glow = await box.evaluate(async element => {
          const pulse = element.getAnimations().find(animation => animation.animationName === 'card-border-glow');
          if (!pulse || pulse.effect.getTiming().iterations !== Infinity) {
            throw Error('The hovered card border must glow in a repeating cycle');
          }
          pulse.pause();
          await pulse.ready;
          const frames = [0, .5].map(phase => {
            pulse.currentTime = pulse.effect.getTiming().duration * phase;
            return getComputedStyle(element).boxShadow;
          });
          const style = getComputedStyle(element);
          return { frames, border: style.borderTopColor, cursor: style.cursor };
        });
        assert.notEqual(...glow.frames, 'Border glow must brighten within each cycle');
        assert.equal(glow.border, 'rgb(255, 255, 255)');
        assert.equal(glow.cursor, 'pointer');
        assert.match(glow.frames[1], /rgba?\(255, 255, 255/);
        assert.ok(Math.max(...[...glow.frames[1].matchAll(/(\d+)px/g)].map(match => Number(match[1]))) >= 30,
          'The bright white halo should extend well beyond the border');
        await page.screenshot({ path: `${screenshots}/${name}-${label}-glow.png` });
        await page.mouse.move(0, 0);
        assert.equal(await box.evaluate(element => element.getAnimations().length), 0, 'The pulse stops on pointer exit');
      }
      await page.emulateMedia({ colorScheme: 'light' });
      await page.locator('html[data-theme="light"]').waitFor({ state: 'attached' });
      await page.locator('.overview-details button.close-topic').press('Enter');
    }

    const disclosure = card.locator('.person-details');
    const timing = await disclosure.evaluate(element => {
      const reveal = getComputedStyle(element, '::details-content');
      return [reveal.transitionProperty, reveal.transitionDuration, reveal.transitionTimingFunction, reveal.overflow];
    });
    assert.deepEqual(timing, ['block-size', '0.62s', 'linear', 'clip']);
    // Slow the shared clock so the screenshots capture the live transition.
    await page.addStyleTag({ content: ':root { --morph-ms: 2000; }' });
    const positionCard = () => card.evaluate(element => window.scrollBy({
      top: element.getBoundingClientRect().top - 32, behavior: 'instant',
    }));
    const toggle = () => phone ? card.locator('.portrait').tap() : summary.press('Enter');
    const profile = await card.elementHandle();
    const width = () => card.evaluate(element => element.getBoundingClientRect().width);
    const frames = async opening => {
      const results = [];
      for (const progress of [.25, .5, .75]) {
        const frame = await page.waitForFunction(({ profile, progress, opening }) => {
          const disclosure = profile.querySelector('.person-details');
          const extra = disclosure.querySelector('.person-extra');
          const visibleHeight = parseFloat(getComputedStyle(disclosure, '::details-content').blockSize);
          const fraction = visibleHeight / extra.offsetHeight;
          if (Math.abs((opening ? fraction : 1 - fraction) - progress) > .08) return false;
          const card = profile.getBoundingClientRect();
          const biography = disclosure.getBoundingClientRect();
          const affiliations = profile.querySelector('.affiliations').getBoundingClientRect();
          const nextRow = profile.parentElement.nextElementSibling.getBoundingClientRect();
          return {
            width: card.width,
            height: biography.height,
            contained: biography.left >= card.left && biography.right <= card.right &&
              biography.top >= affiliations.bottom - 1 && biography.bottom <= card.bottom &&
              card.bottom <= nextRow.top,
          };
        }, { profile, progress, opening });
        results.push(await frame.jsonValue());
        if (progress === .5) {
          await page.screenshot({ path: `${screenshots}/${name}-team-morph${opening ? '' : '-close'}.png` });
        }
      }
      await page.waitForFunction(({ profile, opening }) => {
        const disclosure = profile.querySelector('.person-details');
        const visible = parseFloat(getComputedStyle(disclosure, '::details-content').blockSize);
        return opening ? Math.abs(visible - disclosure.querySelector('.person-extra').offsetHeight) < 1 : visible === 0;
      }, { profile, opening });
      return results;
    };
    await positionCard();
    const compactWidth = await width();
    await toggle();
    const opening = await frames(true);
    const expandedWidth = await width();
    assert.ok(phone || expandedWidth > compactWidth, 'The profile widens on desktop');
    await positionCard();
    await toggle();
    const closing = await frames(false);
    assert.ok(opening[0].height < opening[1].height && opening[1].height < opening[2].height &&
      closing[0].height > closing[1].height && closing[1].height > closing[2].height,
    'The biography unfolds and retracts with the card');
    for (const frame of [...opening, ...closing]) {
      assert.ok(frame.contained, 'The biography stays below the affiliations and inside its card');
      assert.ok(phone || (frame.width > compactWidth && frame.width < expandedWidth),
        'The card changes width throughout the reveal');
    }

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: reduce)').matches &&
      getComputedStyle(document.documentElement).scrollBehavior === 'auto');
    await toggle();
    if (phone) await toggle();
    else {
      await summary.press('Escape');
      assert.ok(await summary.evaluate(control => control === document.activeElement));
    }
    assert.equal(await card.locator('.person-details').getAttribute('open'), null);
    assert.ok(await card.locator('.person-extra').isHidden());
    assert.equal(await disclosure.evaluate(element =>
      getComputedStyle(element, '::details-content').transitionDuration), '0s',
    'Reduced motion must apply the profile state immediately');
    console.log(`${name} ${viewport.width}px team morph: passed`);
  } finally {
    await page.close();
  }
}

async function checkTeamExpansion(page, phone, mode, { width, height }) {
  const profiles = page.locator('#team .person');
  assert.equal(await profiles.count(), 4);
  const details = profiles.locator('.person-details');
  assert.equal(await details.count(), 4, 'Every team card needs an expandable profile');
  assert.equal(await details.locator('.person-extra:visible').count(), 0, 'Profiles start compact');
  const size = profile => profile.evaluate(card => ({
    width: card.getBoundingClientRect().width,
    height: card.getBoundingClientRect().height,
    portrait: card.querySelector('.portrait').getBoundingClientRect().width,
    role: parseFloat(getComputedStyle(card.querySelector('.person-description')).fontSize),
  }));
  const before = await size(profiles.first());
  const first = details.first().locator('summary');
  const clickProfile = profile => mode === 'no-js'
    ? profile.locator('summary').click()
    : profile.locator('.portrait').click();
  if (mode === 'no-js') await first.click();
  else if (phone) await profiles.first().locator('.portrait').tap();
  else {
    await first.press('Enter');
    assert.ok(await profiles.first().evaluate(card =>
      card.querySelector('summary').matches(':focus-visible') && getComputedStyle(card).outlineStyle === 'solid'),
    'Keyboard focus must outline the entire profile card');
  }
  assert.ok(await details.first().locator('.person-extra').isVisible(), 'Activation reveals the full profile');
  const after = await size(profiles.first());
  assert.ok(after.height > before.height && after.portrait > before.portrait,
    'The expanded profile and portrait must grow');
  assert.ok(after.role >= before.role && (mode === 'large-text' || after.role > before.role),
    'The role description must grow while respecting an explicit font-size override');
  if (width > 680) {
    assert.ok(after.width > before.width, 'The expanded profile must widen in a two-column row');
  }
  const second = details.nth(1).locator('summary');
  await clickProfile(profiles.nth(1));
  assert.equal(await details.locator('.person-extra:visible').count(), 1, 'Opening a profile closes its peer');
  assert.ok(await details.nth(1).locator('.person-extra').isVisible());
  if (mode !== 'no-js') {
    await second.press('Escape');
    assert.ok(await second.evaluate(summary => summary === document.activeElement));
  } else await clickProfile(profiles.nth(1));
  assert.equal(await details.locator('.person-extra:visible').count(), 0, 'The active profile can be closed');

  for (const [index, profile] of (await profiles.all()).entries()) {
    const order = await profile.evaluate(card => [...card.children].map(region => region.className));
    assert.deepEqual(order, ['person-heading', 'person-description', 'profile-links', 'affiliations', 'person-details']);
    await clickProfile(profile);
    const extra = profile.locator('.person-extra');
    const text = profile.locator('[data-measure]:visible');
    if (mode !== 'no-js') {
      await page.waitForFunction(card => [...card.querySelectorAll('[data-measure]')].every(element =>
        !element.getClientRects().length || Number(element.dataset.measuredLines) > 0), await profile.elementHandle());
    }
    assert.deepEqual(await text.evaluateAll(elements => elements
      .filter(element => element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1)
      .map(element => element.textContent.trim())), [], 'Expanded text must fit without clipping');
    for (const link of await extra.locator('.inline-link').all()) {
      const bounds = await link.boundingBox();
      assert.ok(bounds?.height >= 44 && bounds.width >= 44, 'Published work links need full touch targets');
    }
    if (index === 0 && (width === 1440 || (width === 390 && height === 844))) {
      const browser = page.context().browser().browserType().name();
      await profile.screenshot({ path: `${screenshots}/${browser}-${width}x${height}-${mode}-team-open.png` });
    }
    await clickProfile(profile);
  }
}

async function checkPage(browser, name, width, height, mode = 'default') {
  const phone = width <= 844;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: phone,
    isMobile: phone,
    colorScheme: mode === 'dark' ? 'dark' : 'light',
    reducedMotion: 'reduce',
    javaScriptEnabled: mode !== 'no-js',
  });
  page.setDefaultTimeout(7000);
  const failed = [];
  page.on('pageerror', error => failed.push(error.message));
  page.on('request', request => {
    if (new URL(request.url()).origin !== new URL(url).origin) failed.push(request.url());
  });
  page.on('response', response => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  try {
    const response = await page.goto(url, { waitUntil: 'networkidle' });
    assert.ok(response?.ok(), 'Website must load successfully');
    const sections = page.locator('main > section > div:first-child :is(h1, h2)');
    assert.deepEqual(await sections.allTextContents(), ['Pulsraum', 'Projektverlauf', 'Team']);
    if (width >= 844) {
      const heading = await page.locator('.hero-heading').boundingBox();
      const map = await page.locator('.idea-map').boundingBox();
      const hero = await page.locator('.hero').boundingBox();
      assert.ok(Math.abs(map.x + map.width - hero.x - hero.width) < 1 && heading.x + heading.width <= map.x,
        'The wheel should sit at the right edge of the overview, beside the text');
    }
    if (mode === 'default' && [844, 900].includes(width)) {
      if (phone) {
        const menu = await page.locator('.site-header nav').boundingBox();
        const lastNode = await page.locator('.idea-node, .map-hub').evaluateAll(nodes =>
          Math.max(...nodes.map(node => node.getBoundingClientRect().bottom)));
        assert.ok(lastNode <= menu.y, 'All overview topics should clear the bottom menu in landscape');
      }
      const copy = await page.locator('.milestone-layout > div').first().boundingBox();
      const art = await page.locator('#projektverlauf .milestone-figure').first().boundingBox();
      assert.ok(copy.x + copy.width <= art.x, 'Milestone illustrations should sit beside the text at this width');
    }
    const navigation = page.getByRole('navigation', { name: 'Hauptnavigation' });
    assert.deepEqual(await navigation.getByRole('link').allTextContents(), ['Grundlagen', 'Projektverlauf', 'Team']);
    assert.equal(await page.getByRole('contentinfo').getByRole('link', { name: 'Auf GitHub mitmachen' }).getAttribute('href'),
      'https://github.com/GeorgeFejer91/Pulsraum/issues');
    const profiles = page.locator('#team .person');
    for (const profile of await profiles.all()) {
      assert.equal(await profile.locator('h3').count(), 1);
      assert.ok(await profile.locator('.person-role').textContent());
      assert.ok(await profile.locator('a').count(), 'Each profile needs a relevant website');
    }
    const george = profiles.filter({ has: page.getByRole('heading', { name: 'George Fejer' }) });
    assert.equal(await george.locator('img.portrait').getAttribute('src'), 'assets/team/crop_selfie.png');
    const affiliations = george.locator('figure.affiliations');
    assert.equal(await affiliations.getByRole('link', { name: 'Max-Planck-Institut für Bildungsforschung' })
      .locator('img').getAttribute('src'), 'assets/team/mpib-de.svg');
    assert.equal(await affiliations.getByRole('link', { name: 'Universität Konstanz' })
      .locator('img').getAttribute('src'), 'assets/team/universitaet-konstanz.svg');
    assert.equal(await affiliations.locator('.affiliation-logos').evaluate(row => getComputedStyle(row).backgroundColor),
      'rgba(0, 0, 0, 0)', 'The profile surface must show through the affiliation row');
    const profileUrls = {
      'Forschungsprofil': 'https://www.georgefejer.com/',
      'Google Scholar': 'https://scholar.google.com/citations?user=GPARoloAAAAJ&hl=en',
      'GitHub': 'https://github.com/GeorgeFejer91',
      'LinkedIn': 'https://www.linkedin.com/in/george-fejer1/',
      'ORCID': 'https://orcid.org/0000-0002-4904-5504',
      'X': 'https://twitter.com/GeorgeFejer',
    };
    for (const [name, url] of Object.entries(profileUrls)) {
      const link = george.locator('.profile-links').getByRole('link', { name, exact: true });
      assert.equal(await link.getAttribute('href'), url);
      assert.ok(await link.locator('svg').isVisible(), `${name} needs a visible icon`);
      const bounds = await link.boundingBox();
      assert.ok(bounds.width >= 44 && bounds.height >= 44, `${name} needs a full touch target`);
    }
    const kastrinogiannis = profiles.filter({ has: page.getByRole('heading', { name: 'Dr. Alexandros Kastrinogiannis' }) });
    assert.equal(await kastrinogiannis.count(), 1, 'Alexandros Kastrinogiannis needs his own profile');
    assert.equal(await kastrinogiannis.locator('.person-role').textContent(), 'Psychophysiologie und immersive Forschung');
    assert.equal(await kastrinogiannis.locator('img.portrait').getAttribute('src'), 'assets/team/alexandros-kastrinogiannis.webp');
    const leipzig = kastrinogiannis.getByRole('link', { name: 'Max-Planck-Institut für Kognitions- und Neurowissenschaften' });
    assert.equal(await leipzig.locator('img').getAttribute('src'), 'assets/team/mpi-cbs-de.svg');
    assert.equal(await kastrinogiannis.getByRole('link', { name: 'Google Scholar-Suche' })
      .locator('use').getAttribute('href'), '#link-scholar');
    assert.equal(await kastrinogiannis.getByRole('link', { name: 'GitHub', exact: true })
      .getAttribute('href'), 'https://github.com/alkastrinogiannis');
    assert.deepEqual(await profiles.evaluateAll(cards => cards.map(card =>
      [...card.querySelectorAll('.profile-links use')].map(icon => icon.getAttribute('href')))), [
      ['#link-website', '#link-scholar', '#link-github', '#link-linkedin', '#link-orcid', '#link-x'],
      ['#link-website', '#link-linkedin'],
      ['#link-scholar', '#link-github', '#link-linkedin', '#link-orcid'],
      ['#link-website', '#link-linkedin', '#link-github'],
    ]);
    for (const link of await profiles.locator('.profile-links a').all()) {
      const bounds = await link.boundingBox();
      assert.ok(bounds?.height >= 44 && bounds.width >= 44, 'Profile and publication links need full touch targets');
    }
    assert.deepEqual(await page.locator('a[href]').evaluateAll(links =>
      links.filter(link => !link.querySelector('svg, img')).map(link => link.getAttribute('href'))), [],
    'Every hyperlink needs an icon or institutional wordmark');
    assert.deepEqual(await page.locator('a[href]').evaluateAll(links => links.filter(link =>
      link.getAttribute('href').startsWith('#') ? link.target :
        link.target !== '_blank' || !link.relList.contains('noopener') ||
        !link.getAttribute('aria-describedby')?.split(/\s+/)
          .some(id => id === 'new-window' && document.getElementById(id)?.textContent.trim())
    ).map(link => link.getAttribute('href'))), [], 'Page and media links open separately and describe this behavior');
    const publications = page.locator('.publication-card');
    assert.deepEqual(await publications.locator('a').evaluateAll(links => links.map(link => link.href)), [
      'https://doi.org/10.1109/JBHI.2014.2307913',
      'https://doi.org/10.1109/JBHI.2014.2307913',
      'https://doi.org/10.1109/JBHI.2014.2307913',
      'https://doi.org/10.1145/3780045.3780061',
      'https://doi.org/10.18420/muc2025-mci-ws11-174',
      'https://doi.org/10.1111/psyp.70278',
      'https://doi.org/10.1177/25152459241297674',
      'https://nbn-resolving.org/urn:nbn:de:gbv:18-ediss-135173',
      'https://doi.org/10.1111/psyp.14253',
    ]);
    assert.equal(await publications.locator('h3, h4, h5').count(), await publications.count());
    assert.equal(await publications.locator('.publication-meta').count(), await publications.count());
    for (const image of await page.locator('#team img').all()) {
      assert.ok(await image.evaluate(async element => {
        await element.decode();
        return element.naturalWidth > 0;
      }), 'Published images must load, including logos inside collapsed profiles');
    }
    const milestones = page.getByRole('region', { name: /^(Projektverlauf|Project timeline)$/ });
    if (mode !== 'no-js') {
      await page.locator('html[data-text-measurement="ready"]').waitFor({ state: 'attached' });
      if (name === 'chromium') await page.keyboard.press('Tab');
      else await page.locator('.skip-link').focus();
      assert.equal(await page.locator('.skip-link:focus-visible').count(), 1);
    }
    const map = page.locator('.idea-map');
    const details = page.locator('.overview-details');
    const hub = map.locator('.map-hub');
    const prefix = `${screenshots}/${name}-${width}x${height}-${mode}`;
    const topicGroups = details.locator('article:visible > :is(.topic-copy, .topic-team)');
    await checkWheelLabels(map, { role: mode === 'no-js' ? 'link' : 'button' });
    if (mode !== 'no-js') {
      await page.locator('html[data-text-measurement="ready"]').waitFor({ state: 'attached' });
      assert.ok(await details.isHidden());
      if (width === 1440 && mode === 'default') {
        await page.locator('.hero-heading').evaluate(() => { location.hash = 'lokale-daten'; });
        await page.locator('#anwendungen:visible').waitFor();
        await page.locator('.hero-heading').evaluate(() => { location.hash = 'projekt'; });
        await details.waitFor({ state: 'hidden' });
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      const position = await overviewPosition(page);
      let panelHeight;
      let topicSlotHeights;
      let openPosition;
      for (const node of await map.locator('.idea-node').all()) {
        await node.press('Enter');
        const topic = await node.getAttribute('aria-controls');
        const target = page.locator('#' + topic);
        assert.ok(await target.isVisible());
        assert.equal(await node.getAttribute('aria-expanded'), 'true');
        assert.equal(await details.locator(':scope > article:visible').count(), 1);
        if (await target.evaluate(el => el.matches('.signal-figure'))) assert.equal(await details.locator('.signal-figure:visible').count(), 1);
        assert.ok(await target.locator('h2').evaluate(el => el === document.activeElement));
        if (width >= 844) {
          const spoke = await node.boundingBox();
          const center = await hub.boundingBox();
          assert.ok(spoke.x + spoke.width / 2 < center.x + center.width / 2,
            'A selected spoke must turn toward its details on the left');
        }
        await checkTopicTeam(details, topic);
        await checkTopicFit(details);
        await checkFoundationLinks(details, topic);
        if (topic === 'anwendungen') {
          assert.match(await target.locator('.topic-copy').innerText(), /entwickeln.*quelloffene.*ohne Cloud.*nach Abschluss der Entwicklung/s);
        }
        if (topic === 'sensorvergleich') await checkBenchmarkTopic(details);
        if (width === 1440 || mode === 'dark') {
          await details.screenshot({ path: `${prefix}-${topic}.png` });
        }
        panelHeight ??= await details.evaluate(panel => panel.offsetHeight);
        if (width >= 844) {
          const heights = await topicGroups.evaluateAll(groups => groups.map(group => group.offsetHeight));
          assert.equal(heights.length, 2);
          topicSlotHeights ??= heights;
          assert.deepEqual(heights, topicSlotHeights, 'Every topic must use the same two slot heights');
        }
        openPosition ??= await overviewPosition(page);
        assert.deepEqual(await overviewPosition(page), openPosition, 'Changing topics must keep the wheel and following section in place');
        assert.equal(await details.evaluate(panel => panel.offsetHeight), panelHeight);
        assert.deepEqual(openPosition.slice(0, 2), position.slice(0, 2), 'The wheel must stay in place when a topic opens');
      }
      await page.keyboard.press('Escape');
      assert.ok(await details.isHidden());
      assert.ok(await map.locator('.idea-node.map-creative').evaluate(el => el === document.activeElement));
      assert.deepEqual(await overviewPosition(page), position, 'Dismissing a topic must restore the overview layout');
      await hub.press('Space');
      await checkTopicFit(details);
      assert.deepEqual(await overviewPosition(page), openPosition, 'The hub must occupy the same layout as other topics');
      assert.equal(await details.evaluate(panel => panel.offsetHeight), panelHeight);
      if (topicSlotHeights) {
        assert.deepEqual(await topicGroups.evaluateAll(groups => groups.map(group => group.offsetHeight)), topicSlotHeights,
          'The hub must use the same measured space as the spokes');
      }
    } else {
      await page.locator('.hero-heading').evaluate(heading => { location.hash = 'bausteine'; });
      await page.locator('#projekt #bausteine:target').waitFor({ state: 'visible' });
      assert.ok(await details.isHidden());
      await page.locator('.hero-heading').evaluate(() => { location.hash = 'lokale-daten'; });
      await page.locator('#anwendungen:visible').waitFor();
      await map.getByRole('link', { name: 'Atemsensoren im Vergleich' }).click();
      await checkBenchmarkTopic(details);
      assert.equal(await details.locator('a[href^="#phase-"]').count(), 0);
      await page.locator('#phase-03 .model-link').click();
      assert.ok(await details.locator('#sensorvergleich:target .validation-phone').isVisible());
      await map.locator('.idea-node.map-creative').click();
      await checkFoundationLinks(details, 'kreatives-biofeedback');
      assert.ok(await details.locator('.flight-preview').isVisible());
      assert.equal(await details.getByRole('link', { name: 'Polar Plane auf EC Games öffnen' }).getAttribute('href'),
        'https://ec-games.space/');
      await map.locator('.idea-node.signal-resp').click();
      await checkFoundationLinks(details, 'atemsignal');
      await checkTopicFit(details);
      await map.locator('.idea-node.signal-ecg').click();
      assert.ok(await page.locator('#herzsignal').isVisible());
      assert.ok(await page.locator('#atemsignal').isHidden());
      await checkTopicTeam(details, 'herzsignal', { measured: false });
      await checkFoundationLinks(details, 'herzsignal');
      await hub.click();
    }
    await checkFoundationLinks(details, 'signale');
    await checkTopicTeam(details, 'signale', { measured: mode !== 'no-js' });
    if (mode === 'no-js') await checkTopicFit(details);
    if (width === 1440) {
      assert.ok(await details.evaluate(panel => panel.getBoundingClientRect().bottom + scrollY <= innerHeight),
        'At 1440×900 the complete topic area should fit in the first viewport');
    }
    const signalPanel = page.locator('#projekt .signal-panel');
    assert.equal(await signalPanel.count(), 1, 'Both time series belong together');
    const signals = signalPanel.locator('.signal-figure');
    assert.equal(await signals.count(), 2);
    assert.deepEqual(await signals.locator('h2').allTextContents(), ['Atemsignal', 'EKG']);
    assert.deepEqual(await signals.locator('figcaption p').allTextContents(), ['Atembewegung an Brustkorb und Bauch', 'Herzsignal vom Polar H10']);
    assert.deepEqual(await signals.locator('.signal-rate').allTextContents(), ['Simuliert · 15 Atemzüge/min', 'Simuliert · 72 Schläge/min']);
    assert.equal(await signalPanel.locator('input, button').count(), 0);
    const [breathingPlot, ecgPlot] = await Promise.all((await signals.locator('.signal-drawing').all()).map(plot => plot.boundingBox()));
    assert.ok(breathingPlot.y + breathingPlot.height <= ecgPlot.y && Math.abs(breathingPlot.x - ecgPlot.x) < 1 &&
      Math.abs(breathingPlot.width - ecgPlot.width) < 1, 'Both plots must stack with aligned edges');
    if (mode === 'no-js') await page.emulateMedia({ reducedMotion: 'no-preference' });
    const wave = map.locator('.map-wave.signal-ecg');
    const breathWave = map.locator('.map-wave.signal-resp');
    const signalSpokes = map.locator('.map-spoke:is(.signal-resp, .signal-ecg)');
    const spokeOpacities = () => signalSpokes.evaluateAll(paths => paths.map(path => Number(getComputedStyle(path).opacity)));
    assert.equal(await breathWave.count(), 1, 'The lung node must have its own breathing waveform');
    const pauseOptions = page.locator('label').filter({
      hasText: /Bewegung der Karte pausieren|Animationen pausieren|Pause map motion|Pause animations/i,
    });
    assert.equal(await pauseOptions.count(), 0, 'The site must omit animation pause options');
    assert.equal(await map.evaluate(el => el.getAnimations().length), 0);
    assert.equal(await map.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    assert.ok(await wave.isHidden());
    assert.ok(await breathWave.isHidden());
    const staticOpacities = await spokeOpacities();
    assert.ok(staticOpacities.length === 2 && staticOpacities.every(opacity => opacity > 0),
      'Both static connectors must be visible when their waveforms are hidden');
    for (const figure of await signals.all()) {
      const channel = await figure.evaluate(el => el.classList.contains('signal-resp') ? 'signal-resp' : 'signal-ecg');
      const organ = map.locator('.' + channel + ' .organ-motion');
      assert.ok(await organ.isVisible());
      const strip = figure.locator('.signal-trace');
      assert.ok(await strip.evaluate(g => g.getBBox().width >= 880 && g.getBBox().height > 40),
        'A full simulated trace must load even with motion or JavaScript disabled');
      assert.equal(await strip.evaluate(g => g.getAnimations().length), 0);
      assert.equal(await organ.evaluate(svg => svg.getAnimations({ subtree: true }).length), 0);
    }
    if (mode === 'no-js') {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await details.locator('.fallback-close').click();
    } else await details.locator('button.close-topic').press('Enter');
    const stages = milestones.getByRole('listitem');
    assert.equal(await stages.count(), 5);
    const phaseOnePolar = stages.nth(0).getByRole('link', { name: 'Polar Stream auf GitHub' });
    assert.equal(await phaseOnePolar.count(), 1, 'Phase 01 must offer the Polar Stream repository');
    assert.equal(await phaseOnePolar.getAttribute('href'), 'https://github.com/GeorgeFejer91/Polar-Stream');
    assert.ok(await phaseOnePolar.locator('img').evaluate(async image => {
      await image.decode();
      return image.naturalWidth > 0;
    }), 'Phase 01 must show the Polar Stream logo');
    assert.equal(await stages.nth(0).getByRole('link', { name: 'Excite-O-Meter auf GitHub' }).getAttribute('href'),
      'https://github.com/luisqtr/exciteometer');
    assert.equal(await stages.nth(1).getByRole('link', { name: 'Lyn Phans Projekt auf GitHub' }).getAttribute('href'),
      'https://github.com/lynphan/Mobile-Phone-Breathing-Detection');
    for (const index of [1, 4]) {
      assert.equal(await stages.nth(index).getByRole('link', { name: /^SleepAp-Studie lesen/ }).getAttribute('href'),
        'https://doi.org/10.1109/JBHI.2014.2307913');
    }
    assert.equal(await stages.nth(3).getByRole('link', { name: 'EC Gaming auf GitHub' }).getAttribute('href'),
      'https://github.com/GeorgeFejer91/ECGaming');
    for (const [index, stage] of (await stages.all()).entries()) {
      await checkPhaseFacts(stage, index);
      const completed = index < 2;
      const status = stage.getByRole('checkbox', { name: completed ? 'Abgeschlossen' : 'Geplant', exact: true });
      assert.equal(await status.isChecked(), completed);
      assert.ok(await status.isDisabled(), 'Milestone progress is read-only');
      const card = await stage.locator('.milestone-card').boundingBox();
      const mark = await status.boundingBox();
      const heading = await stage.locator('h3.box-title').boundingBox();
      assert.ok(mark.width >= 44 && mark.height >= 44 && mark.y > card.y &&
        mark.y + mark.height <= heading.y && mark.x + mark.width < card.x + card.width &&
        mark.x > card.x + card.width / 2, 'Each card needs a large status checkbox at the upper right');
      assert.equal(await stage.getByRole('img', { name: /.+/ }).count(), 1,
        'Each milestone needs one named illustration');
      const drawing = stage.locator('.milestone-figure');
      assert.ok(await drawing.isVisible());
      assert.equal(await drawing.evaluate(svg => svg.getAnimations({ subtree: true }).length), 0,
        'Reduced motion must show a still illustration');
    }
    assert.equal(await stages.nth(2).getByRole('link', { name: 'Go Direct Spirometer von Vernier' }).getAttribute('href'),
      'https://www.vernier.com/product/go-direct-spirometer/');
    if (width === 1440 && mode === 'default') {
      assert.equal(await page.locator('a[href$=".blend"]').count(), 0);
      assert.deepEqual(await stages.nth(2).locator('.validation-phone text').allTextContents(),
        ['Smartphone', 'Polar H10', 'Spirometer']);
      assert.equal(await page.locator('a[href*="polar-h10-worn.mp4"]').count(), 0,
        'The inline validation animation needs no separate video link');
    }
    if (mode === 'dark') assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    if (mode === 'spacing') {
      await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-block-end: 2em !important; }' });
      await hub.press('Space');
      await checkTopicTeam(details, 'signale');
      await checkTopicFit(details);
      await details.locator('button.close-topic').press('Enter');
    }
    if (mode === 'large-text') {
      await page.evaluate(() => {
        const elements = [...document.querySelectorAll('a, button, p, h1, h2, h3, dt, figcaption, .milestone-status, .milestone-phase, .menu-switch, .topic-person-name')];
        const sizes = elements.map(element => Number.parseFloat(getComputedStyle(element).fontSize));
        elements.forEach((element, index) => { element.style.fontSize = `${sizes[index] * 2}px`; });
      });
      const picker = page.getByRole('combobox', { name: 'Thema auswählen' });
      await picker.waitFor({ state: 'visible' });
      await picker.selectOption('atemsignal');
      assert.ok(await page.locator('#atemsignal').isVisible());
      assert.ok(await page.locator('#herzsignal').isHidden());
      await checkTopicTeam(details, 'atemsignal');
      await checkTopicFit(details);
      await details.locator('button.close-topic').press('Enter');
    }
    const title = page.getByRole('heading', { name: 'Pulsraum', exact: true });
    const logo = title.locator('svg[aria-hidden="true"]');
    assert.equal(await logo.count(), 1, 'The main title needs the menu logo');
    assert.equal(await logo.locator('use').getAttribute('href'), await page.locator('.wordmark use').getAttribute('href'));
    const mark = await logo.boundingBox();
    const label = await title.locator('span').boundingBox();
    const heading = await title.boundingBox();
    assert.ok(mark.width > 0 && mark.x + mark.width <= label.x &&
      Math.abs(mark.y + mark.height / 2 - label.y - label.height / 2) < 1,
    'The pulse logo must sit to the left of the title and share its vertical center');
    if (width <= 480) {
      const wheel = await map.boundingBox();
      assert.ok(heading.y + heading.height <= wheel.y, 'The wheel should sit below the title on narrow screens');
    }
    const phaseLabels = stages.locator('.milestone-card > .milestone-phase');
    const expectedPhases = ['Phase 01', 'Phase 02', 'Phase 03', 'Phase 04', 'Phase 05'];
    assert.deepEqual(await phaseLabels.allTextContents(), expectedPhases);
    assert.equal(await milestones.getByText('Phase', { exact: true }).count(), 0);
    for (const [index, phase] of (await phaseLabels.all()).entries()) {
      const label = await phase.boundingBox();
      const checkbox = await stages.nth(index).getByRole('checkbox').boundingBox();
      assert.ok(label && checkbox && label.x + label.width <= checkbox.x + 1,
        'The phase label must fit beside the status checkbox');
    }
    await checkNavigation(page, phone);
    if (mode !== 'no-js') {
      await map.locator('button.signal-ecg').press('Enter');
      await navigation.getByRole('link', { name: 'Grundlagen' }).press('Enter');
      assert.ok(await details.isHidden(), 'The Foundations menu must return to the overview at the same hash');
    }
    if (mode === 'default' && (width === 1440 || (name === 'webkit' && width === 390))) {
      const scrollBehavior = () => page.locator('html').evaluate(root => getComputedStyle(root).scrollBehavior);
      assert.equal(await scrollBehavior(), 'auto');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => matchMedia('(prefers-reduced-motion: no-preference)').matches);
      await page.waitForFunction(() => getComputedStyle(document.documentElement).scrollBehavior === 'smooth');
      await map.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await wave.waitFor({ state: 'visible' });
      await breathWave.waitFor({ state: 'visible' });
      assert.deepEqual(await spokeOpacities(), [0, 0],
        'Both waveforms must replace their static connectors during playback');
      const ecgNode = map.locator('button.signal-ecg');
      const icon = await ecgNode.locator('.map-icon').boundingBox();
      await page.mouse.click(icon.x + icon.width / 2, icon.y + icon.height / 2);
      assert.ok(await page.locator('#herzsignal').isVisible());
      assert.ok(await page.locator('#atemsignal').isHidden());
      await map.locator('.map-wheel').evaluate(async wheel => {
        await Promise.all(wheel.getAnimations().map(a => a.finished));
        const matrix = new DOMMatrix(getComputedStyle(wheel).transform);
        if (Math.abs(matrix.b) < .1) throw Error('Choosing ECG must turn the cloud toward its detail');
        const node = wheel.querySelector('button.signal-ecg');
        const iconRotation = parseFloat(getComputedStyle(node).rotate) * Math.PI / 180;
        if (Math.cos(Math.atan2(matrix.b, matrix.a) + iconRotation) < .999)
          throw Error('The icons must remain upright as the cloud turns');
      });
      await map.locator('button.signal-resp').press('Enter');
      await checkRespirationBelt(page.locator('#atemsignal .h10-respiration'));
      await details.locator('button.close-topic').press('Enter');
      await hub.press('Enter');
      await map.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await page.waitForFunction(el => el.getAnimations()[0]?.playState === 'running', await map.elementHandle());
      await checkMapMotion(map);
      await map.screenshot({ path: `${screenshots}/${name}-${width}x${height}-map-signals.png` });
      for (const figure of await signals.all()) {
        await figure.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
        const strip = await figure.locator('.signal-trace').elementHandle();
        await page.waitForFunction(g => g.getAnimations()[0]?.playState === 'running', strip);
        const channel = await figure.evaluate(el => el.classList.contains('signal-resp') ? 'signal-resp' : 'signal-ecg');
        const organ = map.locator('.' + channel + ' .organ-motion');
        await page.waitForFunction(g => g.getAnimations()[0]?.playState === 'running', await organ.elementHandle());
        const expandedAt = await figure.evaluate(el => el.classList.contains('signal-resp') ? .082 : .0316);
        const organWidths = await organ.evaluate(async (g, peak) => {
          const animation = g.getAnimations()[0];
          const trace = document.querySelector('.signal-figure.' + (g.closest('.signal-resp') ? 'signal-resp' : 'signal-ecg') + ' .signal-trace').getAnimations()[0];
          if (Math.abs(animation.startTime - trace.startTime) > 1 || animation.effect.getTiming().duration !== trace.effect.getTiming().duration)
            throw Error('The organ and trace must share their playback timing');
          animation.pause();
          await animation.ready;
          animation.currentTime = 0;
          const rest = g.getBoundingClientRect().width;
          animation.currentTime = peak * animation.effect.getTiming().duration;
          return [rest, g.getBoundingClientRect().width];
        }, expandedAt);
        assert.ok(organWidths[1] > organWidths[0] * 1.1, 'The lungs and heart must expand at their respective signal peaks');
        // Hold the actual endpoint so the second copy, before wraparound, is visible.
        await strip.evaluate(async g => {
          const animation = g.getAnimations()[0];
          animation.pause();
          await animation.ready;
          const effect = animation.effect;
          if (effect.getTiming().iterations !== Infinity) throw new Error('Signal must loop continuously');
          effect.updateTiming({ iterations: 1, fill: 'both' });
        });
        const seek = async cycles => {
          await strip.evaluate((g, offset) => {
            const animation = g.getAnimations()[0];
            animation.currentTime = animation.effect.getTiming().duration * offset;
          }, cycles);
        };
        const copies = figure.locator('.signal-trace use');
        assert.equal(await copies.first().getAttribute('href'), await copies.last().getAttribute('href'));
        const plotOffset = copy => copy.evaluate(el => {
          const r = el.getBoundingClientRect(), plot = el.closest('.signal-drawing').getBoundingClientRect();
          return { x: r.x - plot.x, y: r.y - plot.y };
        });
        await seek(0);
        const start = await plotOffset(copies.first());
        await seek(0.25);
        assert.ok((await plotOffset(copies.first())).x < start.x - 10, 'Samples must scroll left');
        await seek(1);
        const end = await plotOffset(copies.last());
        assert.ok(Math.abs(end.x - start.x) < 0.5 && Math.abs(end.y - start.y) < 0.5,
          'The second copy must align with the first at the loop boundary');
      }
      await details.locator('button.close-topic').press('Enter');
      for (const stage of await stages.all()) {
        const drawing = stage.locator('.milestone-figure');
        await drawing.evaluate(svg => svg.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await page.waitForFunction(svg => {
          const animations = svg.getAnimations({ subtree: true });
          return animations.length > 0 && animations.every(animation => animation.playState === 'running' &&
            animation.effect.getTiming().iterations === Infinity);
        },
          await drawing.elementHandle());
        // Seek past the initial cycle and check that the browser keeps advancing.
        await drawing.evaluate(svg => {
          for (const animation of svg.getAnimations({ subtree: true })) {
            const { delay, duration } = animation.effect.getTiming();
            animation.currentTime = delay + duration * 2;
          }
        });
        await page.waitForFunction(svg => {
          const animations = svg.getAnimations({ subtree: true });
          return animations.length > 0 && animations.every(animation => {
            const { currentIteration, progress } = animation.effect.getComputedTiming();
            return currentIteration >= 2 && progress > 0;
          });
        }, await drawing.elementHandle());
        if (await drawing.evaluate(svg => svg.matches('.h10-transfer'))) await checkEcgBelt(drawing);
        if (await drawing.locator('.breathing-rig').count()) await checkBreathingPhases(drawing);
        if (await drawing.evaluate(svg => svg.matches('.validation-phone'))) await checkValidationBreath(drawing);
        if (await drawing.evaluate(svg => svg.matches('.local-analysis'))) await checkLocalRecording(drawing);
        if (await drawing.evaluate(svg => svg.matches('.sleep-recording'))) await checkOvernightRecording(drawing);
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    }
    await checkLayout(page);
    assert.ok(await stages.nth(3).locator('.recording-gap').evaluate(group =>
      group.querySelector('text').getBoundingClientRect().right + 1 < group.querySelector('path').getBoundingClientRect().left),
    'The gap label must leave space for the interrupted trace, including with increased letter spacing');
    await checkTeamExpansion(page, phone, mode, { width, height });
    const validation = stages.nth(2).locator('.validation-phone');
    const streams = await validation.locator('.trace').evaluateAll(paths => paths.map(path => {
      const label = path.parentElement.parentElement.querySelector('.plot-label');
      return {
        color: getComputedStyle(path).stroke,
        pattern: getComputedStyle(path).strokeDasharray,
        labelColor: getComputedStyle(label).fill,
        labelFits: label.getBoundingClientRect().bottom < path.getBoundingClientRect().top + 1,
      };
    }));
    assert.equal(streams.length, 3);
    assert.equal(new Set(streams.map(stream => stream.color)).size, 3, 'Each device needs a distinct trace color');
    assert.equal(new Set(streams.map(stream => stream.pattern)).size, 3, 'Each device needs a distinct line pattern');
    assert.ok(streams.every(stream => stream.labelFits && stream.labelColor === stream.color),
      'Each phone label must match its trace and leave the plot clear');
    const phoneShell = await validation.locator('.device-shell').boundingBox();
    const avatarEdge = await validation.locator('#validation-avatar-frame rect').evaluate(rect => {
      const group = rect.ownerSVGElement.querySelector('.validation-avatar');
      return new DOMPoint(rect.width.baseVal.value, 0).matrixTransform(group.getScreenCTM()).x;
    });
    assert.ok(avatarEdge < phoneShell.x, 'The unified breathing model must appear to the left of the phone');
    if (mode !== 'no-js') {
      const stageText = milestones.locator('[data-measure]:visible');
      assert.equal(await stageText.locator('xpath=self::*[@data-measured-lines]').count(), await stageText.count());
    }
    await page.evaluate(() => {
      document.activeElement?.blur();
      window.scrollTo({ top: 0, behavior: 'instant' });
    });
    await page.screenshot({ path: `${prefix}.png`, fullPage: true });
    const language = navigation.getByRole('switch', { name: 'Website auf Englisch', checked: false });
    const theme = navigation.getByRole('switch', { name: 'Dunkelmodus', checked: mode === 'dark' });
    if (mode === 'no-js') {
      assert.equal(await page.getByRole('switch').count(), 0);
    } else {
      assert.equal(await language.count(), 1, 'The menu must expose a language switch with German selected');
      assert.equal(await theme.count(), 1, 'The theme switch must reflect the system theme');
      for (const control of [language, theme]) {
        const target = await control.boundingBox();
        assert.ok(target.width >= 44 && target.height >= 44, 'Each switch needs a full touch target');
      }
      const languageLabels = navigation.locator('.menu-switch-track [data-measure]');
      assert.deepEqual(await languageLabels.allTextContents(), ['DE', 'EN']);
      assert.deepEqual(await languageLabels.evaluateAll(labels => labels.map(label => label.dataset.measuredLines)), ['1', '1']);
      const [deLabel, enLabel] = await Promise.all((await languageLabels.all()).map(label => label.boundingBox()));
      assert.ok(deLabel.x + deLabel.width + 4 <= enLabel.x, 'DE and EN need clear space between their letters');
      if (phone) {
        await language.tap();
      } else {
        await navigation.getByRole('link', { name: 'Team' }).focus();
        await page.keyboard.press('Tab');
        assert.ok(await theme.evaluate(control => control.matches(':focus-visible')));
        await page.keyboard.press('Tab');
        assert.ok(await language.evaluate(control => control.matches(':focus-visible')));
        await page.keyboard.press('Space');
      }
      assert.equal(await page.locator('html').getAttribute('lang'), 'en');
      assert.equal(await pauseOptions.count(), 0, 'The English site must omit animation pause options');
      assert.match(await page.title(), /Open biosensing/i);
      assert.deepEqual(await sections.allTextContents(), ['Pulsraum', 'Project timeline', 'Team']);
      const englishMenu = page.getByRole('navigation', { name: 'Main navigation' });
      if (!phone) {
        const references = page.getByRole('region', { name: 'References', exact: true });
        assert.ok(await references.getByRole('link', { name: 'SleepAp study' }).isVisible());
        const affiliate = page.locator('.site-header').getByRole('link', { name: 'Max Planck Institute for Human Development' });
        assert.equal(await affiliate.getAttribute('href'), 'https://www.mpib-berlin.mpg.de/en');
        assert.equal(await affiliate.locator('img').getAttribute('src'), 'assets/team/mpib-en.svg');
      }
      assert.deepEqual(await englishMenu.getByRole('link').allTextContents(), ['Foundations', 'Project timeline', 'Team']);
      const german = englishMenu.getByRole('switch', { name: 'Website in English', checked: true });
      assert.ok(await german.isVisible(), 'The switch must show English as selected');
      assert.ok(await englishMenu.getByRole('switch', { name: 'Dark mode', checked: mode === 'dark' }).isVisible());
      if (!phone) assert.equal(await german.evaluate(control => control.matches(':focus-visible')), true);
      const timeline = englishMenu.getByRole('link', { name: 'Project timeline' });
      assert.equal(await timeline.getAttribute('href'), '#projektverlauf');
      const englishStages = page.getByRole('region', { name: 'Project timeline' }).getByRole('listitem');
      for (const [index, stage] of (await englishStages.all()).entries()) await checkPhaseFacts(stage, index, true);
      assert.equal(await englishStages.getByRole('checkbox', { name: 'Completed', checked: true }).count(), 2);
      assert.equal(await englishStages.getByRole('checkbox', { name: 'Planned', checked: false }).count(), 3);
      assert.equal(await englishStages.nth(2).getByRole('link', { name: 'Vernier Go Direct Spirometer' }).count(), 1);
      assert.match(await page.locator('#h10-figure').textContent(), /ECG/);
      assert.deepEqual(await signals.locator('h2').allTextContents(), ['Breathing signal', 'ECG']);
      assert.deepEqual(await signals.locator('.signal-rate').allTextContents(), ['Simulated · 15 breaths/min', 'Simulated · 72 beats/min']);
      assert.equal(await page.getByRole('link', { name: 'Research profile' }).count(), 1);
      assert.equal(await kastrinogiannis.locator('.person-role').textContent(), 'Psychophysiology and immersive research');
      const leipzigEnglish = kastrinogiannis.getByRole('link', { name: 'Max Planck Institute for Human Cognitive and Brain Sciences' });
      assert.equal(await leipzigEnglish.locator('img').getAttribute('src'), 'assets/team/mpi-cbs-en.svg');
      await leipzigEnglish.locator('img').evaluate(image => image.decode());
      assert.ok(await kastrinogiannis.getByRole('link', { name: 'Google Scholar search' }).isVisible());
      const profileDisclosure = kastrinogiannis.locator('summary');
      assert.equal(await profileDisclosure.getAttribute('aria-label'), 'Profile for Dr. Alexandros Kastrinogiannis');
      await profileDisclosure.press('Enter');
      assert.ok(await kastrinogiannis.getByText('Kastrinogiannis · Doctoral dissertation, University of Hamburg · 2025').isVisible());
      await kastrinogiannis.locator('.portrait').click();
      const institute = affiliations.getByRole('link', { name: 'Max Planck Institute for Human Development' });
      assert.equal(await institute.locator('img').getAttribute('src'), 'assets/team/mpib-en.svg');
      await institute.locator('img').evaluate(image => image.decode());
      assert.equal(await institute.getAttribute('href'), 'https://www.mpib-berlin.mpg.de/en');
      assert.equal(await institute.getAttribute('title'), 'Max Planck Institute for Human Development');
      assert.equal(await affiliations.getByRole('link', { name: 'University of Konstanz' })
        .getAttribute('href'), 'https://www.uni-konstanz.de/en/');
      await checkWheelLabels(map, { english: true });
      const source = map.getByRole('button', { name: 'Open-source data' });
      if (phone) await source.tap();
      else await source.press('Enter');
      assert.match(await details.locator('#anwendungen .topic-copy').innerText(),
        /developing.*open-source Pulsraum.*on your own devices.*without a cloud service.*when development is complete/s);
      await checkTopicFit(details);
      const benchmark = map.getByRole('button', { name: 'Breathing sensor benchmark' });
      if (phone) await benchmark.tap();
      else await benchmark.press('Enter');
      await checkBenchmarkTopic(details, true);
      const returnLink = page.locator('#phase-03 .model-link');
      if (phone) await returnLink.tap();
      else await returnLink.press('Enter');
      assert.ok(await details.locator('#sensorvergleich .validation-phone').isVisible());
      await checkTopicFit(details);
      await details.screenshot({ path: `${prefix}-sensorvergleich-en.png` });
      const creative = map.getByRole('button', { name: 'Creative biofeedback' });
      assert.equal(await creative.getAttribute('aria-controls'), 'kreatives-biofeedback');
      if (phone) await creative.tap();
      else await creative.press('Enter');
      assert.equal(await creative.getAttribute('aria-expanded'), 'true');
      assert.ok(await page.locator('#kreatives-biofeedback').isVisible());
      assert.equal(await page.locator('#kreatives-biofeedback h2').innerText(), 'Creative biofeedback');
      assert.ok(await details.getByText('Simulated flight', { exact: true }).isVisible());
      assert.ok(await details.getByText('Excitement', { exact: true }).isVisible());
      assert.equal(await details.getByRole('link', { name: 'Find Polar Plane on EC Games' }).getAttribute('href'),
        'https://ec-games.space/');
      assert.equal(await details.getByRole('link', { name: 'EC Gaming on GitHub' }).getAttribute('href'),
        'https://github.com/GeorgeFejer91/ECGaming');
      assert.equal(await stages.nth(0).getByRole('link', { name: 'Polar Stream on GitHub' }).getAttribute('href'),
        'https://github.com/GeorgeFejer91/Polar-Stream');
      if (mode === 'dark' && phone) await details.locator('.flight-preview').screenshot({ path: `${prefix}-flight.png` });
      await checkTopicTeam(details, 'kreatives-biofeedback', { english: true });
      await checkTopicFit(details);
      if (width === 1440 && mode === 'dark') {
        await page.locator('.hero').screenshot({ path: `${prefix}-overview-open.png` });
      }
      assert.deepEqual(await phaseLabels.allTextContents(), expectedPhases);
      await page.evaluate(() => window.scrollTo(0, 0));
      await checkLayout(page);
      await page.screenshot({ path: `${prefix}-en.png`, fullPage: true });
      await page.reload({ waitUntil: 'networkidle' });
      assert.ok(await german.isVisible(), 'The language choice must survive a reload');
      if (phone) await german.tap();
      else await german.press('Space');
      assert.equal(await page.locator('html').getAttribute('lang'), 'de');
      assert.ok(await language.isVisible());
      assert.equal(await stages.nth(2).getByRole('link', { name: 'Go Direct Spirometer von Vernier' }).count(), 1);
    }
    if (mode === 'dark') {
      if (phone) await theme.tap();
      else await theme.press('Space');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'light');
      await page.reload({ waitUntil: 'networkidle' });
      const light = navigation.getByRole('switch', { name: 'Dunkelmodus', checked: false });
      assert.ok(await light.isVisible(), 'The theme choice must survive a reload');
      if (phone) await light.tap();
      else await light.press('Space');
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    }
    if (width === 1440) {
      const link = kastrinogiannis.getByRole('link', { name: 'Google Scholar-Suche' });
      const icon = link.locator('svg');
      const rest = await icon.evaluate(svg => getComputedStyle(svg).color);
      await link.hover();
      assert.notEqual(await icon.evaluate(svg => getComputedStyle(svg).color), rest, 'Profile icons must respond to hover');
      await kastrinogiannis.locator('.portrait').click();
      const paper = kastrinogiannis.locator('a[href="https://doi.org/10.1111/psyp.70278"]');
      const card = paper.locator('..');
      const background = await card.evaluate(box => getComputedStyle(box).backgroundColor);
      await paper.hover();
      assert.notEqual(await card.evaluate(box => getComputedStyle(box).backgroundColor), background,
        'Publication cards must respond to link hover');
      await link.focus();
      await page.keyboard.press('Tab');
      assert.equal(await kastrinogiannis.getByRole('link', { name: 'GitHub', exact: true })
        .evaluate(anchor => anchor === document.activeElement && anchor.matches(':focus-visible')), true,
      'The GitHub link needs a visible keyboard focus state');
      await page.keyboard.press('Tab');
      assert.equal(await kastrinogiannis.getByRole('link', { name: 'LinkedIn' })
        .evaluate(anchor => anchor.matches(':focus-visible')), true, 'Profile links need a visible keyboard focus state');
    }
    assert.deepEqual(failed, [], 'Website resources and scripts must load locally without errors');
    console.log(`${name} ${width}×${height} ${mode}: passed`);
  } finally {
    await page.close();
  }
}

async function checkExternalLinks(browser, name) {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  try {
    await page.goto(url);
    await checkSharedTopics(page);
    const unboxed = await page.locator('a[href]').evaluateAll(links => links.filter(link => {
      if (link.origin === location.origin) return false;
      const style = getComputedStyle(link);
      return link.closest('p') || ['Top', 'Right', 'Bottom', 'Left'].some(side =>
        parseFloat(style[`border${side}Width`]) < 1 || style[`border${side}Style`] === 'none');
    }).map(link => link.href));
    assert.deepEqual(unboxed, [], 'Every external destination needs a separate, fully bordered anchor');
    for (const [href, logo] of [
      ['https://ec-games.space/', 'polar-plane-logo.svg'],
      ['https://github.com/GeorgeFejer91/ECGaming', 'ec-gaming-logo.svg'],
    ]) {
      const links = await page.locator(`a[href="${href}"]`).all();
      assert.ok(links.length, `Missing link to ${href}`);
      for (const anchor of links) {
        const mark = anchor.locator('img.link-mark:first-child');
        assert.equal(await mark.getAttribute('src'), `assets/illustrations/${logo}`);
        await mark.evaluate(image => image.decode());
      }
    }
    const polar = page.locator('#projektverlauf').getByRole('link', { name: 'Polar Stream auf GitHub' });
    const link = await polar.boundingBox();
    const left = await polar.locator('img').boundingBox();
    const right = await polar.locator('svg').last().boundingBox();
    const label = await polar.locator('[data-measure]').boundingBox();
    assert.ok(Math.abs(left.height - right.height) < 1, 'Polar Stream and GitHub must have equal-size marks');
    assert.ok(Math.abs(link.x + link.width / 2 - label.x - label.width / 2) < 1,
      'The two marks must balance the centered label');

    await page.setViewportSize({ width: 960, height: 500 });
    const references = page.locator('.sidebar-references');
    const lastReference = references.getByRole('link').last();
    await lastReference.focus();
    await page.waitForFunction(link => {
      const list = link.closest('.sidebar-references');
      const bounds = list.getBoundingClientRect();
      const item = link.getBoundingClientRect();
      return document.activeElement === link && list.scrollTop > 0 &&
        item.top >= bounds.top - 1 && item.bottom <= bounds.bottom + 1;
    }, await lastReference.elementHandle(), { timeout: 3000 });
    const wordmark = await page.locator('.sidebar-affiliation').boundingBox();
    assert.ok(wordmark && wordmark.y >= 0 && wordmark.y + wordmark.height <= 500,
      'Scrolling to the last reference must keep the MPI wordmark in view');

    await page.setViewportSize({ width: 320, height: 844 });
    await page.addStyleTag({ content: `
      html { font-size: 200% !important; }
      * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; }
      p { margin-block-end: 2em !important; }
    ` });
    await page.locator('.person').filter({ hasText: 'Alexandros Kastrinogiannis' }).locator('summary').press('Enter');
    const dissertation = page.locator('.publication-card').filter({ has: page.locator('a[href^="https://nbn-resolving.org/"]') });
    for (const target of [...await page.locator('.milestone-facts a').all(), dissertation]) {
      const box = await target.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 320,
        'External links must fit at 320 CSS px with enlarged and spaced text');
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 321),
      'Enlarged and spaced text must fit without horizontal page scrolling');
    assert.ok(await page.locator('.skip-link').evaluate(link => link.getBoundingClientRect().bottom <= 0),
      'The unfocused skip link must stay above the viewport as text grows');
    await dissertation.screenshot({ path: join(screenshots, `${name}-external-links-large.png`) });
    console.log(`${name} external link balance and reflow: passed`);
  } finally {
    await page.close();
  }
}

await mkdir(screenshots, { recursive: true });
try {
  const browser = await chromium.launch();
  try {
    await checkExternalLinks(browser, 'chromium');
    await checkZoomedMapSignals(browser);
    await checkTeamHover(browser);
    await checkOverviewAutoplay(browser);
    await checkTeamMorph(browser, 'chromium', { width: 1440, height: 900 });
    await checkPage(browser, 'chromium', 320, 568);
    await checkPage(browser, 'chromium', 390, 640);
    await checkPage(browser, 'chromium', 390, 932);
    await checkPage(browser, 'chromium', 480, 800);
    await checkPage(browser, 'chromium', 844, 390);
    await checkPage(browser, 'chromium', 900, 900);
    await checkPage(browser, 'chromium', 1440, 900);
    await checkPage(browser, 'chromium', 390, 844, 'spacing');
    await checkPage(browser, 'chromium', 390, 844, 'large-text');
    await checkPage(browser, 'chromium', 390, 844, 'no-js');
    await checkPage(browser, 'chromium', 390, 844, 'dark');
    await checkPage(browser, 'chromium', 1440, 900, 'dark');
  } finally {
    await browser.close();
  }
  const safari = await webkit.launch();
  try {
    await checkExternalLinks(safari, 'webkit');
    await checkTeamHover(safari);
    await checkTeamMorph(safari, 'webkit', { width: 390, height: 844 }, true);
    await checkPage(safari, 'webkit', 390, 844);
    await checkPage(safari, 'webkit', 844, 390);
    await checkPage(safari, 'webkit', 390, 844, 'dark');
  } finally {
    await safari.close();
  }
} finally {
  server.close();
}
