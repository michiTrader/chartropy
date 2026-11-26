import {visibleEventCount} from './recording.mjs';
import {higherCandles, visibleLayers} from './layers.mjs';
import {drawLayer, layerBounds, segmentPixels} from './layer-renderer.mjs';
import {figureHit} from './figure-renderer.mjs';
import {drawingVisible} from './drawings.mjs';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const axisFont = '12px system-ui, sans-serif';
const labelFont = '600 12px system-ui, sans-serif';
const axisTime = new Intl.DateTimeFormat('es-CO', {timeZone: 'UTC', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'});

export class CandleChart {
  constructor(canvas, {onSelect, onHover, onPaint, onConfigure, onDeselectDrawing, onSelectDrawing, onSelectObject, onErase, onStroke, onTimelineMarker, margins = {}, rightMarginMode = 'end', cursor = {}, priceAxis = {}} = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', {alpha: false});
    this.onSelect = onSelect;
    this.onHover = onHover;
    this.onPaint = onPaint;
    this.onConfigure = onConfigure;
    this.onDeselectDrawing = onDeselectDrawing;
    this.onErase = onErase;
    this.onStroke = onStroke;
    this.onTimelineMarker=onTimelineMarker;
    this.timelineMarkers=[];
    this.onSelectDrawing=onSelectDrawing;
    this.onSelectObject=onSelectObject;
    this.drawingVisibility = {drawings:true, indicators:true, events:true, trades:true};
    this.editHandles = null;
    this.crosshair = 'free';
    this.cursorOptions = {touch:'relative', movement:'both', speed:1, lift:44, snap:false};
    this.priceAxis = {width:0, gap:3};
    this.priceTag = true;
    this.priceScale='linear';
    this.lastPriceLine=true;
    this.superimposeWicks=false;
    this.focusedPane=null;
    this.lastPriceSymbol=true;
    this.showWicks = true;
    this.showGrid = true;
    this.bodyWidth = .69;
    this.pivotPlacements = new Map();
    this.axisRanges = new Map();
    this.magnet = 'off';
    this.layerStyles = new Map();
    this.pointers = new Map();
    this.span = 70;
    this.offset = 0;
    this.count = 0;
    this.navigation = 'smooth';
    this.style = 'candle';
    this.hiddenLayers = new Set();
    this.superimpose = 0;
    this.colors = {neutralIndicators:true};
    this.margins = {left: 0, right: 40, top: 0, bottom: 0};
    this.rightMarginMode = rightMarginMode === 'always' ? 'always' : 'end';
    this.followEnd = true;
    this.setMargins(margins);
    this.setCursor(cursor);
    this.setPriceAxis(priceAxis);
    this.refreshTheme();
    new ResizeObserver(() => this.setOffset(this.followEnd ? this.maxOffset : this.offset)).observe(canvas);
    canvas.addEventListener('wheel', event => this.onWheel(event), {passive: false});
    canvas.addEventListener('pointerdown', event => this.onPointerDown(event));
    canvas.addEventListener('contextmenu',event=>{
      if (event.pointerType==='touch' || this.touchCursorActive || (this.pointers.size && this.gesture?.touch))
        event.preventDefault();
    });
    canvas.addEventListener('pointermove', event => this.onPointerMove(event));
    canvas.addEventListener('pointerleave', event => {
      if (event.pointerType==='touch') return;
      this.inspect(null);
      if (!this.drawPointer) this.previewAnchor=null;
      if (this.drawingPreview) this.schedule();
    });
    canvas.addEventListener('pointerup', event => this.onPointerUp(event));
    canvas.addEventListener('pointercancel', event => this.onPointerUp(event, false));
    canvas.addEventListener('lostpointercapture', event => this.onPointerUp(event, false));
    canvas.addEventListener('keydown', event => this.onKeyDown(event));
    canvas.addEventListener('dblclick', event => {
      const axis = this.axisAt(this.position(event));
      if (axis === 'time') { this.span=70; this.setOffset(this.maxOffset); }
      else if (axis) { this.axisRanges.delete(axis); this.schedule(); }
    });
  }

  setRecording(recording, count, {preserveView = false} = {}) {
    if (this.recording?.times!==recording.times) this.timeIndices=new Map(recording.times.map((time,index)=>[time,index]));
    this.recording = recording;
    if (!preserveView) this.timelineMarkers=[];
    this.priceFormat = new Intl.NumberFormat('es-CO', {minimumFractionDigits: recording.priceDigits, maximumFractionDigits: recording.priceDigits});
    // Reserve room from the complete recording so the plot width cannot change while panning.
    this.ctx.font = labelFont;
    if (!preserveView) this.labelWidth = Math.ceil(Math.max(...this.priceRange(0, recording.candles.length - 1, recording.events)
      .map(price => this.ctx.measureText(this.priceFormat.format(price)).width)));
    this.ctx.font = axisFont;
    this.timeLabelWidth = Math.max(...Array.from({length: 12}, (_, month) =>
      this.ctx.measureText(axisTime.format(Date.UTC(2026, month, 28, 23, 58))).width));
    if (!preserveView) {
      this.range = null;
      this.span = 70;
      this.hiddenLayers.clear();
      this.layerStyles?.clear();
      this.pivotPlacements?.clear();
      this.axisRanges?.clear();
      this.lastTap = null;
      this.focusedPane=null;
      this.setSelectedObject(null);
      this.clearTouchCursor();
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
    this.clearTouchCursor();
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

  setPriceAxis({width, gap} = {}) {
    if (Number.isFinite(width)) this.priceAxis.width=clamp(width,0,160);
    if (Number.isFinite(gap)) this.priceAxis.gap=clamp(gap,0,40);
    if (this.recording) this.setOffset(this.followEnd ? this.maxOffset : this.offset);
  }

  setCursor({mode, touch, movement, speed, lift, snap} = {}) {
    if (['free','dot','arrow','off','erase','snap'].includes(mode)) this.crosshair=mode;
    if (['relative','direct','pan'].includes(touch)) this.cursorOptions.touch=touch;
    if (['both','x','y'].includes(movement)) this.cursorOptions.movement=movement;
    if (Number.isFinite(speed)) this.cursorOptions.speed=clamp(speed,.25,3);
    if (Number.isFinite(lift)) this.cursorOptions.lift=clamp(lift,16,100);
    if (typeof snap==='boolean') this.cursorOptions.snap=snap;
    this.schedule();
  }

  cursorVisible() { return ['free','dot','snap'].includes(this.crosshair); }

  moveTouchCursor(point, drag=this.touchDrag, limitToPrice=false) {
    const {movement,speed,touch}=this.cursorOptions;
    const dx=point.x-drag.start.x, dy=point.y-drag.start.y;
    if (!drag.moved && Math.hypot(dx,dy)<5) return;
    drag.moved=true;
    const location=touch==='direct' ? point : {
      x:drag.anchor.x+dx*speed, y:drag.anchor.y+dy*speed
    };
    const {left,right,top,cell}=this.frame;
    const bottom=limitToPrice ? this.priceArea.bottom : this.frame.bottom;
    const x=movement==='y' ? drag.anchor.x : location.x;
    const y=movement==='x' ? drag.anchor.y : location.y;
    const first=Math.max(left,left-this.offset*cell);
    const last=limitToPrice && this.projectDrawing ? right : Math.min(right,left+(this.count-this.offset)*cell-.01);
    this.touchCursor={x:clamp(x,first,last),y:clamp(y,top,bottom),touch:true};
    this.inspect(this.touchCursor);
  }

  clearTouchCursor() {
    clearTimeout(this.touchHold);
    this.touchCursorActive=false;
    this.touchCursor=null;
    this.inspect(null);
  }

  startTouchHold(point, pointer) {
    this.touchHold=setTimeout(()=>{
      if (this.pointers.size!==1 || !this.pointers.has(pointer) || this.gesture.moved) return;
      const lift=this.cursorOptions.touch==='direct' ? 0 : this.cursorOptions.lift;
      const y=point.y>=this.frame.top+lift ? point.y-lift : point.y+lift;
      const {left,right,top,bottom,cell}=this.frame;
      const min=Math.max(left,left-this.offset*cell);
      const max=Math.min(right,left+(this.count-this.offset)*cell-.01);
      this.touchCursor={x:clamp(point.x,min,max),y:clamp(y,top,bottom),touch:true};
      this.touchCursorActive=true;
      this.touchDrag={start:point,anchor:this.touchCursor,moved:false};
      this.gesture.held=true;
      this.lastTap=null;
      this.inspect(this.touchCursor);
    },420);
  }

  setSelectedObject(selection) {
    this.selectedObject=selection;
    this.onSelectObject?.(selection?.id ?? null);
    this.schedule();
  }

  togglePane(id) {
    if (id && !this.recording.panels.some(panel=>panel.id===id)) return;
    this.focusedPane=!id || this.focusedPane===id ? null : id;
    this.setSelectedObject(null);
    this.clearTouchCursor();
    this.schedule();
  }

  setStyle(style) {
    if (!['candle', 'bar', 'line', 'hidden'].includes(style)) return;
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

  setLayerStyle(id, style) {
    this.layerStyles.set(id, {...this.layerStyles.get(id), ...style});
    this.schedule();
  }

  focusFootprint() {
    this.span = Math.max(2, Math.floor(this.plotFrame().width / 92));
    this.setOffset(this.maxOffset);
  }

  indexForTime(time) {return this.timeIndices?.get(time) ?? this.recording.times.indexOf(time);}

  barForView(index) {
    const candles=this.recording.candles;
    if (!candles[index] || !this.higherOnly || !this.superimpose) return candles[index];
    return higherCandles(candles,index,index,this.count-1,this.superimpose)[0];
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
    const span = clamp(initialSpan * factor, 2, Math.max(160, Math.min(this.count, 800)));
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
    this.hoverPoint = index === -1 ? null : point;
    let liquidity = [];
    const pane = this.hitPanels?.[0];
    if (pane?.id==='main' && index>=0 && point.y<=pane.bottom) {
      const price=pane.fromY(point.y);
      liquidity = pane.layers.filter(l=>l.kind==='heatmap').flatMap(layer=>layer.items
        .filter(i=>i.index<=index && i.endIndex>=index && i.value<=price && price<i.toValue && Number.isFinite(i.volume))
        .map(i=>({side:i.side,volume:i.volume,price:(i.value+i.toValue)/2})));
    }
    this.onHover?.(index === -1 ? null : {index, ...point, liquidity, layers: this.layerReadouts(index)});
    this.schedule();
  }

  layerShown(layer) {
    if (this.hiddenLayers.has(layer.id)) return false;
    const style=this.layerStyles?.get(layer.id);
    const timeframe=this.displayTimeframe ?? this.recording.timeframe;
    return layer.manualTool
      ? this.drawingVisibility?.drawings!==false && drawingVisible(layer.visibility,timeframe)
      : this.drawingVisibility?.indicators!==false && drawingVisible(style?.visibility ?? layer.visibility,timeframe);
  }

  drawStudyLabels(pane,last) {
    const {axisRight}=this.frame;
    const taken=[];
    if (pane.id==='main' && this.priceTag && this.style!=='hidden' && last===this.count-1) {
      const candle=this.recording.candles[last];
      if (candle) taken.push(pane.y(candle.close));
    }
    for (const layer of pane.layers) {
      if (layer.scaleLabel!==true) continue;
      const point=layer.items.findLast(item=>Number.isFinite(item.value) && item.index<=last &&
        (['line','step','histogram','area','scatter'].includes(layer.kind) || Number.isFinite(layer.referenceValue)));
      if (!point) continue;
      const py=pane.y(point.value);
      if (py<pane.top+10 || py>pane.bottom-10 || taken.some(y=>Math.abs(y-py)<19)) continue;
      taken.push(py);
      this.priceLabel(axisRight+2,py,this.formatStudy(point.value,layer.precision),layer.tint ?? layer.color ?? this.colors.signal);
    }
  }

  formatStudy(value,precision) {
    return typeof precision==='number' ? value.toFixed(precision) : this.priceFormat.format(value);
  }

  layerReadouts(index) {
    const results = [];
    for (const layer of this.recording.layers) {
      const style=this.layerStyles?.get(layer.id);
      if (layer.manualTool || style?.statusLine===false || !this.layerShown(layer) || (this.focusedPane && layer.panel!==this.focusedPane)) continue;
      const item = (layer.confirmation ?? layer).points.get(index)?.find(point => point.known < this.count);
      if (layer.kind === 'footprint' && item) {
        const total = item.levels.reduce((sum, level) => sum + level.bid + level.ask, 0);
        const delta = item.levels.reduce((sum, level) => sum + level.ask - level.bid, 0);
        results.push({name: layer.name, total, delta, poc: item.poc, vah: item.vah, val: item.val});
      } else if (item && Number.isFinite(item.value)) results.push({id:layer.id,name:layer.name,value:item.value,precision:style?.precision,labelInputs:style?.labelInputs});
    }
    return results;
  }

  axisAt(point) {
    if (!this.frame) return null;
    const {left,axisRight,bottom} = this.frame;
    if (point.x >= axisRight) return this.hitPanels?.find(p=>point.y>=p.top && point.y<=p.bottom)?.id;
    return point.x >= left && point.y >= bottom ? 'time' : null;
  }

  setTimelineMarkers(markers) {
    this.timelineMarkers=markers.filter(marker=>marker && Number.isSafeInteger(marker.time) && typeof marker.label==='string');
    this.schedule();
  }

  setPriceScale(mode) {
    if (!['linear','log'].includes(mode)) return;
    this.priceScale=mode;
    this.axisRanges.delete('main');
    this.schedule();
  }

  setAutoPrice(enabled) {
    if (enabled) this.axisRanges.delete('main');
    else if (this.range) this.axisRanges.set('main',[...this.range]);
    this.schedule();
  }

  resetScales() {
    this.axisRanges.clear();
    this.span = 70;
    this.setOffset(this.maxOffset);
  }

  scalePrice(id, factor, pivot, original) {
    if (id==='main' && this.priceScale==='log' && original[0]>0 && pivot>0) {
      const scaled=original.map(value=>Math.exp(Math.log(pivot)+(Math.log(value)-Math.log(pivot))*factor));
      if (scaled[0]>0 && Number.isFinite(scaled[1]) && Math.log(scaled[1]/scaled[0])>.00000001) {
        this.axisRanges.set(id,scaled);
        this.schedule();
      }
      return;
    }
    const span = original[1] - original[0];
    const next = span * factor;
    if (!Number.isFinite(next) || next < 10 ** (-this.recording.priceDigits) * .01 || next > Math.max(1, Math.abs(pivot), span) * 1000) return;
    this.axisRanges.set(id, original.map(value=>pivot+(value-pivot)*factor));
    this.schedule();
  }

  drawingAnchor(point) {
    if (!this.frame || !this.priceArea) return null;
    let index=this.indexAt(point);
    if (index<0 && this.projectDrawing && point.x<=this.frame.right &&
        this.offset+(point.x-this.frame.left)/this.frame.cell>=this.count) index=this.count-1;
    const pane = this.priceArea;
    if (index < 0 || point.y < pane.top || point.y > pane.bottom) return null;
    const y = this.hitPanels[0].y;
    let value = pane.fromY(point.y);
    let xOffset = this.offset + (point.x-this.frame.left)/this.frame.cell - index - .5;
    const bar = this.recording.candles[index];
    if (this.magnet !== 'off' && bar) {
      const nearest = [bar.high,bar.low,bar.open,bar.close].reduce((best, candidate)=>
        Math.abs(y(candidate)-point.y) < Math.abs(y(best)-point.y) ? candidate : best, bar.close);
      if (this.magnet === 'strong' || Math.hypot(y(nearest)-point.y, xOffset*this.frame.cell)<=16) {
        value=nearest;
        xOffset=0;
      }
    }
    return {time:this.recording.times[index], value, xOffset};
  }

  onWheel(event) {
    if (!this.frame || event.ctrlKey || event.metaKey) return;
    const point = this.position(event);
    const axis = this.axisAt(point);
    if (axis && axis !== 'time') {
      const pane = this.hitPanels.find(p=>p.id===axis);
      event.preventDefault();
      this.scalePrice(axis,Math.exp(clamp(event.deltaY,-120,120)*.003),
        pane.fromY(point.y),pane.range);
      return;
    }
    const {x} = point;
    if (x < this.frame.left || x > this.frame.right) return;
    event.preventDefault();
    if (event.shiftKey || Math.abs(event.deltaY) >= Math.abs(event.deltaX)) this.zoom(Math.exp(clamp(event.deltaY * (event.deltaMode === 1 ? 16 : 1), -120, 120) * .003), clamp((x - this.frame.left) / this.frame.width, 0, 1));
    else this.setOffset(this.offset + event.deltaX / this.frame.cell);
  }

  onPointerDown(event) {
    if (!this.frame || event.button !== 0 || this.pointers.size >= 2) return;
    const point = this.position(event);
    const touch=event.pointerType==='touch';
    const marker=this.timelineHit?.find(target=>Math.hypot(target.x-point.x,target.y-point.y)<13);
    if (marker && !this.drawingPreview && !this.pointers.size && !(touch && this.touchCursorActive)) {
      this.markerPointer={pointer:event.pointerId,marker,point};
      this.canvas.setPointerCapture(event.pointerId);
      return;
    }
    const axis = this.axisAt(point);
    if (axis && !this.pointers.size && !this.axisDrag && !(touch && this.touchCursorActive)) {
      const pane = this.hitPanels.find(p=>p.id===axis);
      const fraction = clamp((point.x-this.frame.left)/this.frame.width,0,1);
      this.axisDrag = {axis, point, pointer:event.pointerId, range:pane?.range, span:this.span,
        fraction, anchor:this.offset+fraction*this.span};
      this.canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (this.axisDrag) return;
    if (point.x < this.frame.left || point.x > this.frame.right || point.y < this.frame.top || point.y > this.frame.bottom) {
      if (touch && this.touchCursorActive) this.clearTouchCursor();
      if (this.editHandles) this.onDeselectDrawing?.();
      return;
    }
    const movingCursor=touch && this.touchCursorActive && !this.pointers.size;
    const handle = movingCursor ? null : this.editHandles?.positions?.find(h=>Math.hypot(point.x-h.x,point.y-h.y) <= 12);
    if (handle && !this.pointers.size) {
      this.dragHandle = {handle, pointer:event.pointerId, point};
      this.canvas.setPointerCapture(event.pointerId);
      return;
    }
    if (this.dragHandle || this.drawPointer) return;
    if (this.drawingPreview) {
      if (this.freeStroke) {
        const anchor=this.drawingAnchor(point);
        if (!anchor) return;
        this.drawPointer={pointer:event.pointerId,stroke:[anchor],last:point};
        this.canvas.setPointerCapture(event.pointerId);
        this.schedule();
        return;
      }
      if (event.pointerType==='touch' && this.cursorOptions.touch==='relative') {
        const {top,bottom}=this.priceArea;
        const lift=this.cursorOptions.lift;
        const initial={x:point.x,y:clamp(point.y>=top+lift ? point.y-lift : point.y+lift,top,bottom),touch:true};
        const target=this.drawingAnchor(this.touchCursor ?? initial) ? this.touchCursor ?? initial : {...point,touch:true};
        if (!this.drawingAnchor(target)) return;
        this.touchCursor=target;
        this.previewAnchor=this.drawingAnchor(target);
        this.drawPointer={pointer:event.pointerId,relative:{start:point,anchor:target,moved:false}};
        this.canvas.setPointerCapture(event.pointerId);
        this.inspect(target);
        return;
      }
      const anchor=this.drawingAnchor(point);
      if (!anchor) return;
      this.drawPointer={pointer:event.pointerId,point,anchor};
      this.previewAnchor=anchor;
      this.canvas.setPointerCapture(event.pointerId);
      this.schedule();
      return;
    }
    if (movingCursor) this.touchDrag={start:point,anchor:this.touchCursor,moved:false};
    else {
      this.touchDrag=null;
      this.clearTouchCursor();
    }
    this.pointers.set(event.pointerId,point);
    this.canvas.setPointerCapture(event.pointerId);
    this.anchorGesture();
    if (this.pointers.size!==1) return;

    const pane=this.hitPanels.find(p=>point.y>=p.top && point.y<=p.bottom);
    this.gesture.touch=touch;
    this.gesture.pane=pane;
    const edit=this.editHandles;
    if (!movingCursor && edit && !edit.locked && edit.translate &&
        this.hitTarget(this.indexAt(point),point,true)===edit.id) {
      this.gesture.translate=edit.translate;
    }
    if (touch && !movingCursor && this.crosshair!=='erase') this.startTouchHold(point,event.pointerId);
  }

  anchorGesture() {
    const [first, second] = this.pointers.values();
    if (!first) return;
    const {left, width} = this.frame;
    const center = second ? (first.x + second.x) / 2 : first.x;
    this.gesture = {x: center,y:first.y,offset:this.offset,span:this.span,width,range:this.range,
      anchor: this.offset + clamp((center - left) / width, 0, 1) * this.span,
      distance: second ? Math.max(5, Math.hypot(first.x - second.x, first.y - second.y)) : null,
      moved: Boolean(second)};
  }

  onPointerMove(event) {
    if (!this.frame) return;
    const point = this.position(event);
    if (this.axisDrag?.pointer === event.pointerId) {
      const drag=this.axisDrag;
      if (drag.axis==='time') this.zoom(Math.exp((drag.point.x-point.x)*.008),drag.fraction,drag.span,drag.anchor);
      else this.scalePrice(drag.axis,Math.exp((point.y-drag.point.y)*.009),(drag.range[0]+drag.range[1])/2,drag.range);
      return;
    }
    if (this.dragHandle?.pointer === event.pointerId) {
      const anchor=this.drawingAnchor(point);
      if (anchor) this.dragHandle.anchor=anchor;
      this.schedule();
      return;
    }
    if (this.drawPointer?.pointer===event.pointerId && this.drawPointer.stroke) {
      const drag=this.drawPointer;
      if (drag.stroke.length<480 && Math.hypot(point.x-drag.last.x,point.y-drag.last.y)>=3) {
        const anchor=this.drawingAnchor(point);
        if (anchor) {drag.stroke.push(anchor);drag.last=point;this.schedule();}
      }
      return;
    }
    if (this.drawPointer?.pointer===event.pointerId && this.drawPointer.relative) {
      this.moveTouchCursor(point,this.drawPointer.relative,true);
      this.previewAnchor=this.drawingAnchor(this.touchCursor);
      this.schedule();
      return;
    }
    if (this.drawingPreview) {
      this.previewAnchor=this.drawingAnchor(point);
      this.schedule();
      if (this.drawPointer?.pointer===event.pointerId) {
        if (Math.hypot(point.x-this.drawPointer.point.x,point.y-this.drawPointer.point.y)>6) {
          this.previewStart=this.drawPointer.anchor;
        }
        return;
      }
    }
    const axis=this.axisAt(point);
    const cursors={off:'grab',arrow:'default',erase:'cell',dot:'crosshair',free:'crosshair',snap:'crosshair'};
    this.canvas.style.cursor=axis==='time'?'ew-resize':axis?'ns-resize':this.drawingPreview?'crosshair':cursors[this.crosshair];
    if (!this.pointers.has(event.pointerId)) {
      if (!this.pointers.size && event.pointerType !== 'touch') this.inspect(point);
      return;
    }
    this.pointers.set(event.pointerId, point);
    const gesture = this.gesture;
    if (this.touchDrag) {
      this.moveTouchCursor(point);
      gesture.moved=this.touchDrag.moved;
      return;
    }
    const dx=point.x-gesture.x,dy=point.y-gesture.y;
    if (Math.hypot(dx,dy)>=6) {
      clearTimeout(this.touchHold);
      gesture.moved=true;
    }
    if (gesture.translate && gesture.moved) {
      gesture.drawingAnchors=gesture.translate(dx/this.frame.cell,dy,gesture.pane);
      this.schedule();
      return;
    }
    if (gesture.distance) {
      const [first, second] = this.pointers.values();
      const distance = Math.max(5, Math.hypot(first.x - second.x, first.y - second.y));
      const center = (first.x + second.x) / 2;
      const fraction = clamp((center - this.frame.left) / this.frame.width, 0, 1);
      this.zoom(gesture.distance / distance, fraction, gesture.span, gesture.anchor);
    } else {
      if (!gesture.moved) return;
      this.setOffset(gesture.offset-dx*gesture.span/gesture.width);
      const pane=gesture.pane;
      if (gesture.touch && pane && this.axisRanges.has(pane.id)) {
        const initial=pane.fromY(gesture.y), shifted=pane.fromY(gesture.y-dy);
        const values=pane.id==='main' && this.logActive
          ? pane.range.map(value=>value*shifted/initial)
          : pane.range.map(value=>value+shifted-initial);
        if (values.every(Number.isFinite) && values[1]>values[0]) this.axisRanges.set(pane.id,values);
      }
    }
  }

  onPointerUp(event, allowSelect = true) {
    if (this.markerPointer?.pointer===event.pointerId) {
      const {marker,point}=this.markerPointer;
      this.markerPointer=null;
      const end=this.position(event);
      if (allowSelect && Math.hypot(end.x-point.x,end.y-point.y)<10) this.onTimelineMarker?.(marker);
      return;
    }
    if (this.axisDrag?.pointer === event.pointerId) { this.axisDrag=null; return; }
    if (this.dragHandle?.pointer === event.pointerId) {
      const {handle,anchor} = this.dragHandle;
      this.dragHandle = null;
      if (allowSelect && anchor) this.editHandles?.move(handle.key, anchor);
      this.schedule();
      return;
    }
    if (this.drawPointer?.pointer===event.pointerId) {
      const {relative,stroke}=this.drawPointer;
      if (stroke) {
        this.drawPointer=null;
        if (allowSelect && stroke.length>1) this.onStroke?.(stroke);
        this.schedule();
        return;
      }
      const point=this.position(event);
      const start=this.previewStart;
      const anchor=allowSelect && !relative?.moved && this.drawingAnchor(relative ? this.touchCursor : point);
      this.drawPointer=null;
      this.previewStart=null;
      if (allowSelect && event.pointerType==='touch') this.previewAnchor=anchor || this.previewAnchor;
      else if (!allowSelect) this.previewAnchor=null;
      if (relative?.moved) this.lastDrawTap=null;
      if (anchor && this.drawingPreview) {
        const index=this.recording.times.indexOf(anchor.time);
        const now=performance.now();
        const previous=this.lastDrawTap;
        const finish=Boolean(relative && previous && now-previous.time<360 &&
          Math.hypot(previous.x-point.x,previous.y-point.y)<30);
        this.lastDrawTap=relative && !finish ? {...point,time:now} : null;
        this.onSelect?.(index,{value:anchor.value,anchor,start,finish});
      }
      this.schedule();
      return;
    }
    if (!this.pointers.has(event.pointerId)) return;
    clearTimeout(this.touchHold);
    const point = this.position(event);
    const {moved,held,drawingAnchors,x,y}=this.gesture;
    const select=allowSelect && this.pointers.size===1 && !moved && !held && Math.hypot(point.x-x,point.y-y)<6;
    this.pointers.delete(event.pointerId);
    this.touchDrag=null;
    if (allowSelect && drawingAnchors) this.editHandles?.moveAll?.(drawingAnchors);
    if (this.pointers.size) {
      this.anchorGesture();
      this.gesture.moved = true;
    } else if (select && event.pointerType==='touch' && this.touchCursorActive) {
      this.clearTouchCursor();
      this.lastTap=null;
    } else if (select && this.frame) {
      const pane=this.hitPanels.find(p=>point.y>=p.top && point.y<=p.bottom);
      const index=this.indexAt(point);
      const drawing=index>=0 ? this.hitTarget(index,point,true) : null;
      if (this.crosshair==='erase') {
        if (drawing) this.onErase?.(drawing);
        return;
      }
      if (drawing && drawing!==this.editHandles?.id) this.onSelectDrawing?.(drawing);
      else if (!drawing && this.editHandles) this.onDeselectDrawing?.();

      const target=drawing ?? (index>=0 ? this.hitTarget(index,point) : null);
      const value=pane?.fromY(point.y);
      if (index>=0) this.onSelect?.(index,{value,anchor:this.drawingAnchor(point)});
      const now=performance.now();
      const last=this.lastTap;
      const samePlace=last && pane && last.pane===pane.id && last.pointerType===event.pointerType &&
        now-last.time<420 && Math.hypot(last.x-point.x,last.y-point.y)<18;
      const sameTarget=last?.target===target || (samePlace && last.target && !target &&
        Math.hypot(last.x-point.x,last.y-point.y)<8);
      if (samePlace && sameTarget) {
        this.lastTap=null;
        if (last.target) this.openFromPointer(last.target,event);
        else this.togglePane(pane.id);
      } else {
        this.lastTap=pane ? {...point,time:now,target,pane:pane.id,pointerType:event.pointerType} : null;
        this.setSelectedObject(target && !drawing ? {id:target,pane:pane.id,index,value} : null);
      }
      if (event.pointerType!=='touch') this.inspect(point);
    } else {
      this.lastTap=null;
    }
    if (!this.pointers.size) this.schedule();
  }

  openFromPointer(id,event) {
    if (event.pointerType!=='touch') {this.onConfigure?.(id);return;}
    const {clientX,clientY}=event;
    let timer;
    const open=()=>{
      clearTimeout(timer);
      document.removeEventListener('click',consume,true);
      this.onConfigure?.(id);
    };
    const consume=click=>{
      if (Math.hypot(click.clientX-clientX,click.clientY-clientY)>24) return;
      click.preventDefault();
      click.stopImmediatePropagation();
      queueMicrotask(open);
    };
    document.addEventListener('click',consume,true);
    timer=setTimeout(open,330);
  }

  drawObjectSelection() {
    const selected=this.selectedObject;
    if (!selected) return;
    const pane=this.hitPanels.find(p=>p.id===selected.pane);
    if (!pane || (selected.id!=='candles' && !pane.layers.some(layer=>layer.id===selected.id))) return;
    const {ctx,colors}=this;
    const px=pane.x(selected.index), py=pane.y(selected.value);
    if (px<pane.left || px>pane.right || py<pane.top || py>pane.bottom) return;
    ctx.save();
    ctx.lineWidth=2;ctx.strokeStyle=colors.signal;
    ctx.beginPath();ctx.arc(px,py,6,0,Math.PI*2);ctx.stroke();
    ctx.restore();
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
    const axisGap=this.priceAxis?.gap ?? 3;
    const labelColumn=Math.max(34,(this.labelWidth ?? 46)+9,this.priceAxis?.width ?? 0);
    const axisRight = Math.max(80, clientWidth - Math.min(labelColumn+axisGap,clientWidth*.45));
    const margins = this.margins;
    const horizontal = Math.min(1, (axisRight - 49) / (margins.left + margins.right || 1));
    const vertical = Math.min(1, Math.max(0, clientHeight - 83) / (margins.top + margins.bottom || 1));
    const left=2+margins.left*horizontal;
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
    const levels = this.drawingVisibility?.events===false || this.drawingVisibility?.trades===false ? [] : this.levels();
    const dragging = this.pointers.size && this.gesture?.moved && !this.gesture.distance && !this.gesture.touch;
    const movingDrawing=this.pointers.size ? this.gesture?.drawingAnchors : null;
    this.frame = this.plotFrame();
    const {left, right, axisRight, top, bottom, cell} = this.frame;
    const cursor = this.count - 1;
    const layers = visibleLayers(this.recording, first, last, cursor, this.hiddenLayers, this.pivotPlacements)
      .filter(layer=>this.layerShown(layer))
      .map(layer => {
        Object.assign(layer, this.layerStyles?.get(layer.id));
        if (Number.isFinite(layer.referenceValue)) {
          const value = layer.referenceValue;
          layer.items = layer.items.map(item => ({...item, value, toValue:value}));
        }
        return layer;
      })
      .sort((a,b)=>(a.order ?? 0)-(b.order ?? 0));
    this.hitPanels = [];
    const main = layers.filter(layer => layer.panel === 'main');
    const candidates=panels.slice(1).filter(panel=>layers.some(layer=>layer.panel===panel.id));
    if (this.focusedPane && this.focusedPane!=='main' && !candidates.some(panel=>panel.id===this.focusedPane)) this.focusedPane=null;
    const studyOnly=Boolean(this.focusedPane && this.focusedPane!=='main');
    const extra=this.focusedPane ? candidates.filter(panel=>panel.id===this.focusedPane) : candidates;
    const panelHeight=studyOnly ? bottom-top : extra.length ? Math.min(155,(bottom-top)*(extra.length===1?.33:.55)/extra.length) : 0;
    const mainBottom=bottom-panelHeight*extra.length;
    const larger = higherCandles(candles, first, last, cursor, this.superimpose);
    const higherOnly = this.higherOnly && this.superimpose > 0;
    this.range = this.axisRanges?.get('main') ?? ((dragging && this.gesture.range) || this.priceRange(higherOnly ? last+1 : first, last, levels, main, larger));
    const [low, high] = this.range;
    const log=this.priceScale==='log' && low>0;
    this.logActive=log;
    const lower=log?Math.log(low):low, upper=log?Math.log(high):high;
    const priceHeight=Math.max(1,mainBottom-top);
    const fromY=py=>{
      const value=upper-(py-top)*(upper-lower)/priceHeight;
      return log ? Math.exp(value) : value;
    };
    this.priceArea=studyOnly ? null : {top,bottom:mainBottom,low,high,fromY};
    const x = index => left + (index + .5 - this.offset) * cell;
    const y=price=>top+(upper-(log?Math.log(Math.max(price,Number.MIN_VALUE)):price))*priceHeight/(upper-lower);
    const levelLabels = (studyOnly ? [] : levels).map(event => ({event, priceY: y(event.price), labelY: y(event.price)}))
      .filter(label => label.priceY >= top && label.priceY <= mainBottom)
      .sort((a, b) => a.priceY - b.priceY);
    if (levelLabels.length === 2 && levelLabels[1].priceY - levelLabels[0].priceY < 22) {
      const middle = clamp((levelLabels[0].priceY + levelLabels[1].priceY) / 2, top + 11, mainBottom - 11);
      levelLabels[0].labelY = middle - 11;
      levelLabels[1].labelY = middle + 11;
    }
    const reserved = [...levelLabels];
    if (this.priceTag && candles[cursor] && last === cursor) reserved.push({labelY:y(candles[cursor].close)});
    if (!studyOnly && this.editHandles && !this.editHandles.locked &&
        main.some(layer=>layer.id===this.editHandles.id && layer.items.length)) {
      const anchors=movingDrawing ?? this.editHandles.anchors.map((anchor,i)=>
        this.dragHandle?.handle.key===i ? this.dragHandle.anchor ?? anchor : anchor);
      const px=anchors.map(anchor=>x(this.indexForTime(anchor.time)+(anchor.xOffset??0)));
      const py=anchors.map(anchor=>y(anchor.value));
      const priceTop=clamp(Math.min(...py),top,mainBottom);
      const from=clamp(Math.min(...px),left,right);
      ctx.save();ctx.globalAlpha=.2;ctx.fillStyle=colors.signal;
      ctx.fillRect(axisRight,priceTop,width-axisRight,Math.max(3,clamp(Math.max(...py),top,mainBottom)-priceTop));
      ctx.fillRect(from,bottom+2,Math.max(3,clamp(Math.max(...px),left,right)-from),priceHeight>=60?24:18);
      ctx.restore();
    }
    this.axes({first,last,x,y,low,high,log,separate:extra.length>0,skipPrice:studyOnly},times,reserved);

    const geometry={x,y,cell,cursor,colors,top,bottom:mainBottom,left,right,labelBoxes:[],
      candles,first,last,priceFormat:this.priceFormat,invalidate:()=>this.schedule(),
      footprints:this.recording.layers.find(layer=>layer.kind==='footprint')?.points};
    if (!studyOnly) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(left,top,right-left,mainBottom-top);
    ctx.clip();
    if (this.selected >= first && this.selected <= last) {
      ctx.save(); ctx.globalAlpha = .55; ctx.fillStyle = colors.selection;
      ctx.fillRect(x(this.selected) - cell / 2, top, cell, mainBottom - top); ctx.restore();
    }
    this.hitPanels.push({...geometry,id:'main',range:this.range,layers:main,fromY});
    if (this.drawingVisibility?.events!==false && this.drawingVisibility?.trades!==false)
      this.drawTradePositions(geometry);
    const editing=movingDrawing || this.dragHandle?.anchor;
    for (const layer of main) if ((layer.placement==='below' || layer.order<0) &&
        !(editing && layer.id===this.editHandles?.id)) drawLayer(ctx,layer,geometry);
    ctx.save();
    ctx.globalAlpha = higherOnly ? .88 : .23;
    for (const bar of larger) {
      const color = bar.close >= bar.open ? colors.up : colors.down;
      const center = (x(bar.first) + x(bar.last)) / 2;
      if (this.superimposeWicks) this.line(center,y(bar.high),center,y(bar.low),color);
      ctx.fillStyle = color;
      ctx.fillRect(x(bar.first) - cell * .48, y(Math.max(bar.open, bar.close)),
        (bar.last - bar.first + .96) * cell, Math.max(1, Math.abs(y(bar.open) - y(bar.close))));
    }
    ctx.restore();
    const footprint = main.some(layer => layer.kind === 'footprint' && layer.items.length);
    const body = footprint ? Math.max(2, Math.min(14, cell * .12)) : Math.max(1, cell * (this.bodyWidth ?? .69));
    if (!higherOnly && candles.length && this.style === 'line') {
      ctx.strokeStyle = colors.signal;
      ctx.beginPath();
      ctx.moveTo(x(first), y(candles[first].close));
      for (let index = first + 1; index <= last; index++) ctx.lineTo(x(index), y(candles[index].close));
      ctx.stroke();
    }
    for (let index = first; index <= last; index++) {
      const center = x(index);
      if (!higherOnly && candles.length && this.style !== 'hidden') this.drawCandle(candles[index], center, y, body);
      for (const event of (this.drawingVisibility?.events===false ? [] : eventsByBar.get(index) ?? [])) {
        if (event.kind==='stop' || event.kind==='target' || (this.drawingVisibility?.trades===false && event.kind!=='signal')) continue;
        const markerY = event.kind==='signal' && candles[index]
          ? Math.max(top+6,y(Math.max(candles[index].high,event.price))-15)
          : y(event.price);
        this.marker(center, markerY, event.kind === 'exit' || event.kind === 'cancel' ? colors.down : colors.signal, event.kind);
      }
    }
    for (const layer of main) if (layer.placement!=='below' && !(layer.order<0) && !(editing && layer.id===this.editHandles?.id)) drawLayer(ctx,layer,geometry);
    const draft = movingDrawing ? this.editHandles?.previewAll?.(movingDrawing)
      : this.dragHandle?.anchor
      ? this.editHandles?.preview(this.dragHandle.handle.key,this.dragHandle.anchor)
      : this.drawPointer?.stroke ? this.drawingPreview?.(null,null,this.drawPointer.stroke)
      : this.previewAnchor && this.drawingPreview?.(this.previewAnchor,this.previewStart);
    if (draft) drawLayer(ctx,draft,geometry);
    if (this.previewAnchor && this.drawingPreview) {
      const i=this.indexForTime(this.previewAnchor.time);
      ctx.beginPath();ctx.arc(x(i + this.previewAnchor.xOffset),y(this.previewAnchor.value),4,0,2*Math.PI);
      ctx.fillStyle=colors.signal;ctx.fill();
    }
    for (const event of levels) {
      ctx.setLineDash([4, 4]);
      this.line(left, y(event.price), right, y(event.price), event.kind === 'stop' ? colors.down : colors.up);
      ctx.setLineDash([]);
    }

    ctx.restore();
    }
    extra.forEach(({id, name}, index) => {
      const panelTop = mainBottom + panelHeight * index;
      const panelBottom = panelTop + panelHeight;
      const contents = layers.filter(layer => layer.panel === id);
      const bounds = layerBounds(contents);
      const [min, max] = bounds[0] === Infinity ? [0, 1] : bounds;
      const margin = (max - min) * .08 || Math.abs(max) * .01 || 1;
      const range = this.axisRanges?.get(id) ?? [min-margin,max+margin];
      const scale = value => panelTop + (range[1] - value) * panelHeight / (range[1] - range[0]);
      this.hitPanels.push({...geometry,id,range,y:scale,top:panelTop,bottom:panelBottom,layers:contents,
        fromY:py=>range[1]-(py-panelTop)*(range[1]-range[0])/panelHeight});
      this.line(left, panelTop, axisRight, panelTop, colors.line);
      ctx.save();
      ctx.beginPath(); ctx.rect(left, panelTop, right - left, panelHeight); ctx.clip();
      for (const layer of contents) drawLayer(ctx, layer, {...geometry, y: scale, top: panelTop, bottom: panelBottom});

      ctx.fillStyle = colors.ink; ctx.font = axisFont; ctx.textAlign = 'left';
      ctx.fillText(name, left + 5, panelTop + 10);
      ctx.restore();
      ctx.fillStyle = colors.muted; ctx.font = axisFont; ctx.textAlign = 'left';
      const ticks = contents.filter(l=>Number.isFinite(l.referenceValue)).map(l=>l.referenceValue);
      ticks.push(range[1] - (range[1]-range[0])*.15, range[0] + (range[1]-range[0])*.15);
      const placed = [];
      for (const value of ticks) {
        const py = scale(value);
        if (py < panelTop+9 || py > panelBottom-9 || placed.some(previous=>Math.abs(py-previous)<16)) continue;
        ctx.fillText(this.priceFormat.format(value), axisRight + 7, py, width - axisRight - 9);
        placed.push(py);
      }
    });
    for (const {event, priceY, labelY} of levelLabels) {
      const color = event.kind === 'stop' ? colors.down : colors.up;
      this.line(right, priceY, axisRight + 2, labelY, color);
      this.priceLabel(axisRight + 2, labelY, this.priceFormat.format(event.price), color);
    }
    if (!studyOnly) this.drawTimelineMarkers(x,first,last);
    else this.timelineHit=[];
    for (const pane of this.hitPanels) this.drawStudyLabels(pane,last);
    this.drawCursor(x,y,first,last);
    this.drawObjectSelection();
    if (!studyOnly && this.editHandles && !this.editHandles.locked &&
        main.some(layer=>layer.id===this.editHandles.id && layer.items.length)) {
      this.editHandles.positions = [];
      for (const [key, anchor] of (movingDrawing ?? this.editHandles.anchors).entries()) {
        if (this.editHandles.anchors.length>30 && key>0 && key<this.editHandles.anchors.length-1) continue;
        const i=this.indexForTime(anchor.time);
        if (i < first || i > last) continue;
        const moving = this.dragHandle?.handle.key === key ? this.dragHandle.anchor : null;
        const current = moving ?? anchor;
        const p = {x:x((moving ? this.indexForTime(moving.time) : i) + (current.xOffset ?? 0)), y:y(current.value)};
        this.editHandles.positions.push({...p,key});
        ctx.beginPath(); ctx.arc(p.x,p.y,7,0,Math.PI*2); ctx.fillStyle=colors.paper;ctx.fill();
        ctx.strokeStyle=colors.signal;ctx.lineWidth=2;ctx.stroke(); ctx.lineWidth=1;
      }
    }
  }

  drawTradePositions({x,y,first,last,cursor,left,right,top,bottom,colors}) {
    const {ctx}=this;
    for (const trade of this.recording.tradePositions ?? []) {
      const end=Math.min(trade.end ?? cursor,cursor);
      if (trade.start>last || end<first) continue;
      const startPx=Math.max(left,x(trade.start));
      const endPx=Math.min(right,x(end)+6);
      if (endPx<=startPx) continue;
      const entryY=y(trade.entry);
      const closed=trade.end!==null && trade.end<=cursor;
      const sides=[[trade.target,colors.up,'TP'],[trade.stop,colors.down,'SL']];
      ctx.save();
      for (const [price,tint,title] of sides) {
        if (!Number.isFinite(price)) continue;
        const py=y(price);
        ctx.fillStyle=tint;
        ctx.globalAlpha=.13;
        ctx.fillRect(startPx,Math.min(py,entryY),endPx-startPx,Math.abs(py-entryY));
        ctx.globalAlpha=.8;
        this.line(startPx,py,endPx,py,tint);
        if (py>top+8 && py<bottom-8 && endPx-startPx>=50)
          this.tradeChip(title+' '+this.priceFormat.format(price),startPx,py,tint,right);
      }
      const side=trade.side==='long' ? colors.up : colors.down;
      ctx.globalAlpha=.82;
      if (trade.pending) ctx.setLineDash([4,3]);
      this.line(startPx,entryY,endPx,entryY,side);
      ctx.setLineDash([]);
      if (closed) {
        const exitY=y(trade.exit);
        const tint=Number.isFinite(trade.pnl) ? (trade.pnl>=0 ? colors.up : colors.down) : colors.muted;
        ctx.setLineDash([4,4]);
        this.line(startPx,entryY,endPx,exitY,tint);
        ctx.setLineDash([]);
        this.marker(endPx-5,exitY,tint,'exit');
      }
      if (trade.start>=first && entryY>top+9 && entryY<bottom-9) {
        const label=(trade.pending?'ORDEN ':'')+(trade.side==='long'?'LONG':'SHORT')+' '+this.priceFormat.format(trade.entry);
        const pnl=closed && Number.isFinite(trade.pnl) ? '  ·  P&L '+trade.pnl.toFixed(2) : '';
        this.tradeChip(label+pnl,startPx,entryY,side,right);
      }
      ctx.restore();
    }
  }

  tradeChip(label,left,y,tint,right) {
    const {ctx,colors}=this;
    ctx.font='600 10px system-ui';
    ctx.textAlign='left';
    const width=Math.min(ctx.measureText(label).width+10,right-left);
    if (width<10) return;
    ctx.fillStyle=colors.paper;
    ctx.fillRect(left,y-8,width,16);
    ctx.strokeStyle=tint;
    ctx.strokeRect(left,y-8,width,16);
    ctx.fillStyle=tint;
    ctx.fillText(label,left+5,y,width-9);
  }

  drawTimelineMarkers(x,first,last) {
    this.timelineHit=[];
    if (this.drawingVisibility?.events===false || this.drawingVisibility?.trades===false) return;
    const {ctx,colors,frame}=this;
    for (const marker of this.timelineMarkers ?? []) {
      const index=this.indexForTime(marker.time);
      if (index<first || index>last || index>=this.count) continue;
      const cx=x(index), cy=frame.bottom-13;
      if (cx<frame.left+9 || cx>frame.right-9 || this.timelineHit.some(hit=>Math.abs(hit.x-cx)<20)) continue;
      ctx.save();
      ctx.fillStyle=colors.paper;ctx.strokeStyle=colors.signal;ctx.lineWidth=1.4;
      ctx.beginPath();ctx.arc(cx,cy,8,0,2*Math.PI);ctx.fill();ctx.stroke();
      ctx.fillStyle=colors.signal;ctx.font='600 11px system-ui';ctx.textAlign='center';
      ctx.fillText('↯',cx,cy+.5);
      ctx.restore();
      this.timelineHit.push({...marker,x:cx,y:cy});
    }
  }

  hitTarget(index, point, drawingOnly = false) {
    const pane = this.hitPanels.find(p => point.y >= p.top && point.y <= p.bottom);
    if (!pane) return null;
    const candle = this.recording.candles[index];
    const bodyHit = pane.layers.some(l=>l.kind==='footprint' && l.items.length) ? 3 : Math.max(3,pane.cell*.35);
    const baseHit=pane.id==='main' && candle && this.style!=='hidden' &&
      !(this.higherOnly && this.superimpose>0) && Math.abs(point.x-pane.x(index))<=bodyHit &&
      point.y>=pane.y(this.style==='line' ? candle.close : candle.high)-3 &&
      point.y<=pane.y(this.style==='line' ? candle.close : candle.low)+3;
    for (let layerIndex=pane.layers.length-1;layerIndex>=0;layerIndex--) {
      const layer=pane.layers[layerIndex];
      if (drawingOnly && !layer.manualTool) continue;
      if (baseHit && !layer.manualTool && ['rect','heatmap','area'].includes(layer.kind)) continue;
      if (['line','step'].includes(layer.kind)) {
        const center=pane.x(index);
        const neighbor=point.x<center ? index-1 : index+1;
        const current=layer.items.find(item=>item.index===index);
        const other=layer.items.find(item=>item.index===neighbor);
        if (current) {
          const fraction=Math.min(1,Math.abs(point.x-center)/pane.cell);
          const a=pane.y(current.value);
          const b=other ? pane.y(other.value) : a;
          const ordinate=layer.kind==='step' ? (neighbor<index ? b : a) : a+(b-a)*fraction;
          if (Math.abs(point.y-ordinate)<=6) return layer.id;
        }
        continue;
      }
      for (const item of layer.items) {
        if (layer.kind==='figure') {
          if (figureHit(item,point,pane)) return layer.id;
          continue;
        }
        if (layer.manualTool && ['segment','arrowline'].includes(layer.kind)) {
          const line=segmentPixels(item,pane);
          if (!line) continue;
          const [x1,y1,x2,y2]=line;
          const dx=x2-x1,dy=y2-y1;
          const fraction=clamp(((point.x-x1)*dx+(point.y-y1)*dy)/(dx*dx+dy*dy || 1),0,1);
          if (Math.hypot(point.x-x1-fraction*dx,point.y-y1-fraction*dy)<=7 ||
              (item.cross && Math.abs(point.x-pane.x(item.index+(item.xOffset ?? 0)))<=7)) return layer.id;
          continue;
        }
        if (item.index > index || item.endIndex < index) continue;
        if (layer.kind === 'footprint' && item.levels.some(l => Math.abs(point.y - pane.y(l.price)) <= Math.max(4, Math.abs(pane.y(l.price + item.tickSize / 2) - pane.y(l.price))))) return layer.id;
        if (layer.kind === 'vertical' && Math.abs(pane.x(index) - point.x) <= 6) return layer.id;
        const fraction = (index - item.index) / (item.endIndex - item.index || 1);
        const ordinate = ['segment','arrowline'].includes(layer.kind) ? item.value + fraction * (item.toValue - item.value) : item.value;
        const a = pane.y(ordinate);
        const b = ['rect', 'heatmap'].includes(layer.kind) ? pane.y(item.toValue) : a;
        if (point.y >= Math.min(a, b) - 6 && point.y <= Math.max(a, b) + 6) return layer.id;
      }
    }
    return !drawingOnly && baseHit ? 'candles' : null;
  }

  timeLabelRight() {
    const right=this.frame.right;
    return Math.min(right,(this.canvas?.clientWidth ?? right)-(this.timeAxisReserve ?? 0));
  }

  drawCursor(x, y, first, last) {
    const {ctx, colors, frame, hoverPoint: point, hoverIndex: i} = this;
    const bar = this.recording.candles[this.count - 1];
    if (this.priceTag && this.priceArea && this.style !== 'hidden' && bar && first <= this.count - 1 && last >= this.count - 1 && y(bar.close)>=frame.top && y(bar.close)<=this.priceArea.bottom) {
      const py=y(bar.close);
      const tint=bar.close>=bar.open?colors.up:colors.down;
      if (this.lastPriceLine) {
        ctx.setLineDash([2,4]);
        this.line(frame.left,py,frame.axisRight,py,tint);
        ctx.setLineDash([]);
      }
      this.priceLabel(frame.axisRight+2,py,this.priceFormat.format(bar.close),tint);
      if (this.lastPriceSymbol) {
        ctx.font=axisFont;
        const symbol=this.recording.symbol;
        const width=Math.min(frame.width*.3,ctx.measureText(symbol).width+10);
        if (width>20) {
          ctx.fillStyle=tint;ctx.fillRect(frame.axisRight-width-2,py-10,width,20);
          ctx.fillStyle=colors.paper;ctx.fillText(symbol,frame.axisRight-width+3,py,width-9);
        }
      }
    }
    if (!point || i<first || i>last || !(point.touch ? this.touchCursorActive || this.drawingPreview : this.cursorVisible() || this.drawingPreview)) return;
    const pane = this.hitPanels.find(p => p.top <= point.y && p.bottom >= point.y);
    if (!pane) return;
    const snapped = !this.drawingPreview && (this.crosshair === 'snap' || this.cursorOptions.snap);
    const cx = snapped ? x(i) : point.x;
    const cy = snapped && pane.id === 'main' && this.recording.candles[i] ? y(this.recording.candles[i].close) : point.y;
    const color = this.cursorColor || colors.muted;
    ctx.setLineDash([3, 4]);
    this.line(cx, frame.top, cx, frame.bottom, color);
    this.line(frame.left, cy, frame.axisRight, cy, color);
    ctx.setLineDash([]);
    if (this.crosshair==='dot') {
      ctx.fillStyle=color;ctx.beginPath();ctx.arc(cx,cy,3,0,2*Math.PI);ctx.fill();
    }
    const value=pane.fromY(cy);
    if (this.priceTag) this.priceLabel(frame.axisRight + 2, cy, this.priceFormat.format(value), color);
    const label=this.timeText(i);
    ctx.font = axisFont;
    const w = ctx.measureText(label).width + 10;
    this.priceLabel(clamp(cx-w/2,frame.left,Math.max(frame.left,this.timeLabelRight()-w)),frame.bottom+17,label,color);
  }

  drawCandle({open, high, low, close}, center, y, body) {
    const {ctx, colors} = this;
    const color = close >= open ? colors.up : colors.down;
    if (this.style === 'bar' || (this.style === 'candle' && this.showWicks !== false)) this.line(center, y(high), center, y(low), color);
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

  timeText(index, times=this.recording.times) {
    return this.recording?.axisLabels?.[index] ?? axisTime.format(times[index]);
  }

  axes({first, last, x, y, low, high, separate, log, skipPrice}, times, levelLabels) {
    const {ctx, colors} = this;
    const {left, right, axisRight, top, bottom, cell} = this.frame;
    ctx.font = axisFont;
    ctx.fillStyle = colors.muted;
    ctx.textAlign = 'left';
    for (let row=0; !skipPrice && row<=5; row++) {
      const price=log ? high*(low/high)**(row/5) : high-(high-low)*row/5;
      const position = y(price);
      if (this.showGrid !== false) this.line(left, position, axisRight, position, colors.line);
      if (!(separate && row===5) && levelLabels.every(label => Math.abs(label.labelY - position) >= 16)) {
        ctx.fillText(this.priceFormat.format(price),axisRight+5,position,Math.max(1,this.canvas?.clientWidth-axisRight-(this.priceAxis?.gap ?? 3)-5 || 120));
      }
    }
    this.line(axisRight, top, axisRight, bottom, colors.line);
    ctx.textAlign = 'center';
    const step = Math.max(1, Math.ceil(Math.max(120, (this.timeLabelWidth ?? 0) + 12) / cell));
    let previousRight = left - 8;
    for (let index = Math.ceil(first / step) * step; index <= last; index += step) {
      const center = x(index);
      if (center < left || center > right) continue;
      if (this.showGrid !== false) this.line(center, top, center, bottom, colors.line);
      const label=this.timeText(index,times);
      const half = ctx.measureText(label).width / 2;
      if (center-half>=Math.max(left,previousRight+8) && center+half<=this.timeLabelRight()) {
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
    const limit=x>=this.frame.axisRight
      ? Math.max(10,this.canvas.clientWidth-x-(this.priceAxis?.gap ?? 3)) : this.frame.axisRight-x;
    const width=Math.min(ctx.measureText(text).width+10,limit);
    ctx.fillRect(x,y-10,width,20);
    ctx.fillStyle=this.colors.paper;
    ctx.fillText(text,x+5,y,Math.max(1,width-10));
  }
}
