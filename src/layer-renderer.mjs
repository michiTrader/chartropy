import {drawFootprint} from './footprint-renderer.mjs';
import {drawCap,drawFigure} from './figure-renderer.mjs';

export function layerBounds(layers) {
  let low = Infinity;
  let high = -Infinity;
  const include = value => {
    if (!Number.isFinite(value)) return;
    low = Math.min(low, value);
    high = Math.max(high, value);
  };
  for (const {kind, items, baseline, autoscale} of layers) {
    if (!items.length || autoscale === false) continue;
    if (kind === 'histogram' || kind === 'area') include(baseline);
    for (const item of items) {
      include(item.value);
      include(item.toValue);
      for (const level of item.levels ?? []) {
        include(level.price - item.tickSize / 2);
        include(level.price + item.tickSize / 2);
      }
    }
  }
  return [low, high];
}

export function segmentPixels(item, {x,y,cursor,left,right}) {
  const end = Math.min(item.endIndex,cursor);
  const fraction = item.endIndex===item.index ? 1 : (end-item.index)/(item.endIndex-item.index);
  const ax=x(item.index+(item.xOffset ?? 0));
  const ay=y(item.value);
  const bx=x(end+(end===item.endIndex ? item.endOffset ?? 0 : 0));
  const by=y(item.value+(item.toValue-item.value)*fraction);
  if (!item.extend || (ax===bx && ay!==by)) return [ax,ay,bx,by];
  const start=item.extend==='both' || item.extend==='backward' ? left : ax;
  const finish=item.extend==='both' || item.extend==='forward' ? right : bx;
  if (start>finish) return null;
  const slope=ax===bx ? 0 : (by-ay)/(bx-ax);
  return [start,ay+(start-ax)*slope,finish,ay+(finish-ax)*slope];
}

function drawBadgeLabel(ctx, item, geometry, layerId, cx, cy) {
  const {candles, first, last, cursor, x, y, cell, top, bottom, left, right, labelBoxes} = geometry;
  ctx.font = '600 10px system-ui';
  ctx.textAlign = 'center';
  const text = ctx.measureText(item.text);
  const width = Math.max(15, Math.ceil(text.width) + 8);
  const height = 15;
  if (right - left < width) return;
  const center = Math.max(left + width / 2, Math.min(right - width / 2, cx + (item.xOffsetPx ?? 0)));
  const x1 = center - width / 2;
  const x2 = center + width / 2;
  let centerY = (item.verticalAnchor === 'bottom' ? bottom - height / 2 - 2 : cy) - (item.yOffsetPx ?? 0);
  if (candles?.[item.index] && (item.verticalAnchor === 'barHigh' || item.verticalAnchor === 'barLow')) {
    let high = candles[item.index].high, low = candles[item.index].low;
    if (cell > 0 && Number.isFinite(first) && Number.isFinite(last)) {
      const reach = Math.ceil((width + Math.abs(center - cx)) / cell);
      for (let index = Math.max(first, item.index - reach); index <= Math.min(last, cursor, item.index + reach); index++) {
        if (!candles[index] || Math.abs(x(index) - center) > width / 2 + cell * .35) continue;
        high = Math.max(high, candles[index].high);
        low = Math.min(low, candles[index].low);
      }
    }
    const gap = Math.max(0, item.yOffsetPx ?? 5) + height / 2;
    centerY = item.verticalAnchor === 'barHigh' ? y(high) - gap : y(low) + gap;
  }
  const y1 = centerY - height / 2;
  const y2 = centerY + height / 2;
  if (y1 < top || y2 > bottom ||
      labelBoxes?.some(box => x1 < box.right + 3 && x2 > box.left - 3 &&
        y1 < (box.bottom ?? box.y + 6) + 2 && y2 > (box.top ?? box.y - 7) - 2)) return;
  labelBoxes?.push({left:x1, right:x2, top:y1, bottom:y2, y:centerY, layer:layerId, item});
  const ink = ctx.fillStyle;
  ctx.fillStyle = item.backgroundColor;
  ctx.beginPath();
  ctx.roundRect(x1, y1, width, height, 4);
  ctx.fill();
  ctx.fillStyle = ink;
  const textX = center + (text.actualBoundingBoxLeft - text.actualBoundingBoxRight) / 2;
  const baseline = centerY + (text.actualBoundingBoxAscent - text.actualBoundingBoxDescent) / 2;
  ctx.fillText(item.text, textX, baseline);
}

