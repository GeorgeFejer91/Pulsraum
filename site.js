import { prepare, measureLineStats, measureNaturalWidth, setLocale } from './assets/pretext/layout.js';

// The document remains readable without JS. Measurements only let text regions grow.
const root = document.documentElement;
const navigation = document.querySelector('.site-header nav');
const languageToggle = navigation.querySelector('#language-toggle');
const languageKey = 'pulsraum.language';
const hero = document.querySelector('.hero');
const map = hero.querySelector('.idea-map');
const details = hero.querySelector('.overview-details');
const title = hero.querySelector('h1');
const topicHint = hero.querySelector('.topic-hint');
const closeTopic = details.querySelector('button.close-topic');
// Without enhancement these same nodes are ordinary links to the complete text.
const cloudNodes = [...map.querySelectorAll('a')].map(link => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = link.className;
  button.setAttribute('aria-label', link.getAttribute('aria-label'));
  if (link.dataset.enAriaLabel) button.dataset.enAriaLabel = link.dataset.enAriaLabel;
  button.setAttribute('aria-controls', link.hash.slice(1));
  button.setAttribute('aria-expanded', 'false');
  button.append(...link.childNodes);
  link.replaceWith(button);
  return button;
});
const picker = hero.querySelector('.topic-picker');
const select = picker.querySelector('select');
const overviewOption = new Option('Übersicht', '');
overviewOption.dataset.en = 'Overview';
select.add(overviewOption);
for (const node of cloudNodes) {
  const option = new Option(node.getAttribute('aria-label'), node.getAttribute('aria-controls'));
  if (node.dataset.enAriaLabel) option.dataset.en = node.dataset.enAriaLabel;
  select.add(option);
}
const translations = [];
// The German text is the source for the static page and for switching back.
for (const attribute of [null, 'aria-label', 'title', 'content', 'lang', 'alt', 'href', 'src']) {
  const source = attribute ? `data-en-${attribute}` : 'data-en';
  for (const element of document.querySelectorAll(`[${source}]`)) {
    const de = attribute ? element.getAttribute(attribute) : element.textContent;
    translations.push({ element, attribute, de, en: element.getAttribute(source) });
  }
}

function applyLanguage(language) {
  root.lang = language;
  languageToggle.checked = language === 'en';
  setLocale(language);
  for (const translation of translations) {
    const { element, attribute } = translation;
    if (attribute) element.setAttribute(attribute, translation[language]);
    else element.textContent = translation[language];
  }
}

let initialLanguage = 'de';
try {
  if (localStorage.getItem(languageKey) === 'en') initialLanguage = 'en';
} catch {
  // Use German when storage is unavailable.
}
applyLanguage(initialLanguage);

