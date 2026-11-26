import {CandleChart} from '../src/candle-chart.mjs';
import {readRecording, visibleEventCount} from '../src/recording.mjs';
import {exampleRecording, analysisRecording} from './fixture.mjs';
import {chartWidgets} from './widgets.mjs';
import {simulatedFeed} from './feed.mjs';

const element = id => document.getElementById(id);
const controls = Object.fromEntries(['chart', 'source', 'instrument', 'recording', 'error', 'navigation',
  'latest', 'transport', 'play', 'previous', 'next', 'cursor', 'position', 'progress', 'timing',
  'selected-time', 'ohlc', 'event-count', 'events', 'jump-event'].map(id => [id, element(id)]));
const buttons = [...document.querySelectorAll('[data-mode]')];
const date = new Intl.DateTimeFormat('es-CO', {dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC', hourCycle: 'h23'});
const integer = new Intl.NumberFormat('es-CO');
const milliseconds = new Intl.NumberFormat('es-CO', {maximumFractionDigits: 2});
const state = {mode: 'replay', timer: null};
const paintTimes = [];

const chart = new CandleChart(controls.chart, {
  onSelect(index, point) {
    selectBar(index);
    addDrawingPoint(index, point.value);
  },
  onHover: inspectBar,
  onPaint(elapsed) {
    paintTimes.push(elapsed);
    if (paintTimes.length > 120) paintTimes.shift();
    const sorted = [...paintTimes].sort((a, b) => a - b);
    const p95 = sorted[Math.ceil(sorted.length * .95) - 1];
    controls.timing.textContent = `Dibujo p95 · ${milliseconds.format(p95)} ms · ${sorted.length} muestras`;
  }
});

function put(id, value) { controls[id].textContent = value; }

function setDrawing(active, message = '') {
  state.drawing = active ? [] : null;
  element('draw-zone').setAttribute('aria-pressed', String(active));
  element('drawing-status').textContent = message;
  element('drawing-status').hidden = !message;
}

function showDrawings() {
  const {base, cursor, zones} = state;
  const layers = base.layers.map(layer => ({...layer}));
  if (zones.length) layers.push({id: state.drawingId, name: 'Zonas del banco', kind: 'rect',
    color: '#5087bb', opacity: .22, items: zones});
  const input = {...base, version: 2, timeline: base.candles.length ? undefined : base.times,
    panels: base.panels.slice(1), layers};
  state.recording = readRecording(input);
  chart.setRecording(state.recording, cursor + 1, {preserveView: true});
  element('undo-zone').hidden = !zones.length;
}

function addDrawingPoint(index, value) {
  if (!state.drawing || value == null) return;
  state.drawing.push({time: state.recording.times[index], value});
  if (state.drawing.length === 1) {
    element('drawing-status').textContent = 'Marca la esquina opuesta.';
    return;
  }
  const [first, last] = state.drawing.sort((a, b) => a.time - b.time);
  state.zones.push({...first, to: last.time, toValue: last.value, availableAt: state.recording.times[state.cursor]});
  setDrawing(false);
  showDrawings();
}

function compactPrices({open, high, low, close}) {
  const {price} = state;
  return `A ${price.format(open)} · Máx ${price.format(high)} · Mín ${price.format(low)} · C ${price.format(close)}`;
}

function readouts(index) {
  return (state.recording.readoutsByBar.get(index) ?? [])
    .map(({name, value}) => `${name} ${state.price.format(value)}`).join(' · ');
}

function updateSummary(index) {
  const candle = state.recording?.candles[index];
  if (state.recording?.times[index] == null || index > state.cursor) return;
  element('summary-candle').textContent = candle ? compactPrices(candle) : '';
  const indicators = element('summary-indicators');
  indicators.textContent = readouts(index);
  indicators.hidden = !indicators.textContent;
}

function inspectBar(point) {
  state.hover = point;
  const tooltip = element('hover-tooltip');
  const candle = point && state.recording?.candles[point.index];
  const time = point && state.recording?.times[point.index];
  if (time == null || point.index > state.cursor) {
    tooltip.hidden = true;
    updateSummary(state.selected);
    return;
  }
  updateSummary(point.index);
  tooltip.hidden = !element('show-tooltip').checked;
  if (tooltip.hidden) return;
  const layerInfo = point.layers.slice(0, 4).map(layer => {
    if (layer.value != null) return `${layer.name} ${state.price.format(layer.value)}`;
    const levels = [['POC', layer.poc], ['VAH', layer.vah], ['VAL', layer.val]]
      .filter(([, value]) => Number.isFinite(value)).map(([name, value]) => `${name} ${state.price.format(value)}`);
    return `${layer.name} · Vol ${state.price.format(layer.total)} · Δ ${state.price.format(layer.delta)}${levels.length ? ` · ${levels.join(' · ')}` : ''}`;
  });
  const lines = [`${date.format(time)} UTC`, candle ? compactPrices(candle) : '', readouts(point.index), ...layerInfo].filter(Boolean);
  tooltip.replaceChildren(...lines.map(text => Object.assign(document.createElement('p'), {textContent: text})));
  const {clientWidth, clientHeight} = controls.chart;
  const left = Math.max(8, Math.min(point.x + 12, clientWidth - tooltip.offsetWidth - 8));
  const top = Math.max(8, Math.min(point.y + 16, clientHeight - tooltip.offsetHeight - 8));
  tooltip.style.left = `${left}px`;
  tooltip.style.top = `${top}px`;
}

function selectBar(index) {
  const candle = state.recording.candles[index];
  const time = state.recording.times[index];
  if (time == null || index > state.cursor) return;
  state.selected = index;
  updateSummary(index);
  chart.setSelection(index);
  put('selected-time', `${date.format(time)} UTC`);
  const prices = candle ? {Apertura: candle.open, Máximo: candle.high, Mínimo: candle.low, Cierre: candle.close} : {};
  controls.ohlc.replaceChildren(...Object.entries(prices).map(([label, price]) => {
    const row = document.createElement('div');
    const title = document.createElement('dt');
    const value = document.createElement('dd');
    title.textContent = label;
    value.textContent = state.price.format(price);
    row.append(title, value);
    return row;
  }));

  const events = state.recording.eventsByBar.get(index) ?? [];
  put('event-count', String(events.length));
  controls.events.replaceChildren(...(events.length ? events.map(event => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    const detail = document.createElement('p');
    title.textContent = `${event.label} · ${state.price.format(event.price)}`;
    detail.textContent = event.detail;
    item.append(title, detail);
    return item;
  }) : [Object.assign(document.createElement('li'), {textContent: 'Sin eventos en esta vela.'})]));
}

function renderEvents() {
  const {eventBars, eventsByBar, times} = state.recording;
  const count = visibleEventCount(eventBars, state.cursor);
  if (state.visibleEvents === count) return;
  state.visibleEvents = count;
  controls['jump-event'].replaceChildren(new Option('Elige un evento visible', ''),
    ...eventBars.slice(Math.max(0, count - 100), count).map(index => new Option(
      `${date.format(times[index])} · ${eventsByBar.get(index)[0].label}`, String(index))));
}

function updateTransport() {
  const {times} = state.recording;
  const atStart = state.cursor === 0;
  const atEnd = state.cursor === times.length - 1;
  controls.cursor.value = String(state.cursor);
  controls.cursor.setAttribute('aria-valuetext', `${date.format(times[state.cursor])} UTC`);
  put('position', `${integer.format(state.cursor + 1)} / ${integer.format(times.length)}`);
  put('progress', state.mode === 'history' ? `${integer.format(times.length)} puntos` : `${date.format(times[state.cursor])} UTC`);
  controls.previous.disabled = atStart;
  controls.next.disabled = atEnd;
  controls.play.disabled = atEnd;
}

function moveCursor(index, follow) {
  state.cursor = Math.max(0, Math.min(index, state.recording.times.length - 1));
  if (state.mode === 'replay') state.replayCursor = state.cursor;
  chart.setCount(state.cursor + 1, follow);
  selectBar(state.cursor);
  state.widgets(state.cursor);
  renderEvents();
  updateTransport();
  if (controls.next.disabled) pause();
}

function pause() {
  clearInterval(state.timer);
  state.timer = null;
  state.stopFeed?.();
  state.stopFeed = null;
  put('play', 'Reproducir');
}

function play() {
  if (state.mode === 'feed') {
    if (state.stopFeed || state.feedIndex >= state.base.times.length - 1) return;
    put('play', 'Pausar');
    state.stopFeed = simulatedFeed(state.base, state.feedIndex, (received, index) => {
      state.feedIndex = index;
      state.recording = received;
      state.cursor = received.times.length - 1;
      chart.setRecording(received, received.times.length, {preserveView: true});
      selectBar(state.cursor);
      state.widgets(-1);
      renderEvents();
      put('progress', `${date.format(received.times.at(-1))} UTC`);
    }, status => {
      element('feed-status').textContent = status;
      if (status === 'Grabación completada') { pause(); controls.play.disabled = true; }
    });
    return;
  }
  if (state.timer || controls.play.disabled) return;
  put('play', 'Pausar');
  state.timer = setInterval(() => moveCursor(state.cursor + 1), 450);
}

function setMode(mode) {
  const wasFeed = state.mode === 'feed';
  pause();
  state.mode = mode;
  if (wasFeed) {
    state.recording = state.base;
    chart.setRecording(state.base, state.replayCursor + 1, {preserveView: true});
  }
  if (state.zones.length) showDrawings();
  setDrawing(false);
  element('draw-zone').hidden = mode === 'feed';
  element('undo-zone').hidden = mode === 'feed' || !state.zones.length;
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
  controls.transport.hidden = mode === 'history';
  controls.cursor.closest('label').hidden = mode === 'feed';
  controls.previous.hidden = mode === 'feed';
  controls.next.hidden = mode === 'feed';
  element('feed-status').hidden = mode !== 'feed';
  const positions = {history: state.recording.times.length - 1, replay: state.replayCursor, feed: state.start};
  moveCursor(positions[mode], true);
  if (mode === 'feed') {
    state.feedIndex = Math.min(state.start, state.base.times.length - 2);
    if (state.feedIndex >= 0) play();
  }
}

function load(recording, source) {
  element('launch').hidden = true;
  element('demo').hidden = false;
  state.recording = recording;
  state.base = recording;
  state.zones = [];
  state.drawingId = 'manual-zone';
  while (recording.layers.some(layer => layer.id === state.drawingId)) state.drawingId += '-local';
  state.price = new Intl.NumberFormat('es-CO', {minimumFractionDigits: recording.priceDigits, maximumFractionDigits: recording.priceDigits});
  const firstEntry = recording.eventBars.find(index => recording.eventsByBar.get(index).some(event => event.kind === 'entry'));
  state.start = Math.min(recording.times.length - 1, firstEntry ?? recording.eventBars[0] ?? 69);
  state.replayCursor = state.start;
  state.visibleEvents = -1;
  controls.cursor.max = String(recording.times.length - 1);
  put('source', source);
  put('instrument', `${recording.symbol} · ${recording.timeframe}`);
  element('summary-symbol').textContent = `${recording.symbol} · ${recording.timeframe}`;
  paintTimes.length = 0;
  chart.setRecording(recording, state.replayCursor + 1);
  element('chart-style').disabled = element('superimpose').disabled = !recording.candles.length;
  buttons.find(button => button.dataset.mode === 'feed').hidden = recording.candles.length < 2;
  element('superimpose').value = String(recording.superimpose ?? 0);
  chart.setSuperimpose(Number(element('superimpose').value));
  state.widgets = chartWidgets({overlay: element('overlay-widgets'), below: element('below-widgets'),
    floating: element('floating-widgets')}, recording, action => {
    if (action === 'latest') chart.setOffset(chart.maxOffset);
    if (action === 'play') state.timer ? pause() : play();
  });
  const toggles = element('layer-toggles');
  toggles.replaceChildren();
  for (const layer of recording.layers) {
    if (['table', 'button'].includes(layer.kind)) continue;
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox'; input.checked = layer.visible !== false;
    chart.setLayerVisible(layer.id, input.checked);
    input.addEventListener('change', () => chart.setLayerVisible(layer.id, input.checked));
    label.append(input, ` ${layer.name}`); toggles.append(label);
  }
  element('layer-options').hidden = !toggles.children.length;
  setMode('replay');
}

buttons.forEach(button => button.addEventListener('click', () => setMode(button.dataset.mode)));
element('example').addEventListener('change', event => load(
  event.target.value === 'analysis' ? analysisRecording() : exampleRecording(), 'Grabación sintética'));
element('superimpose').addEventListener('change', event => chart.setSuperimpose(Number(event.target.value)));
controls.navigation.addEventListener('change', () => chart.setNavigation(controls.navigation.value));
element('draw-zone').addEventListener('click', () => {
  if (state.drawing) setDrawing(false);
  else setDrawing(true, 'Marca dos esquinas en el panel principal.');
});
element('undo-zone').addEventListener('click', () => {
  state.zones.pop();
  showDrawings();
});
element('right-margin-mode').addEventListener('change', event => chart.setRightMarginMode(event.target.value));
element('show-summary').addEventListener('change', event => {
  element('chart-summary').hidden = !event.target.checked;
});
element('show-tooltip').addEventListener('change', () => inspectBar(state.hover));
element('chart-settings').addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    event.currentTarget.open = false;
    event.currentTarget.querySelector('summary').focus();
  }
});
element('chart-style').addEventListener('change', event => {
  chart.setStyle(event.target.value);
  const label = event.target.selectedOptions[0].textContent;
  controls.chart.setAttribute('aria-label', `${label}. Usa las flechas para mover la vista y más o menos para cambiar el zoom.`);
});
for (const field of document.querySelectorAll('[data-margin]')) {
  field.addEventListener('input', () => {
    if (field.validity.valid) chart.setMargins({[field.dataset.margin]: field.valueAsNumber});
  });
}
controls.latest.addEventListener('click', () => chart.setOffset(chart.maxOffset));
element('zoom-in').addEventListener('click', () => chart.zoom(.8));
element('zoom-out').addEventListener('click', () => chart.zoom(1.25));
controls.previous.addEventListener('click', () => { pause(); moveCursor(state.cursor - 1, true); });
controls.next.addEventListener('click', () => { pause(); moveCursor(state.cursor + 1, true); });
controls.play.addEventListener('click', () => state.timer || state.stopFeed ? pause() : play());
controls.cursor.addEventListener('input', () => { pause(); moveCursor(Number(controls.cursor.value), true); });
controls['jump-event'].addEventListener('change', () => {
  if (!controls['jump-event'].value) return;
  const index = Number(controls['jump-event'].value);
  chart.setOffset(index - chart.span / 2);
  selectBar(index);
});
controls.recording.addEventListener('change', async () => {
  const [file] = controls.recording.files;
  if (!file) return;
  controls.recording.disabled = true;
  controls.error.hidden = true;
  try {
    if (file.size > 20 * 1024 * 1024) throw new Error('La grabación supera los 20 MB.');
    load(readRecording(JSON.parse(await file.text())), `Archivo local · ${file.name}`);
  } catch (error) {
    put('error', error instanceof SyntaxError ? 'El archivo no contiene JSON válido.' : error.message);
    controls.error.hidden = false;
  } finally {
    controls.recording.value = '';
    controls.recording.disabled = false;
  }
});

matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => chart.refreshTheme());
load(exampleRecording(), 'Grabación sintética');