export function drawLayer(ctx, layer, geometry) {
  const {x, y, cell, cursor, colors, top, bottom, left, right, labelBoxes}=geometry;
  const {items, kind, opacity, baseline} = layer;
  if (!items.length) return;
  // Keep liquidity colormaps intact. Map the producer's directional palette to the chart theme.
  const themeColor = tint => {
    if (!colors.neutralIndicators || kind === 'heatmap' || typeof tint !== 'string') return tint;
    switch (tint.toLowerCase()) {
      case '#0ecb81': case '#26a69a': case '#00c853': return colors.up;
      case '#f6465d': case '#ef5350': case '#ff1744': return colors.down;
      default: return tint;
    }
  };
  const color = layer.tint ?? themeColor(layer.color) ?? colors.signal;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.lineWidth = layer.width || 1.4;
  ctx.setLineDash(layer.dash === 'dashed' ? [5, 4] : layer.dash === 'dotted' ? [2, 3] : []);
  ctx.fillStyle = ctx.strokeStyle = color;
  if (kind==='band') {
    ctx.beginPath();
    for (const item of items) ctx.lineTo(x(item.index),y(item.value));
    for (let i=items.length-1;i>=0;i--) ctx.lineTo(x(items[i].index),y(items[i].toValue));
    ctx.closePath();
    ctx.fill();
  } else if (['line', 'step', 'area'].includes(kind)) {
    let group = [];
    const flush = () => {
      if (!group.length) return;
      ctx.beginPath();
      ctx.moveTo(x(group[0].index), y(group[0].value));
      for (const [index, item] of group.entries()) {
        if (index && kind === 'step') ctx.lineTo(x(item.index), y(group[index - 1].value));
        ctx.lineTo(x(item.index), y(item.value));
      }
      if (kind === 'area') {
        ctx.lineTo(x(group.at(-1).index), y(baseline));
        ctx.lineTo(x(group[0].index), y(baseline));
        ctx.closePath();
        ctx.fill();
      } else ctx.stroke();
      group = [];
    };
    for (const item of items) {
      if (item.index > (group.at(-1)?.index ?? item.index) + 1) flush();
      group.push(item);
    }
    flush();
  } else {
    for (const item of items) {
      ctx.fillStyle = ctx.strokeStyle = layer.tint ?? themeColor(item.color) ?? color;
      if (layer.strokeColor) ctx.strokeStyle=layer.strokeColor;
      ctx.globalAlpha = opacity * (item.alpha ?? 1);
      const cx = x(item.index + (item.xOffset ?? 0));
      const cy = y(item.value);
      switch (kind) {
        case 'figure': drawFigure(ctx,item,geometry,layer); break;
        case 'histogram': {
          const base = y(baseline);
          ctx.fillRect(cx - cell * .35, Math.min(cy, base), cell * .7, Math.max(1, Math.abs(cy - base)));
          break;
        }
        case 'vertical':
          ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx, bottom); ctx.stroke();
          break;
        case 'arrowline':
        case 'segment': {
          const line=segmentPixels(item,{x,y,cursor,left,right});
          if (!line) break;
          const [sx,sy,ex,ey]=line;
          ctx.beginPath();ctx.moveTo(sx,sy);ctx.lineTo(ex,ey);ctx.stroke();
          if (item.cross) {
            ctx.beginPath();ctx.moveTo(cx,top);ctx.lineTo(cx,bottom);ctx.stroke();
          }
          if (item.note || item.angle) {
            const text=item.angle ? Math.round(Math.atan2(sy-ey,ex-sx)*180/Math.PI)+'°' : item.note;
            ctx.textAlign='left';ctx.font='11px system-ui';
            ctx.fillText(text,(sx+ex)/2+4,(sy+ey)/2-9);
          }
          const start={x:sx,y:sy},finish={x:ex,y:ey};
          const from=item.reverse ? finish : start;
          const to=item.reverse ? start : finish;
          if (item.startCapAllowed!==false) drawCap(ctx,from,to,layer.startCap);
          if (item.endCapAllowed!==false) drawCap(ctx,to,from,layer.endCap);
          if (kind === 'arrowline' && (!layer.endCap || layer.endCap==='none')) {
            const reverse = item.reverse === true;
            const angle = Math.atan2(ey - cy, ex - cx) + (reverse ? Math.PI : 0);
            const tx = reverse ? cx : ex, ty = reverse ? cy : ey;
            ctx.beginPath(); ctx.moveTo(tx - 9 * Math.cos(angle - .45), ty - 9 * Math.sin(angle - .45));
            ctx.lineTo(tx, ty); ctx.lineTo(tx - 9 * Math.cos(angle + .45), ty - 9 * Math.sin(angle + .45)); ctx.stroke();
          }
          break;
        }
        case 'rect':
        case 'heatmap': {
          const end = x(Math.min(item.endIndex, cursor));
          const other = y(item.toValue);
          const left = item.xOffset == null ? cx - cell / 2 : cx;
          const right = end + cell * (item.endOffset ?? .5);
          const upper = Math.max(top,Math.min(cy,other)), lower=Math.min(bottom,Math.max(cy,other));
          if (lower < upper) break;
          const w=Math.max(.5,right-left), h=Math.max(1,lower-upper);
          if (layer.manualTool==='rect') {
            ctx.globalAlpha*=layer.fillOpacity ?? 1;
            ctx.fillStyle=layer.fillColor ?? ctx.fillStyle;
            ctx.fillRect(left,upper,w,h);
            ctx.globalAlpha=opacity*(item.alpha ?? 1);
            ctx.strokeRect(left,Math.min(cy,other),w,Math.max(1,Math.abs(cy-other)));
            break;
          }
          ctx.fillRect(left,upper,w,h);
          if (item.outline && item.outlineAlpha > 0) {
            ctx.globalAlpha=opacity*item.outlineAlpha;ctx.strokeStyle=layer.tint ?? item.outline;
            ctx.lineWidth=item.outlineWidth ?? 1;ctx.strokeRect(left,upper,w,h);
          }
          break;
        }
        case 'label': {
          if (geometry.visibleLabels && !geometry.visibleLabels.has(item)) break;
          if (item.backgroundColor) {
            drawBadgeLabel(ctx, item, geometry, layer.id, cx, cy);
            break;
          }
          ctx.font = '12px system-ui'; ctx.textAlign = item.align || 'left';
          const tx=cx+(item.xOffsetPx ?? 3), ty=(item.verticalAnchor==='bottom' ? bottom-8 : cy)-(item.yOffsetPx ?? 0);
          const w=ctx.measureText(item.text).width;
          const l=tx-(ctx.textAlign==='center'?w/2:ctx.textAlign==='right'?w:0);
          if (labelBoxes?.some(b=>l<b.right+3 && l+w>b.left-3 && Math.abs(ty-b.y)<13)) break;
          labelBoxes?.push({left:l,right:l+w,y:ty,layer:layer.id,item});
          ctx.fillText(item.text,tx,ty);
          break;
        }
        case 'scatter':
        case 'arrow':
          ctx.beginPath();
          if (kind === 'scatter') {
            const radius = (layer.pointSize ?? item.size ?? 6) / 2;
            if (item.marker === 'square') ctx.rect(cx - radius, cy - radius, 2 * radius, 2 * radius);
            else if (['triangle','inverted_triangle','diamond'].includes(item.marker)) {
              const sign = item.marker === 'inverted_triangle' ? -1 : 1;
              ctx.moveTo(cx, cy - sign * radius); ctx.lineTo(cx + radius, cy + (item.marker === 'diamond' ? 0 : sign * radius));
              if (item.marker === 'diamond') ctx.lineTo(cx, cy + radius);
              ctx.lineTo(cx - radius, cy + (item.marker === 'diamond' ? 0 : sign * radius)); ctx.closePath();
            } else ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
          }
          else { ctx.moveTo(cx, cy - 5); ctx.lineTo(cx - 4, cy + 4); ctx.lineTo(cx + 4, cy + 4); }
          if (item.hollow) ctx.stroke(); else ctx.fill();
          break;
        case 'footprint':
          drawFootprint(ctx,item,layer,geometry,cx);
          break;
      }
    }
  }
  ctx.restore();
}