await document.fonts.ready;
const cache = new WeakMap();
const spokeAngles = { anwendungen: 0, sensorvergleich: 72, 'kreatives-biofeedback': 144, herzsignal: -144, atemsignal: -72 };
let selected;
let turn = 0;
const elements = [...document.querySelectorAll('[data-measure]')];
function measureText(regions) {
  const measurements = new Map();
  for (const element of regions) {
    const css = getComputedStyle(element);
    const padding = parseFloat(css.paddingLeft) + parseFloat(css.paddingRight);
    const width = (parseFloat(css.width) || element.offsetWidth) - padding;
    if (width <= 0 || !element.getClientRects().length) continue;
    const font = `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const text = element.innerText;
    const spacing = Number.parseFloat(css.letterSpacing) || 0;
    const whiteSpace = element.querySelector('br') ? 'pre-wrap' : 'normal';
    const key = `${root.lang}|${font}|${spacing}|${whiteSpace}|${text}`;
    let entry = cache.get(element);
    if (entry?.key !== key) {
      const prepared = prepare(text, font, { letterSpacing: spacing, whiteSpace });
      entry = { key, prepared, natural: Math.round(measureNaturalWidth(prepared)) };
      cache.set(element, entry);
    }
    const stats = measureLineStats(entry.prepared, width);
    const lineHeight = Number.parseFloat(css.lineHeight);
    measurements.set(element, {
      height: stats.lineCount * lineHeight,
      lines: stats.lineCount, natural: entry.natural,
    });
  }
  for (const [element, size] of measurements) {
    element.style.minHeight = `${size.height}px`;
    if (element.dataset.measuredLines !== String(size.lines)) element.dataset.measuredLines = size.lines;
    if (element.dataset.measuredWidth !== String(size.natural)) element.dataset.measuredWidth = size.natural;
  }
}
function measure() {
  const navHeight = navigation.offsetHeight;
  const showPicker = parseFloat(getComputedStyle(topicHint).fontSize) * 18 > map.clientWidth;
  // The CSS layout decides where the selected spoke faces, including after reflow.
  const id = selected?.getAttribute('aria-controls');
  const facing = Number(getComputedStyle(hero).getPropertyValue('--topic-facing'));
  const destination = id in spokeAngles ? facing - spokeAngles[id] : 0;
  const nextTurn = destination + 360 * Math.round((turn - destination) / 360);

  if (turn !== nextTurn) {
    turn = nextTurn;
    map.style.setProperty('--turn', turn + 'deg');
  }
  picker.hidden = !showPicker;
  root.style.setProperty('--navigation-block-size', `${navHeight}px`);
  measureText(elements);
  root.dataset.textMeasurement = 'ready';
}
let frame;
const observer = new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(measureLayout);
});
elements.forEach(element => observer.observe(element));
observer.observe(map);
observer.observe(hero);
observer.observe(navigation);
languageToggle.addEventListener('change', () => {
  const language = languageToggle.checked ? 'en' : 'de';
  applyLanguage(language);
  measureLayout();
  try {
    localStorage.setItem(languageKey, language);
  } catch {
    // The selected language still applies to the current page.
  }
});
languageToggle.closest('label').hidden = false;
measure();

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const motionStyle = getComputedStyle(root);
const morphTiming = {
  duration: Number(motionStyle.getPropertyValue('--morph-ms')),
  easing: motionStyle.getPropertyValue('--morph-easing').trim(),
};
const team = document.querySelector('#team');
let profileHoverTimer;

function changeProfile(disclosure, close = false) {
  clearTimeout(profileHoverTimer);
  const previous = team.querySelector('.person-details[open]');
  disclosure.open = !close && !disclosure.open;
  if (previous && !previous.open) previous.querySelector('.person-extra').inert = true;
  if (disclosure.open) disclosure.querySelector('.person-extra').inert = false;
  if (close) disclosure.querySelector('summary').focus({ preventScroll: true });
  measure();
}

for (const profile of team.querySelectorAll('.person')) {
  const disclosure = profile.querySelector('.person-details');
  disclosure.querySelector('.person-extra').inert = !disclosure.open;
  profile.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse' || disclosure.open) return;
    profileHoverTimer = setTimeout(() => {
      // A peer opening would hide any focused link inside the expanded profile.
      if (!disclosure.open && !document.hidden && !document.activeElement.closest('.person-extra')) {
        changeProfile(disclosure);
      }
    }, 5000);
  });
  profile.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse') clearTimeout(profileHoverTimer);
  });
}
team.addEventListener('pointerdown', () => clearTimeout(profileHoverTimer));
team.addEventListener('click', event => {
  const profile = event.target.closest('.person');
  const summary = event.target.closest('summary');
  if (!profile || event.target.closest('a, .person-extra') || (!summary && !getSelection().isCollapsed)) return;
  event.preventDefault();
  changeProfile(profile.querySelector('.person-details'));
});
team.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const disclosure = event.target.closest('.person')?.querySelector('.person-details[open]');
  if (disclosure) changeProfile(disclosure, true);
});
team.dataset.profileCards = '';

const signalPanel = details.querySelector('.signal-panel');
const signalRows = [...signalPanel.querySelectorAll('.signal-figure')];
const articles = [...details.querySelectorAll(':scope > article')];
function measureLayout() {
  measure();
  // Measure each topic at its rendered column widths without disturbing focus or playback.
  const sample = details.cloneNode(true);
  sample.classList.add('topic-sizing');
  sample.hidden = false;
  sample.inert = true;
  for (const element of sample.querySelectorAll('[id]')) element.removeAttribute('id');
  const panels = [...sample.querySelectorAll(':scope > article')];
  const rows = [...sample.querySelectorAll('.signal-figure')];
  const text = [...sample.querySelectorAll('[data-measure]')];
  const signalText = text.filter(element => element.closest('.signal-panel'));
  for (const panel of panels) panel.hidden = false;
  details.after(sample);

  const regions = [
    ['--topic-height', panels],
    ['--topic-copy-height', [...sample.querySelectorAll('.topic-copy')]],
    ['--topic-team-height', [...sample.querySelectorAll('.topic-team')]],
  ];
  const heights = regions.map(() => 0);
  for (const activeRow of [null, ...rows]) {
    for (const row of rows) row.hidden = !!activeRow && row !== activeRow;
    measureText(activeRow ? signalText : text);
    regions.forEach(([, elements], index) => {
      heights[index] = Math.max(heights[index], ...elements.map(element => element.getBoundingClientRect().height));
    });
  }
  sample.remove();
  regions.forEach(([property], index) => {
    details.style.setProperty(property, `${Math.ceil(heights[index])}px`);
  });
}

for (const article of articles) article.tabIndex = 0;
const mapSignals = signalRows.map(row => {
  const channel = row.matches('.signal-resp') ? '.signal-resp' : '.signal-ecg';
  return {
    trace: row.querySelector('.signal-trace'),
    belt: row.querySelector('.h10-respiration'),
    organ: map.querySelector(`${channel} .organ-motion`),
    curve: map.querySelector(`.map-spoke${channel}`),
    wave: map.querySelector(`.map-wave${channel}`),
  };
});
const spokes = Object.keys(spokeAngles).map(id => cloudNodes.find(node => node.getAttribute('aria-controls') === id));
let titleMorph;
let detailReveal;
let topicTimer;

function scheduleNextTopic() {
  clearTimeout(topicTimer);
  if (reducedMotion.matches || document.hidden || !hero.classList.contains('in-view')) return;
  topicTimer = setTimeout(() => {
    const focus = document.activeElement;
    // Keep the current topic while someone is using its links or keyboard controls.
    if (details.contains(focus) || picker.contains(focus) || (map.contains(focus) && focus.matches(':focus-visible'))) {
      scheduleNextTopic();
      return;
    }
    showTopic(spokes[(spokes.indexOf(selected) + 1) % spokes.length]);
  }, 15000);
}

function alignSignalClocks() {
  for (const { organ, trace, belt } of mapSignals) {
    const source = organ.getAnimations()[0];
    if (!source) continue;
    for (const follower of [...trace.getAnimations(), ...(belt?.getAnimations() ?? [])]) {
      if (source.startTime != null && source.playState === 'running') follower.startTime = source.startTime;
      else if (source.currentTime != null) follower.currentTime = source.currentTime;
    }
  }
}

function showTopic(button, { focus = false, scroll = focus } = {}) {
  const previous = selected;
  const start = previous !== button && !reducedMotion.matches &&
    title.getBoundingClientRect();
  if (start) {
    titleMorph?.cancel();
    detailReveal?.cancel();
  }
  selected = button;
  const id = button?.getAttribute('aria-controls');
  select.value = id ?? '';
  const target = id && document.getElementById(id);
  const row = target?.closest('.signal-figure');
  const activeArticle = row ? signalPanel : target;
  const incoming = activeArticle === signalPanel && !details.hidden && !signalPanel.hidden
    ? signalRows.find(signal => signal.hidden && (!row || signal === row))
    : activeArticle;
  hero.classList.toggle('is-reading', !!button);
  details.hidden = !button;
  closeTopic.hidden = !button;
  for (const node of cloudNodes) node.setAttribute('aria-expanded', String(node === button));
  for (const article of articles) article.hidden = article !== activeArticle;
  for (const signal of signalRows) signal.hidden = !!row && signal !== row;

  measure();
  if (start) {
    const end = title.getBoundingClientRect();
    // Interpolate the painted title between its old and new layout positions.
    const x = start.x + start.width / 2 - (end.x + end.width / 2);
    const y = start.y - end.y;
    const scale = start.width / end.width;
    if (Math.abs(x) > .5 || Math.abs(y) > .5 || Math.abs(scale - 1) > .005) {
      titleMorph = title.animate([
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, transformOrigin: 'center top' },
        { transform: 'none', transformOrigin: 'center top' },
      ], morphTiming);
    }
    if (incoming) {
      // Give the moving title room to clear the topic before the fade begins.
      const overlap = start.bottom - incoming.getBoundingClientRect().top;
      const travel = Math.max(1, start.bottom - end.bottom);
      const clearAt = Math.max(0, Math.min(.9, overlap / travel));
      detailReveal = incoming.animate([
        { opacity: 0 }, { opacity: 0, offset: clearAt }, { opacity: 1 },
      ], morphTiming);
    }
  }
  if (button) {
    alignSignalClocks();
    const heading = target.querySelector('h2');
    if (focus) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
    if (scroll) heading.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  } else if (previous && focus) previous.focus();
  scheduleNextTopic();
}
for (const node of cloudNodes) {
  node.addEventListener('click', event => {
    const button = selected === node ? null : node;
    showTopic(button, { focus: !button || event.detail === 0, scroll: true });
  });
}
select.addEventListener('change', () => showTopic(cloudNodes.find(node => node.getAttribute('aria-controls') === select.value), { focus: true }));
closeTopic.addEventListener('click', () => showTopic(null, { focus: true }));
hero.addEventListener('keydown', event => {
  if (event.key === 'Escape' && selected) { event.preventDefault(); showTopic(null, { focus: true }); }
});
function openLinkedTopic() {
  const target = document.getElementById(location.hash.slice(1));
  const topic = target?.closest('.signal-figure, .overview-details > article');
  showTopic(cloudNodes.find(node => node.getAttribute('aria-controls') === topic?.id));
}
// Reveal a linked topic before moving focus, even when its hash is already current.
document.addEventListener('click', event => {
  const link = event.target.closest('a.model-link');
  if (!link || event.defaultPrevented || event.button !== 0 ||
      event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (link.hash !== location.hash) history.pushState(null, '', link.hash);
  const node = cloudNodes.find(button => button.getAttribute('aria-controls') === link.hash.slice(1));
  if (node) showTopic(node, { focus: true });
  else {
    showTopic(null);
    const phase = document.getElementById(link.hash.slice(1));
    phase.focus({ preventScroll: true });
    phase.scrollIntoView({ block: 'start' });
  }
});
hero.classList.add('interactive-map');
measureLayout();
openLinkedTopic();
window.addEventListener('hashchange', openLinkedTopic);
navigation.querySelector('[href="#projekt"]').addEventListener('click', () => {
  if (location.hash === '#projekt' && selected) showTopic(null);
});
document.addEventListener('visibilitychange', scheduleNextTopic);
reducedMotion.addEventListener('change', () => {
  if (reducedMotion.matches) {
    titleMorph?.cancel();
    detailReveal?.cancel();
  }
  scheduleNextTopic();
});

function createBreathAnimation(rig) {
  const plot = rig.querySelector('.breath-plot');
  const segments = [...plot.querySelectorAll('polyline')];
  // The shared peak has two colors at the same instant and one displacement.
  const intervals = segments.reduce((n, segment) => n + segment.points.length - 1, 0);
  const frames = [];
  let firstSample = 0;
  for (const segment of segments) {
    for (const [i, { x, y }] of Array.from(segment.points).entries()) {
      frames.push({
        offset: (firstSample + i) / intervals, '--breath-x': x, '--breath-y': y,
        color: `var(--${segment.dataset.phase})`,
      });
    }
    firstSample += segment.points.length - 1;
  }
  const effect = new KeyframeEffect(rig, frames, {
    duration: intervals * Number(plot.dataset.sampleMs), iterations: Infinity,
  });
  return new Animation(effect, document.timeline);
}

function trackMapSpokes() {
  const links = map.querySelector('.map-links');
  const [hub, ...icons] = cloudNodes.map(node => node.querySelector('.map-icon'));
  const branches = [...links.querySelectorAll('.map-spoke')].map((path, i) => {
    const start = path.getPointAtLength(0);
    const end = path.getPointAtLength(path.getTotalLength());
    const wave = mapSignals.find(signal => signal.curve === path)?.wave;
    return { path, wave, icon: icons[i], start, dx: end.x - start.x, dy: end.y - start.y };
  });
  let frame;

  function align() {
    // Read the painted circles in the wheel's SVG coordinates before moving any spokes.
    const toWheel = links.getScreenCTM().inverse();
    const center = icon => {
      const { left, top, width, height } = icon.getBoundingClientRect();
      return new DOMPoint(left + width / 2, top + height / 2).matrixTransform(toWheel);
    };
    const end = center(hub);
    const starts = branches.map(({ icon }) => center(icon));
    const sx = links.clientWidth / links.viewBox.baseVal.width;
    const sy = links.clientHeight / links.viewBox.baseVal.height;
    branches.forEach(({ path, wave, start, dx, dy }, i) => {
      const target = starts[i];
      const x = end.x - target.x, y = end.y - target.y;
      const spanSquared = dx * dx + dy * dy;
      // Rotate and scale the original curve to span the two moving centers.
      const a = (dx * x + dy * y) / spanSquared;
      const b = (dx * y - dy * x) / spanSquared;
      const e = target.x - a * start.x + b * start.y;
      const f = target.y - b * start.x - a * start.y;
      path.setAttribute('transform', `matrix(${a} ${b} ${-b} ${a} ${e} ${f})`);
      if (wave) {
        wave.style.transform = `matrix(${a}, ${b * sy / sx}, ${-b * sx / sy}, ${a}, ${e * sx}, ${f * sy})`;
      }
    });
    frame = requestAnimationFrame(align);
  }

  function sync() {
    cancelAnimationFrame(frame);
    if (hero.classList.contains('in-view') && !reducedMotion.matches && !document.hidden) {
      frame = requestAnimationFrame(align);
    } else {
      for (const { path, wave } of branches) {
        path.removeAttribute('transform');
        if (wave) wave.style.transform = '';
      }
    }
  }
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
  return sync;
}

// Sample the connector once per layout. Its normals are in screen pixels so a
// waveform stays legible when the SVG viewBox stretches on a narrow phone.
function mapSignalStations(curve, sx, sy, left, top) {
  const length = curve.getTotalLength();
  const positions = Array.from({ length: 241 }, (_, i) => curve.getPointAtLength(length * i / 240));
  return positions.map(({ x, y }, i) => {
    const before = positions[Math.max(0, i - 1)];
    const after = positions[Math.min(240, i + 1)];
    const dx = (after.x - before.x) * sx;
    const dy = (after.y - before.y) * sy;
    const tangent = Math.hypot(dx, dy);
    return { x: x * sx - left, y: y * sy - top, fraction: i / 240, nx: dy / tangent, ny: -dx / tangent };
  });
}

async function animateMapSignals() {
  const source = mapSignals[0].trace.querySelector('use').getAttribute('href');
  const response = await fetch(source);
  if (!response.ok) throw Error('Could not load the signal samples');
  const svg = new DOMParser().parseFromString(await response.text(), 'image/svg+xml');
  for (const signal of mapSignals) {
    const id = signal.trace.querySelector('use').getAttribute('href').split('#')[1];
    const points = svg.getElementById(id).points;
    animateMapSignal(signal, points);
    if (id === 'ecg') animateFlightPreview(points);
  }
}

function animateFlightPreview(points) {
  const preview = details.querySelector('.flight-preview');
  const aircraft = preview.querySelector('.flight-plane');
  const rings = [...preview.querySelectorAll('.flight-rings circle')];
  const strip = preview.querySelector('.flight-ecg g');
  const gauge = preview.querySelector('.flight-gauge i');
  const samples = Array.from(points);
  // The R peaks in the site's simulated ECG are local screen-space minima above the other waves.
  const peaks = samples.filter(({ y }, i) => y < 38 && y < samples[i - 1]?.y && y <= samples[i + 1]?.y).map(p => p.x);
  if (peaks.length < 2) return;
  const period = samples.at(-1).x;
  const unitsPerSecond = period / (peaks.length * 60 / 72);
  const gaps = peaks.map((x, i) => (x - peaks.at(i - 1) + period) % period);
  const shortest = Math.min(...gaps), longest = Math.max(...gaps);
  // A simplified game control: shorter completed RR intervals produce more lift.
  const levels = gaps.map(gap => (longest - gap) / (longest - shortest || 1));
  function pose(time) {
    const newest = (period / 2 + time * unitsPerSecond) % period;
    const next = peaks.findIndex(x => x > newest);
    const i = ((next < 0 ? peaks.length : next) + peaks.length - 1) % peaks.length;
    const blend = Math.min(1, ((newest - peaks[i] + period) % period) / (unitsPerSecond * .55));
    const level = levels.at(i - 1) + (levels[i] - levels.at(i - 1)) * blend;
    return { level, x: 240 + 32 * Math.sin(time * .75), y: 144 - 68 * level };
  }

  function draw(time) {
    const { level, x, y } = pose(time);
    strip.setAttribute('transform', `translate(${-(time * unitsPerSecond % period)} 0)`);
    gauge.style.transform = `scaleX(${.08 + .92 * level})`;
    aircraft.setAttribute('transform', `translate(${x} ${y}) rotate(${8 * Math.cos(time * .75)})`);
    // Project upcoming gates toward the point the aircraft reaches at each pass.
    const firstPass = Math.ceil((time - .8) / 3) * 3;
    rings.forEach((ring, i) => {
      const pass = firstPass + (rings.length - 1 - i) * 3;
      const ahead = pass - time;
      const scale = 1 / (1 + ahead);
      const gate = pose(pass);
      ring.setAttribute('transform', `translate(${240 + (gate.x - 240) * scale} ${90 + (gate.y - 90) * scale}) scale(${scale})`);
      ring.style.opacity = Math.min(1, (ahead + .8) * 3, (8.2 - ahead));
    });
  }

  let visible = false, frame, start;
  function tick(now) {
    start ??= now;
    draw(1 + (now - start) / 1000);
    frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    start = undefined;
    if (visible && !document.hidden && !reducedMotion.matches) frame = requestAnimationFrame(tick);
    else draw(1);
  }
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(preview);
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
}

function animateMapSignal({ wave, curve, trace, organ }, points) {
  const ctx = wave.getContext('2d');
  if (!ctx) return;
  const samples = Array.from(points, ({ x, y }) => ({ x, y }));
  const period = samples.at(-1).x;
  const rightEdge = period / 2;
  const baseline = trace.querySelector('.signal-baseline').getPointAtLength(0).y;
  const gain = .32;
  const gutter = 2 + Math.ceil(gain * Math.max(...samples.map(p => Math.abs(baseline - p.y))));
  let width, height;
  let stations = [];
  let visible = false;
  let frame;
  let clock;
  let cycleMs;

  function draw() {
    if (!clock) {
      clock = organ.getAnimations()[0];
      cycleMs = clock?.effect.getTiming().duration;
    }
    const time = clock?.currentTime;
    if (time != null && stations.length) {
      // The newest sample enters at the signal node. At the hub the stream is
      // half a plot-window older. Traverse backwards in space, forwards in time.
      const newest = rightEdge + ((time % cycleMs) / cycleMs) * period;
      let index = 0;
      // The drawing transform expects CSS pixels even when zoom makes the bitmap smaller.
      ctx.clearRect(0, 0, width, height);
      ctx.beginPath();
      for (let i = stations.length - 1; i >= 0; i--) {
        const station = stations[i];
        const t = (newest - station.fraction * rightEdge / 2) % period;
        if (samples[index].x > t) index = 0;
        while (samples[index + 1].x < t) index++;
        const a = samples[index], b = samples[index + 1];
        const y = a.y + (b.y - a.y) * (t - a.x) / (b.x - a.x);
        const envelope = Math.min(1, station.fraction * 20, (1 - station.fraction) * 20);
        const amplitude = (baseline - y) * gain * envelope;
        ctx.lineTo(station.x + station.nx * amplitude, station.y + station.ny * amplitude);
      }
      ctx.stroke();
      if (wave.hidden) wave.hidden = false;
    }
    frame = requestAnimationFrame(draw);
  }
  function sync() {
    cancelAnimationFrame(frame);
    clock = undefined;
    if (reducedMotion.matches) wave.hidden = true;
    else if (visible && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function setInk() {
    ctx.strokeStyle = getComputedStyle(wave).color;
    sync();
  }
  const links = curve.ownerSVGElement;
  function resize() {
    const sx = links.clientWidth / links.viewBox.baseVal.width;
    const sy = links.clientHeight / links.viewBox.baseVal.height;
    if (!sx || !sy) return;
    const bounds = curve.getBBox();
    const left = Math.floor(bounds.x * sx) - gutter, top = Math.floor(bounds.y * sy) - gutter;
    width = Math.ceil((bounds.x + bounds.width) * sx) + gutter - left;
    height = Math.ceil((bounds.y + bounds.height) * sy) + gutter - top;
    stations = mapSignalStations(curve, sx, sy, left, top);
    Object.assign(wave.style, {
      left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
      transformOrigin: `${-left}px ${-top}px`,
    });
    const ratio = Math.min(window.devicePixelRatio, 2);
    wave.width = Math.round(width * ratio);
    wave.height = Math.round(height * ratio);
    ctx.setTransform(wave.width / width, 0, 0, wave.height / height, 0, 0);
    ctx.lineWidth = 2;
    ctx.lineCap = ctx.lineJoin = 'round';
    setInk();
  }
  new ResizeObserver(resize).observe(links);
  new MutationObserver(setInk).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    sync();
  }).observe(links);
  reducedMotion.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);
}

// Run the demonstrations while any part of the drawing is visible.
if ('IntersectionObserver' in window) {
  const breathClocks = new Map([...document.querySelectorAll('.breathing-rig')].map(rig =>
    [rig.ownerSVGElement, createBreathAnimation(rig)]));
  const syncSpokes = trackMapSpokes();
  animateMapSignals().catch(() => {
    // The original curved connection remains visible if the sample asset is unavailable.
  });
  function syncBreathPlayback(figure, clock) {
    const recording = figure.classList.contains('in-view') && !reducedMotion.matches;
    clock.effect.target.classList.toggle('is-recording', recording);
    if (recording) clock.play();
    else clock.cancel();
  }
  reducedMotion.addEventListener('change', () => {
    for (const [figure, clock] of breathClocks) syncBreathPlayback(figure, clock);
  });
  const drawings = new IntersectionObserver(entries => {
    for (const entry of entries) {
      entry.target.classList.toggle('in-view', entry.isIntersecting);
      if (entry.target === hero) {
        syncSpokes();
        scheduleNextTopic();
      }
      const clock = breathClocks.get(entry.target);
      if (clock) syncBreathPlayback(entry.target, clock);
    }
  });
  document.querySelectorAll('.hero, .milestone-figure').forEach(element => drawings.observe(element));
}
