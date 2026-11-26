import {visibleEventCount} from './recording.mjs';
import {higherCandles, visibleLayers} from './layers.mjs';
import {drawLayer, layerBounds} from './layer-renderer.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const axisFont = '12px system-ui, sans-serif';
const labelFont = '600 12px system-ui, sans-serif';
const axisTime = new Intl.DateTimeFormat('es-CO', {timeZone: 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});

export class CandleChart {
  constructor(canvas, {onSelect, onHover, onPaint, margins = {}, rightMarginMode = 'end'} = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha: false});
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.onPaint = onPaint;
    this.pointers = new Map();
    this.span = 70;
    this.offset = 0;
    this.count = 0;
    this.navigation = 'smooth';
    this.style = 'candle';
    this.hiddenLayers = new Set();
    this.superimpose = 0;
    this.colors = {};
    this.margins = {left: 0, right: 40, top: 0, bottom: 0};
    this.rightMarginMode = rightMarginMode === 'always' ? 'always' : 'end';
    this.followEnd = true;
    this.setMargins(margins);
    this.refreshTheme();
    new ResizeObserver(() => this.setOffset(this.followEnd ? this.maxOffset : this.offset)).observe(canvas);
    canvas.addEventListener('wheel', event => this.onWheel(event), {passive: false});
    canvas.addEventListener('pointerdown', event => this.onPointerDown(event));
    canvas.addEventListener('pointermove', event => this.onPointerMove(event));
    canvas.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch') this.inspect(null);
    });
    canvas.addEventListener('pointerup', event => this.onPointerUp(event));
    canvas.addEventListener('pointercancel', event => this.onPointerUp(event, false));
    canvas.addEventListener('lostpointercapture', event => this.onPointerUp(event, false));
    canvas.addEventListener('keydown', event => this.onKeyDown(event));
  }

  setRecording(recording, count, {preserveView = false} = {}) {
    this.recording = recording;
    this.priceFormat = new Intl.NumberFormat('es-CO', {minimumFractionDigits: recording.priceDigits, maximumFractionDigits: recording.priceDigits});
    // Reserve room from the complete recording so the plot width cannot change while panning.
    this.ctx.font = labelFont;
    if (!preserveView) this.labelWidth = Math.max(60, Math.ceil(Math.max(...this.priceRange(0, recording.candles.length - 1, recording.events)
      .map(price => this.ctx.measureText(this.priceFormat.format(price)).width))));
    this.ctx.font = axisFont;
    this.timeLabelWidth = Math.max(...Array.from({length: 12}, (_, month) =>
      this.ctx.measureText(axisTime.format(Date.UTC(2026, month, 28, 23, 58))).width));
    if (!preserveView) {
      this.range = null;
      this.span = 70;
      this.hiddenLayers.clear();
    }
    this.setCount(count, preserveView ? this.followEnd : true);
  }

  setCount(count, follow = this.followEnd) {
    this.count = clamp(count, 1, this.recording.times?.length ?? this.recording.candles.length);
    this.setOffset(follow ? this.maxOffset : this.offset);
  }

  get maxOffset() {
    const {cell, endMargin} = this.plotFrame();
    const edge = this.count - this.span + endMargin / cell;
    const limit = this.rightMarginMode === 'end' ? edge : Math.max(0, edge);
    return this.navigation === 'bars' ? Math.ceil(limit) : limit;
  }

  setOffset(offset) {
    const max = this.maxOffset;
    const value = this.navigation === 'bars' ? Math.round(offset) : offset;
    this.offset = clamp(value, Math.min(0, max), max);
    this.followEnd = this.offset >= max - .01;
    this.inspect(null);
    this.schedule();
  }

  setNavigation(mode) {
    this.navigation = mode;
    if (mode === 'bars') this.span = Math.round(this.span);
    this.setOffset(this.followEnd ? this.maxOffset : this.offset);
  }

  setSelection(index) {
    this.selected = index;
    this.schedule();
  }

  setRightMarginMode(mode) {
    if (mode !== 'end' && mode !== 'always') return;
    this.rightMarginMode = mode;
    this.setOffset(this.followEnd ? this.maxOffset : this.offset);
  }

  setMargins(margins) {
    for (const side of Object.keys(this.margins)) {
      const value = margins[side];
      if (Number.isFinite(value) && value >= 0) this.margins[side] = value;
    }
    if (this.recording) this.setOffset(this.followEnd ? this.maxOffset : this.offset);
  }

  setStyle(style) {
    if (!['candle', 'bar', 'line'].includes(style)) return;
    this.style = style;
    this.schedule();
  }

  setLayerVisible(id, visible) {
    if (visible) this.hiddenLayers.delete(id);
    else this.hiddenLayers.add(id);
    this.schedule();
  }

  setSuperimpose(interval) {
    if (!Number.isSafeInteger(interval) || interval < 0) return;
    this.superimpose = interval;
    this.schedule();
  }

  refreshTheme() {
    const styles = getComputedStyle(this.canvas);
    for (const key of ['paper', 'ink', 'muted', 'line', 'up', 'down', 'signal', 'selection']) {
      this.colors[key] = styles.getPropertyValue(`--chart-${key}`).trim();
    }
    this.schedule();
  }

  schedule() {
    if (this.queued) return;
    this.queued = requestAnimationFrame(() => {
      this.queued = 0;
      if (!this.recording || !this.ctx || this.canvas.clientWidth < 160 || this.canvas.clientHeight < 83) return;
      const start = performance.now();
      this.draw();
      this.onPaint?.(performance.now() - start);
    });
  }

  zoom(factor, fraction = .5, initialSpan = this.span, anchor = this.offset + fraction * this.span) {
    const span = clamp(initialSpan * factor, 4, Math.max(160, Math.min(this.count, 800)));
    this.span = this.navigation === 'bars' ? Math.round(span) : span;
    this.setOffset(anchor - fraction * this.span);
  }

  position(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {x: event.clientX - rect.left, y: event.clientY - rect.top};
  }

  indexAt(point) {
    const {left, right, top, bottom, cell} = this.frame;
    if (point.x < left || point.x > right || point.y < top || point.y > bottom) return -1;
    const index = Math.floor(this.offset + (point.x - left) / cell);
    return index >= 0 && index < this.count ? index : -1;
  }

  inspect(point) {
    const index = point && this.frame ? this.indexAt(point) : -1;
    if (index === -1 && this.hoverIndex == null) return;
    this.hoverIndex = index === -1 ? null : index;
    this.onHover?.(index === -1 ? null : {index, ...point, layers: this.layerReadouts(index)});
    this.schedule();
  }

  layerReadouts(index) {
    const results = [];
    for (const layer of this.recording.layers) {
      if (this.hiddenLayers.has(layer.id)) continue;
      const item = layer.points.get(index)?.find(point => point.known < this.count);
      if (layer.kind === 'footprint' && item) {
        const total = item.levels.reduce((sum, level) => sum + level.bid + level.ask, 0);
        const delta = item.levels.reduce((sum, level) => sum + level.ask - level.bid, 0);
        results.push({name: layer.name, total, delta, poc: item.poc, vah: item.vah, val: item.val});
      } else if (item && Number.isFinite(item.value)) results.push({name: layer.name, value: item.value});
    }
    return results;
  }

  onWheel(event) {
    if (!this.frame || event.ctrlKey || event.metaKey) return;
    const {x} = this.position(event);
    if (x < this.frame.left || x > this.frame.right || (!event.shiftKey && !event.deltaX)) return;
    event.preventDefault();
    if (event.shiftKey) this.zoom(Math.exp(clamp(event.deltaY, -120, 120) * .003), clamp((x - this.frame.left) / this.frame.width, 0, 1));
    else this.setOffset(this.offset + event.deltaX / this.frame.cell);
  }

  onPointerDown(event) {
    if (!this.frame || event.button !== 0 || this.pointers.size >= 2) return;
    const point = this.position(event);
    if (point.x < this.frame.left || point.x > this.frame.right ||
        point.y < this.frame.top || point.y > this.frame.bottom) return;
    this.inspect(null);
    this.pointers.set(event.pointerId, point);
    this.canvas.setPointerCapture(event.pointerId);
    this.anchorGesture();
  }

  anchorGesture() {
    const [first, second] = this.pointers.values();
    if (!first) return;
    const {left, width} = this.frame;
    const center = second ? (first.x + second.x) / 2 : first.x;
    this.gesture = {x: center, offset: this.offset, span: this.span, width, range: this.range,
      anchor: this.offset + clamp((center - left) / width, 0, 1) * this.span,
      distance: second ? Math.max(5, Math.hypot(first.x - second.x, first.y - second.y)) : null,
      moved: Boolean(second)};
  }

  onPointerMove(event) {
    if (!this.frame) return;
    const point = this.position(event);
    if (!this.pointers.has(event.pointerId)) {
      if (!this.pointers.size && event.pointerType !== 'touch') this.inspect(point);
      return;
    }
    this.pointers.set(event.pointerId, point);
    const gesture = this.gesture;
    if (gesture.distance) {
      const [first, second] = this.pointers.values();
      const distance = Math.max(5, Math.hypot(first.x - second.x, first.y - second.y));
      const center = (first.x + second.x) / 2;
      const fraction = clamp((center - this.frame.left) / this.frame.width, 0, 1);
      this.zoom(gesture.distance / distance, fraction, gesture.span, gesture.anchor);
    } else {
      const delta = point.x - gesture.x;
      if (Math.abs(delta) >= 4) gesture.moved = true;
      if (gesture.moved) this.setOffset(gesture.offset - delta * gesture.span / gesture.width);
    }
  }

  onPointerUp(event, allowSelect = true) {
    if (!this.pointers.has(event.pointerId)) return;
    const point = this.position(event);
    const select = allowSelect && this.pointers.size === 1 && !this.gesture.moved &&
      Math.abs(point.x - this.gesture.x) < 4;
    this.pointers.delete(event.pointerId);
    if (this.pointers.size) {
      this.anchorGesture();
      this.gesture.moved = true;
    } else if (select && this.frame) {
      const index = this.indexAt(point);
      if (index >= 0) {
        const {top, bottom, low, high} = this.priceArea;
        const value = point.y >= top && point.y <= bottom
          ? high - (point.y - top) * (high - low) / (bottom - top) : null;
        this.onSelect?.(index, {value});
      }
      this.inspect(point);
    }
    if (!this.pointers.size) this.schedule();
  }

  onKeyDown(event) {
    if (event.key === 'ArrowLeft') this.setOffset(this.offset - 1);
    else if (event.key === 'ArrowRight') this.setOffset(this.offset + 1);
    else if (event.key === '+' || event.key === '=') this.zoom(.8);
    else if (event.key === '-') this.zoom(1.25);
    else if (event.key === 'End') this.setOffset(this.maxOffset);
    else return;
    event.preventDefault();
  }

  plotFrame() {
    const {clientWidth, clientHeight} = this.canvas;
    const axisRight = Math.max(80, clientWidth - (this.labelWidth ?? 60) - 23);
    const margins = this.margins;
    const horizontal = Math.min(1, (axisRight - 49) / (margins.left + margins.right || 1));
    const vertical = Math.min(1, Math.max(0, clientHeight - 83) / (margins.top + margins.bottom || 1));
    const left = 9 + margins.left * horizontal;
    const padding = margins.right * horizontal;
    const end = this.rightMarginMode === 'end';
    const right = axisRight - (end ? 0 : padding);
    const width = right - left;
    return {left, right, axisRight, top: 12 + margins.top * vertical,
      bottom: clientHeight - 31 - margins.bottom * vertical, width,
      cell: width / this.span, endMargin: end ? padding : 0};
  }

  draw() {
    const {canvas, ctx, colors} = this;
    const {candles, eventsByBar, panels, times} = this.recording;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const dpi = window.devicePixelRatio || 1;
    const bitmapWidth = Math.round(width * dpi);
    const bitmapHeight = Math.round(height * dpi);
    if (canvas.width !== bitmapWidth || canvas.height !== bitmapHeight) {
      canvas.width = bitmapWidth;
      canvas.height = bitmapHeight;
    }
    ctx.setTransform(bitmapWidth / width, 0, 0, bitmapHeight / height, 0, 0);
    ctx.fillStyle = colors.paper;
    ctx.fillRect(0, 0, width, height);
    ctx.font = labelFont;
    ctx.textBaseline = 'middle';

    const first = Math.max(0, Math.floor(this.offset));
    const last = Math.min(this.count - 1, Math.ceil(this.offset + this.span) - 1);
    const levels = this.levels();
    const dragging = this.pointers.size && this.gesture?.moved && !this.gesture.distance;
    this.frame = this.plotFrame();
    const {left, right, axisRight, top, bottom, cell} = this.frame;
    const cursor = this.count - 1;
    const layers = visibleLayers(this.recording, first, last, cursor, this.hiddenLayers);
    const main = layers.filter(layer => layer.panel === 'main');
    const extra = panels.slice(1).filter(panel => layers.some(layer => layer.panel === panel.id));
    const panelHeight = extra.length ? Math.min(96, (bottom - top) * .55 / extra.length) : 0;
    const mainBottom = bottom - panelHeight * extra.length;
    const larger = higherCandles(candles, first, last, cursor, this.superimpose);
    this.range = (dragging && this.gesture.range) || this.priceRange(first, last, levels, main, larger);
    const [low, high] = this.range;
    this.priceArea = {top, bottom: mainBottom, low, high};
    const x = index => left + (index + .5 - this.offset) * cell;
    const y = price => top + (high - price) * (mainBottom - top) / (high - low);
    const levelLabels = levels.map(event => ({event, priceY: y(event.price), labelY: y(event.price)}))
      .filter(label => label.priceY >= top && label.priceY <= mainBottom)
      .sort((a, b) => a.priceY - b.priceY);
    if (levelLabels.length === 2 && levelLabels[1].priceY - levelLabels[0].priceY < 22) {
      const middle = clamp((levelLabels[0].priceY + levelLabels[1].priceY) / 2, top + 11, mainBottom - 11);
      levelLabels[0].labelY = middle - 11;
      levelLabels[1].labelY = middle + 11;
    }
    this.axes({first, last, x, y, low, high}, times, levelLabels);

    ctx.save();
    ctx.beginPath();
    ctx.rect(left, top, right - left, mainBottom - top);
    ctx.clip();
    if (this.selected >= first && this.selected <= last) {
      ctx.fillStyle = colors.selection;
      ctx.fillRect(x(this.selected) - cell / 2, top, cell, mainBottom - top);
    }
    const geometry = {x, y, cell, cursor, colors, top, bottom: mainBottom};
    for (const layer of main) if (layer.placement === 'below') drawLayer(ctx, layer, geometry);
    ctx.save();
    ctx.globalAlpha = .23;
    for (const bar of larger) {
      const color = bar.close >= bar.open ? colors.up : colors.down;
      const center = (x(bar.first) + x(bar.last)) / 2;
      this.line(center, y(bar.high), center, y(bar.low), color);
      ctx.fillStyle = color;
      ctx.fillRect(x(bar.first) - cell * .48, y(Math.max(bar.open, bar.close)),
        (bar.last - bar.first + .96) * cell, Math.max(1, Math.abs(y(bar.open) - y(bar.close))));
    }
    ctx.restore();
    const body = Math.max(1, cell * .69);
    if (candles.length && this.style === 'line') {
      ctx.strokeStyle = colors.signal;
      ctx.beginPath();
      ctx.moveTo(x(first), y(candles[first].close));
      for (let index = first + 1; index <= last; index++) ctx.lineTo(x(index), y(candles[index].close));
      ctx.stroke();
    }
    for (let index = first; index <= last; index++) {
      const center = x(index);
      if (candles.length) this.drawCandle(candles[index], center, y, body);
      for (const event of eventsByBar.get(index) ?? []) {
        if (event.kind === 'stop' || event.kind === 'target') continue;
        const markerY = y(event.price);
        this.marker(center, markerY, event.kind === 'exit' || event.kind === 'cancel' ? colors.down : colors.signal, event.kind);
      }
    }
    for (const layer of main) if (layer.placement !== 'below') drawLayer(ctx, layer, geometry);
    for (const event of levels) {
      ctx.setLineDash([4, 4]);
      this.line(left, y(event.price), right, y(event.price), event.kind === 'stop' ? colors.down : colors.up);
      ctx.setLineDash([]);
    }
    if (this.hoverIndex != null && this.hoverIndex >= first && this.hoverIndex <= last) {
      const center = x(this.hoverIndex);
      ctx.setLineDash([3, 3]);
      this.line(center, top, center, bottom, colors.muted);
      ctx.setLineDash([]);
    }
    ctx.restore();
    extra.forEach(({id, name}, index) => {
      const panelTop = mainBottom + panelHeight * index;
      const panelBottom = panelTop + panelHeight;
      const contents = layers.filter(layer => layer.panel === id);
      const bounds = layerBounds(contents);
      const [min, max] = bounds[0] === Infinity ? [0, 1] : bounds;
      const margin = (max - min) * .08 || Math.abs(max) * .01 || 1;
      const scale = value => panelTop + (max + margin - value) * panelHeight / (max - min + margin * 2);
      this.line(left, panelTop, axisRight, panelTop, colors.line);
      ctx.save();
      ctx.beginPath(); ctx.rect(left, panelTop, right - left, panelHeight); ctx.clip();
      for (const layer of contents) drawLayer(ctx, layer, {...geometry, y: scale, top: panelTop, bottom: panelBottom});
      if (this.hoverIndex != null && this.hoverIndex >= first && this.hoverIndex <= last) {
        ctx.setLineDash([3, 3]);
        this.line(x(this.hoverIndex), panelTop, x(this.hoverIndex), panelBottom, colors.muted);
        ctx.setLineDash([]);
      }
      ctx.fillStyle = colors.ink; ctx.font = axisFont; ctx.textAlign = 'left';
      ctx.fillText(name, left + 5, panelTop + 10);
      ctx.restore();
      ctx.fillStyle = colors.muted; ctx.font = axisFont; ctx.textAlign = 'left';
      ctx.fillText(this.priceFormat.format(max), axisRight + 7, panelTop + 9, width - axisRight - 9);
      if (panelHeight >= 34) ctx.fillText(this.priceFormat.format(min), axisRight + 7, panelBottom - 9, width - axisRight - 9);
    });
    for (const {event, priceY, labelY} of levelLabels) {
      const color = event.kind === 'stop' ? colors.down : colors.up;
      this.line(right, priceY, axisRight + 2, labelY, color);
      this.priceLabel(axisRight + 2, labelY, this.priceFormat.format(event.price), color);
    }
  }

  drawCandle({open, high, low, close}, center, y, body) {
    const {ctx, colors} = this;
    const color = close >= open ? colors.up : colors.down;
    if (this.style !== 'line') this.line(center, y(high), center, y(low), color);
    if (this.style === 'candle') {
      ctx.fillStyle = color;
      ctx.fillRect(center - body / 2, y(Math.max(open, close)), body, Math.max(1, Math.abs(y(open) - y(close))));
    } else if (this.style === 'bar') {
      this.line(center - body / 2, y(open), center, y(open), color);
      this.line(center, y(close), center + body / 2, y(close), color);
    }
  }

  priceRange(first, last, levels, layers = [], larger = []) {
    const {candles, priceDigits} = this.recording;
    let [low, high] = layerBounds(layers);
    for (let index = first; index <= last && index < candles.length; index++) {
      low = Math.min(low, candles[index].low);
      high = Math.max(high, candles[index].high);
    }
    for (const candle of larger) { low = Math.min(low, candle.low); high = Math.max(high, candle.high); }
    for (const event of levels) {
      low = Math.min(low, event.price);
      high = Math.max(high, event.price);
    }
    if (low === Infinity) return [0, 1];
    const padding = (high - low) * .12 || Math.max(Math.abs(low) * .0001, 10 ** -priceDigits);
    return [low - padding, high + padding];
  }

  levels() {
    const {eventBars, eventsByBar, levelsByBar} = this.recording;
    if (this.selected < this.count) {
      const marked = eventsByBar.get(this.selected)?.filter(event => event.kind === 'stop' || event.kind === 'target');
      if (marked?.length) return marked.slice(0, 2);
    }
    const cursor = this.selected >= 0 && this.selected < this.count ? this.selected : this.count - 1;
    const previous = eventBars[visibleEventCount(eventBars, cursor) - 1];
    return levelsByBar.get(previous) ?? [];
  }

  axes({first, last, x, y, low, high}, times, levelLabels) {
    const {ctx, colors} = this;
    const {left, right, axisRight, top, bottom, cell} = this.frame;
    ctx.font = axisFont;
    ctx.fillStyle = colors.muted;
    ctx.textAlign = 'left';
    for (let row = 0; row <= 5; row++) {
      const price = high - (high - low) * row / 5;
      const position = y(price);
      this.line(left, position, axisRight, position, colors.line);
      if (levelLabels.every(label => Math.abs(label.labelY - position) >= 16)) {
        ctx.fillText(this.priceFormat.format(price), axisRight + 7, position);
      }
    }
    this.line(axisRight, top, axisRight, bottom, colors.line);
    ctx.textAlign = 'center';
    const step = Math.max(1, Math.ceil(Math.max(120, (this.timeLabelWidth ?? 0) + 12) / cell));
    let previousRight = left - 8;
    for (let index = Math.ceil(first / step) * step; index <= last; index += step) {
      const center = x(index);
      if (center < left || center > right) continue;
      this.line(center, top, center, bottom, colors.line);
      const label = axisTime.format(times[index]);
      const half = ctx.measureText(label).width / 2;
      if (center - half >= Math.max(left, previousRight + 8) && center + half <= right) {
        ctx.fillText(label, center, bottom + 17);
        previousRight = center + half;
      }
    }
  }

  line(x1, y1, x2, y2, color) {
    const {ctx} = this;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  marker(x, y, color, kind) {
    const {ctx} = this;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (kind === 'entry') {
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x - 5, y + 4);
      ctx.lineTo(x + 5, y + 4);
    } else ctx.arc(x, y, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  priceLabel(x, y, text, color) {
    const {ctx} = this;
    ctx.font = labelFont;
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    ctx.fillRect(x, y - 10, ctx.measureText(text).width + 10, 20);
    ctx.fillStyle = this.colors.paper;
    ctx.fillText(text, x + 5, y);
  }
}
