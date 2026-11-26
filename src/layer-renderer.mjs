import {footprintRows} from './footprint.mjs';
import {drawCap,drawFigure} from './figure-renderer.mjs';

const volumeFormat = new Intl.NumberFormat('es-CO', {maximumFractionDigits: 1});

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
  if (['line', 'step', 'area'].includes(kind)) {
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
          ctx.fillRect(left,upper,w,h);
          if (item.outline && item.outlineAlpha > 0) {
            ctx.globalAlpha=opacity*item.outlineAlpha;ctx.strokeStyle=layer.tint ?? item.outline;
            ctx.lineWidth=item.outlineWidth ?? 1;ctx.strokeRect(left,upper,w,h);
          }
          break;
        }
        case 'label': {
          ctx.font = '12px system-ui'; ctx.textAlign = item.align || 'left';
          const tx=cx+(item.xOffsetPx ?? 3), ty=(item.verticalAnchor==='bottom' ? bottom-8 : cy)-(item.yOffsetPx ?? 0);
          const w=ctx.measureText(item.text).width;
          const l=tx-(ctx.textAlign==='center'?w/2:ctx.textAlign==='right'?w:0);
          if (labelBoxes?.some(b=>l<b.right+3 && l+w>b.left-3 && Math.abs(ty-b.y)<13)) break;
          labelBoxes?.push({left:l,right:l+w,y:ty});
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
        case 'footprint': {
          const {levels,step,poc,val,vah}=footprintRows(item,layer);
          const mode=layer.footprintMode ?? 'bidask';
          const amount=({bid,ask})=>mode==='delta' ? ask-bid : ask+bid;
          const peak=levels.reduce((n,row)=>Math.max(n,mode==='bidask'?Math.max(row.bid,row.ask):Math.abs(amount(row))),1);
          ctx.font='500 '+(layer.levelFont ?? 11)+'px system-ui';
          ctx.textAlign='center';
          if (cell>=66 && levels.length && layer.numbers!==false) {
            const highest=levels.at(-1).price;
            const heading=y(highest+step/2)-8;
            if (heading >= top + 5) {
              ctx.fillStyle = colors.muted;
              if (mode==='bidask') {
                ctx.fillText('Bid',cx-cell*.25,heading);
                ctx.fillText('Ask',cx+cell*.25,heading);
              } else ctx.fillText(mode==='delta'?'Delta':'Volume',cx,heading);
            }
          }
          for (const row of levels) {
            const {price,bid,ask}=row;
            const center = y(price);
            if (center < top || center > bottom) continue;
            const height = Math.max(1, Math.abs(y(price+step/2)-y(price-step/2)));
            const rowTop = center - height / 2;
            const buy=layer.tint || colors.up, sell=layer.bidColor || colors.down;
            const columns=mode==='bidask' ? [[-1,bid,sell],[1,ask,buy]] : [[0,amount(row),amount(row)<0?sell:buy]];
            for (const [side,volume,tint] of columns) {
              ctx.globalAlpha = opacity * (.09 + .62 * Math.abs(volume) / peak);
              ctx.fillStyle = tint;
              ctx.fillRect(cx+(side>0?.025:-.47)*cell,rowTop,Math.max(.5,cell*(side===0?.94:.445)), Math.max(1, height - 1));
              if (cell>=(side===0?36:55) && height>=(layer.levelFont ?? 11)+1 && layer.numbers !== false) {
                ctx.globalAlpha = opacity; ctx.fillStyle = colors.ink;
                ctx.fillText(volumeFormat.format(volume), cx + side * cell * .25, center,cell*(side===0?.89:.42));
              }
            }
            if (price === poc && layer.poc !== false) {
              ctx.globalAlpha = opacity; ctx.strokeStyle = layer.pocColor || colors.signal; ctx.lineWidth = 1;
              ctx.strokeRect(cx - cell * .47, rowTop, cell * .94, height);
            }
          }
          ctx.globalAlpha = opacity;
          for (const price of [vah,val]) {
            if (!Number.isFinite(price) || layer.valueArea===false) continue;
            ctx.strokeStyle=layer.valueAreaColor || colors.muted;
            ctx.beginPath();ctx.moveTo(cx-cell*.46,y(price));
            ctx.lineTo(cx-cell*.36,y(price));ctx.stroke();
          }
          break;
        }
      }
    }
  }
  ctx.restore();
}
