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

function drawFootprint(ctx, item, layer, {y,cell,top,bottom,colors}, cx) {
  const {levels,step,poc,val,vah,total}=footprintRows(item,layer);
  if (!levels.length || cell<3) return;
  const mode=layer.footprintMode ?? 'bidask';
  const profile=layer.footprintLayout ?? 'profile';
  const opacity=layer.opacity ?? 1;
  const size=layer.levelFont ?? 11;
  const bidColor=layer.bidColor || colors.down;
  const askColor=layer.tint || colors.up;
  const gutter=Math.min(cell*.33,layer.numberGap ?? 16);
  const half=(cell-gutter-4)/2;
  const amount=({bid,ask})=>mode==='delta' ? ask-bid : ask+bid;
  const peak=levels.reduce((n,row)=>Math.max(n,mode==='bidask'?Math.max(row.bid,row.ask):Math.abs(amount(row))),1);
  const print=volume=>layer.numberFormat==='full' ? Number(volume.toFixed(2)).toLocaleString() : volumeFormat.format(volume);
  const left=cx-cell/2+2,right=cx+cell/2-2;
  ctx.font='500 '+size+'px system-ui';
  const single=mode!=='bidask';
  for (const row of levels) {
    const center=y(row.price), rowTop=y(row.price+step/2), rowBottom=y(row.price-step/2);
    if (rowBottom<top || rowTop>bottom) continue;
    const height=Math.max(1,rowBottom-rowTop-1);
    const isPOC=row.price===poc && layer.poc!==false;
    const columns=single ? [[0,amount(row),amount(row)<0?bidColor:askColor]]
      : [[-1,row.bid,bidColor],[1,row.ask,askColor]];
    for (const [side,volume,tint] of columns) {
      const capacity=Math.max(1,single ? right-left : half);
      const anchor=side<0 ? cx-gutter/2 : side>0 ? cx+gutter/2 : left;
      const ratio=Math.abs(volume)/peak;
      const band=profile==='profile' ? capacity*ratio : capacity;
      if (profile!=='numbers' && band>0) {
        ctx.globalAlpha=opacity*(profile==='profile'?.25+.68*Math.sqrt(ratio):.10+.72*ratio);
        ctx.fillStyle=tint;
        ctx.fillRect(side<0?anchor-band:anchor,rowTop,band,height);
      }
      if (layer.numbers===false || height<size+1 || capacity<28) continue;
      ctx.globalAlpha=opacity;
      ctx.fillStyle=layer.numberColor || colors.ink;
      ctx.textAlign=side<0?'right':side>0?'left':'center';
      ctx.fillText(print(volume),side===0 ? cx : anchor+side*3,center,capacity-4);
    }
    if (isPOC) {
      ctx.globalAlpha=opacity;
      ctx.lineWidth=1.3;
      ctx.strokeStyle=layer.pocColor || colors.signal;
      ctx.strokeRect(left,rowTop,right-left,height);
    }
  }
  ctx.globalAlpha=opacity;
  if (layer.valueArea!==false) {
    ctx.strokeStyle=layer.valueAreaColor || colors.muted;
    ctx.lineWidth=1;
    ctx.setLineDash([3,3]);
    for (const price of [vah,val]) if (Number.isFinite(price)) {
      ctx.beginPath();ctx.moveTo(left,y(price));ctx.lineTo(right,y(price));ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  const summary=y(levels[0].price-step/2)+size;
  if (layer.columnTotals!==false && cell>=96 && summary<bottom-size && summary>top) {
    const delta=item.levels.reduce((sum,row)=>sum+row.ask-row.bid,0);
    ctx.textAlign='center';
    ctx.fillStyle=colors.paper;
    ctx.fillRect(left,summary-7,right-left,size+5);
    ctx.fillStyle=delta<0?bidColor:askColor;
    ctx.fillText('Δ '+print(delta)+'  ·  Σ '+print(total),cx,summary,right-left-4);
  }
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
        case 'footprint':
          drawFootprint(ctx,item,layer,geometry,cx);
          break;
      }
    }
  }
  ctx.restore();
}
