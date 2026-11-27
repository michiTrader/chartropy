import {forecastPaths} from './forecast-drawings.mjs';
import {patternLabels} from './drawings.mjs';
import {footprintProfile, volumeProfile, volumeSeries} from './drawing-data.mjs';
import {positionAnchors,positionDefaults,positionEntryWidth,positionProgress,positionSizing,positionTools} from './position-drawing.mjs';

const fib=[0,.236,.382,.5,.618,.786,1];
const mix=(a,b,t)=>a+(b-a)*t;
const interpolate=(a,b,t)=>({x:mix(a.x,b.x,t),y:mix(a.y,b.y,t)});
const line=(a,b,options)=>({points:[a,b],...options});
const rectangle=(a,b,options)=>({points:[a,{x:b.x,y:a.y},b,{x:a.x,y:b.y}],closed:true,...options});
const sample=(fn,count=36)=>Array.from({length:count+1},(_,i)=>fn(i/count));
const quadratic=(a,b,c,t)=>interpolate(interpolate(a,b,t),interpolate(b,c,t),t);
const oval=(a,rx,ry)=>({points:sample(t=>({x:a.x+rx*Math.cos(t*2*Math.PI),y:a.y+ry*Math.sin(t*2*Math.PI)})),closed:true});
const annotation=(anchor,text)=>({points:[anchor],text});
const has=(values,value)=>values.includes(value);

function cyclicLines(tool,a,b,g) {
  const gap=Math.abs(b.x-a.x);
  if (gap<4) return [line(a,b)];
  const intervals=tool==='fib-time' ? [0,1,2,3,5,8,13,21,34,55] :
    Array.from({length:Math.min(150,Math.ceil((g.right-a.x)/gap)+1)},(_,i)=>i);
  return intervals.map(n=>{
    const x=a.x+n*gap;
    if (tool==='time-cycles') return {points:sample(t=>({x:x+gap*t,y:a.y-Math.sin(Math.PI*t)*gap*.25}),18)};
    return line({x,y:g.top},{x,y:g.bottom});
  });
}

const amountFormat=new Intl.NumberFormat('en',{maximumFractionDigits:2});
const pnlFormat=new Intl.NumberFormat('en',{maximumFractionDigits:6,signDisplay:'exceptZero'});
const quantityFormat=new Intl.NumberFormat('en',{maximumSignificantDigits:8});

function positionPaths(item,g,style) {
  const [entry,target,stop,width]=positionAnchors(item.vertices,item.tool);
  if (!width) return [];
  const long=item.tool==='long';
  const x=g.x(entry.index+(entry.xOffset ?? 0));
  const end=Math.max(x+2,g.x(width.index+(width.xOffset ?? 0)));
  if (end<g.left || x>g.right) return [];
  const y=g.y(entry.value), targetY=g.y(target.value), stopY=g.y(stop.value);
  const config={...positionDefaults,...style.position};
  const selected=Boolean(style.id && style.id===g.selectedDrawingId);
  const showZones=selected || style.preview || config.alwaysZones;
  const showStats=!g.hitTesting && !g.selectionMask && config.labels!=='hidden' && (selected || config.alwaysStats) && !style.preview;
  const gain=config.targetColor ?? g.colors.up, loss=config.stopColor ?? g.colors.down;
  const entryColor=style.strokeColor ?? style.color ?? g.colors.muted ?? g.colors.ink;
  const rule=(level,color,width)=>line({x,y:level},{x:end,y:level},{color,alpha:.82,width});
  const paths=[];
  const progress=!g.hitTesting && ((showZones && config.showProgress) || showStats)
    ? positionProgress(item.vertices,item.tool,g.candles,g.cursor) : null;
  if (showZones) {
    const zone=(level,color,fillOpacity)=>rectangle({x,y},{x:end,y:level},{fill:true,fillOpacity,color,stroke:false});
    const profitFill=config.targetOpacity ?? style.fillOpacity ?? .18;
    const lossFill=config.stopOpacity ?? style.fillOpacity ?? .18;
    paths.push(zone(targetY,gain,profitFill),zone(stopY,loss,lossFill));
    if (config.showProgress && progress) {
      for (const [value,index,color,opacity] of [[progress.best,progress.bestIndex,gain,profitFill],
        [progress.worst,progress.worstIndex,loss,lossFill]]) {
        if (value===entry.value) continue;
        const level=g.y(value);
        paths.push(zone(level,color,Math.min(.72,opacity+.14)),
          line({x,y},{x:g.x(index),y:level},{color,dash:[5,4],width:1.2,endCap:'arrow'}));
      }
    }
    paths.push(rule(targetY,gain,.75),rule(stopY,loss,.75));
  }
  paths.push(rule(y,entryColor,style.width ?? positionEntryWidth));
  if (selected && config.priceLabels && !g.hitTesting && !style.preview) {
    g.positionPriceLabels?.push({y,value:entry.value,color:g.colors.signal},
      {y:targetY,value:target.value,color:gain},{y:stopY,value:stop.value,color:loss});
  }
  if (!showStats) return paths;
  if (selected) for (const [handleX,handleY] of [[x,y],[x,targetY],[x,stopY],[end,y]]) {
    g.positionLabelBoxes?.push({left:handleX-8,right:handleX+8,top:handleY-8,bottom:handleY+8});
  }
  const sizing=positionSizing(entry.value,target.value,stop.value,config);
  const price=value=>g.priceFormat?.format(value) ?? quantityFormat.format(value);
  const cash=value=>amountFormat.format(value);
  const currency=value=>value+(config.currency ? ' '+config.currency : '');
  const signed=value=>pnlFormat.format(value);
  const percent=distance=>entry.value ? cash(distance/Math.abs(entry.value)*100)+'%' : '';
  const ticks=distance=>g.tickSize ? amountFormat.format(Math.round(distance/g.tickSize))+' ticks' : '';
  const detailed=config.labels==='details';
  const includes=key=>config.stats?.[key]!==false;
  const join=values=>values.filter(Boolean).join(' · ');
  const levelDetails=(distance,balance,pnl)=>detailed && join([
    includes('distance') && price(distance),includes('percent') && percent(distance),includes('ticks') && ticks(distance),
    includes('amount') && 'Saldo '+currency(cash(balance)),includes('pnl') && currency(signed(pnl))]);
  const mark=progress?.lastPrice;
  const pnl=mark==null ? null : (long ? mark-entry.value : entry.value-mark)*sizing.exposure;
  const status=progress?.outcome==='ambiguous' ? 'TP / SL en la misma vela' : join([
    progress?.outcome==='target' ? 'TP' : progress?.outcome==='stop' ? 'SL' : 'Abierta',
    includes('pnl') && 'P&L '+currency(signed(pnl ?? 0))]);
  const precision=config.quantityPrecision;
  const qty=precision==='auto' ? quantityFormat.format(sizing.quantity) : sizing.quantity.toFixed(precision);
  const center=Math.max(x,g.left)+(Math.min(end,g.right)-Math.max(x,g.left))/2;
  const badge=(level,caption,detail,color,placement)=>({points:[{x:center,y:level}],text:detail ? caption+'\n'+detail : caption,color,
    positionBadge:true,placement,textColor:config.textColor ?? g.colors.ink,textSize:config.labelSize});
  paths.push(badge(y,join([(long?'Long':'Short')+'  '+price(entry.value),includes('ratio') && 'R:R '+(sizing.ratio===null ? '—' : cash(sizing.ratio))]),
      detailed && join([status,includes('quantity') && 'Qty '+qty]),pnl<0 ? loss : gain,'above'),
    badge(targetY,'TP  '+price(target.value),levelDetails(sizing.reward,sizing.targetAmount,sizing.reward*sizing.exposure),gain,long?'above':'below'),
    badge(stopY,'SL  '+price(stop.value),levelDetails(sizing.risk,sizing.stopAmount,-sizing.risk*sizing.exposure),loss,long?'below':'above'));
  return paths;
}

function measurePaths(tool,a,b,item,g) {
  const [from,to]=item.vertices;
  const price=to.value-from.value;
  const delta=g.priceFormat?.format(price) ?? price.toFixed(4);
  const percent=from.value ? ' ('+(100*price/Math.abs(from.value)).toFixed(2)+'%)' : '';
  const bars=Math.abs(to.index-from.index);
  const duration=Math.abs(to.time-from.time)/60000;
  const elapsed=duration>=1440 ? (duration/1440).toFixed(1)+' d' : duration+' min';
  if (tool==='date-range') return [line(a,{x:b.x,y:a.y}),
    line({x:a.x,y:a.y-6},{x:a.x,y:a.y+6}),line({x:b.x,y:a.y-6},{x:b.x,y:a.y+6}),
    annotation(a,bars+' barras · '+elapsed)];
  if (tool==='price-range') return [line(a,{x:a.x,y:b.y}),
    line({x:a.x-6,y:a.y},{x:a.x+6,y:a.y}),line({x:a.x-6,y:b.y},{x:a.x+6,y:b.y}),
    annotation(a,'Δ '+delta+percent)];
  return [rectangle(a,b,{fill:true}),annotation({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y)},
    'Δ '+delta+percent+' · '+bars+' barras · '+elapsed)];
}

const calculationCache=new WeakMap();
function dataPaths(tool,item,g) {
  if (!g.candles?.length) return [];
  const first=item.index;
  const last=tool==='volume-fixed' ? Math.min(item.endIndex,g.cursor) : g.cursor;
  const rows=g.profileRows ?? 24;
  const previous=calculationCache.get(item.vertices);
  let {values, approximate}=previous ?? {};
  if (!previous || previous.candles!==g.candles || previous.last!==last || previous.rows!==rows ||
      previous.footprints!==g.footprints || (g.footprints && previous.cursor!==g.cursor)) {
    const footprint=tool==='avwap' ? null : footprintProfile(g.footprints,first,last,g.cursor);
    approximate=tool!=='avwap' && footprint===null;
    values=tool==='avwap' ? volumeSeries(g.candles,first,last) :
      footprint ?? volumeProfile(g.candles,first,last,rows);
    calculationCache.set(item.vertices,{candles:g.candles,footprints:g.footprints,cursor:g.cursor,last,rows,values,approximate});
  }
  if (tool==='avwap') return [{points:values.filter(p=>p.index>=g.first-1 && p.index<=g.last+1)
    .map(p=>({x:g.x(p.index),y:g.y(p.value)}))}];
  const peak=Math.max(0,...values.map(p=>p.volume));
  if (!peak) return [];
  const edge=Math.min(g.right,g.x(last)+g.cell/2);
  const maxWidth=Math.max(8,Math.min(130,Math.abs(edge-g.x(first))*.45));
  const bars=values.filter(p=>p.volume).map(p=>rectangle({x:edge-maxWidth*p.volume/peak,y:g.y(p.low)},
    {x:edge,y:g.y(p.high)},{fill:true,fillOpacity:.45}));
  if (approximate) bars.push(annotation({x:edge-maxWidth,y:g.top+23},'≈ OHLCV'));
  return bars;
}

export function figurePaths(item, geometry, style={}) {
  const g=geometry;
  if (positionTools.has(item.tool)) return positionPaths(item,g,style);
  const points=item.vertices.map(vertex=>({
    x:g.x(vertex.index+(vertex.xOffset ?? 0)),y:g.y(vertex.value)
  }));
  const [a,b,c,d]=points;
  const tool=item.tool;
  if (!a) return [];
  if (has(['avwap','volume-fixed','volume-anchor'],tool)) return dataPaths(tool,item,g);
  if (has(['note','price-note','pin','flag','emoji','icon','sticker','annotation-table','callout','comment','price-label','signal'],tool)) {
    const price=g.priceFormat?.format(item.value) ?? item.value;
    const text={
      note:item.text,'price-note':price+' · '+item.text,pin:'●',flag:'⚑',
      emoji:item.text,icon:item.text,sticker:item.text,'annotation-table':item.text,
      callout:item.text,comment:item.text,'price-label':price,signal:'✧'
    }[tool];
    return [{...annotation(a,text),badge:!has(['pin','flag'],tool),table:tool==='annotation-table'}];
  }
  if (tool==='marker-up' || tool==='marker-down') return [annotation(a,tool==='marker-up'?'▲':'▼')];
  if (!b) return [annotation(a,'·')];
  const forecast=forecastPaths(tool,points,item,g);
  if(forecast) return forecast;
  if (tool==='image') return [rectangle(a,b,{image:item.text})];
  if (has(['circle','ellipse','fib-circle'],tool)) {
    const rx=tool==='ellipse' ? Math.abs(b.x-a.x) : Math.hypot(b.x-a.x,b.y-a.y);
    const ry=tool==='ellipse' ? Math.abs(b.y-a.y) : rx;
    return tool==='fib-circle' ? fib.slice(1).map(r=>oval(a,rx*r,ry*r)) : [{...oval(a,rx,ry),fill:Boolean(style.fillColor)}];
  }
  if (tool==='polygon' || tool==='triangle') return [{points,closed:points.length>2,fill:true}];
  if (has(['brush','highlighter'],tool)) return [{points,width:tool==='highlighter'?16:2,alpha:tool==='highlighter'?.28:1}];
  if (has(['fib-time','cyclic','time-cycles'],tool)) return cyclicLines(tool,a,b,g);
  if (tool==='fib-fan') return fib.slice(1).map(r=>line(a,{x:b.x,y:mix(a.y,b.y,r)}));
  if (tool==='gann-fan') return [.125,.25,.5,1,2,4,8].map(r=>line(a,{x:b.x,y:a.y+(b.y-a.y)*r}));
  if (tool==='gann-grid') return [rectangle(a,b),...[.25,.5,.75].flatMap(r=>[
    line({x:mix(a.x,b.x,r),y:a.y},{x:mix(a.x,b.x,r),y:b.y}),
    line({x:a.x,y:mix(a.y,b.y,r)},{x:b.x,y:mix(a.y,b.y,r)})
  ]),line(a,b),line({x:a.x,y:b.y},{x:b.x,y:a.y})];
  if (has(['measure','price-range','date-range'],tool)) return measurePaths(tool,a,b,item,g);
  if (patternLabels[tool]) {
    const labels=patternLabels[tool].split(' ');
    const indexes=tool==='head-shoulders' ? [1,2,3] : labels.map((_,i)=>i);
    return [{points},...indexes.filter(i=>points[i]).map((i,j)=>annotation(points[i],labels[j]))];
  }
  if (!c) return [{points}];
  if (has(['arc','curve','double-curve'],tool)) {
    if (tool==='double-curve' && d) return [{points:sample(t=>interpolate(quadratic(a,b,c,t),quadratic(b,c,d,t),t))}];
    if (tool==='arc') {
      const ax=b.x-a.x,ay=b.y-a.y,bx=c.x-a.x,by=c.y-a.y;
      const determinant=2*(ax*by-ay*bx);
      if (Math.abs(determinant)<.01) return [{points}];
      const center={x:a.x+((ax*ax+ay*ay)*by-(bx*bx+by*by)*ay)/determinant,
        y:a.y+(ax*(bx*bx+by*by)-bx*(ax*ax+ay*ay))/determinant};
      const start=Math.atan2(a.y-center.y,a.x-center.x);
      const tau=2*Math.PI;
      const offset=p=>(Math.atan2(p.y-center.y,p.x-center.x)-start+tau)%tau;
      const end=offset(c),span=offset(b)<=end ? end : end-tau;
      const r=Math.hypot(a.x-center.x,a.y-center.y);
      return [{points:sample(t=>({x:center.x+r*Math.cos(start+t*span),y:center.y+r*Math.sin(start+t*span)}))}];
    }
    return [{points:sample(t=>quadratic(a,{x:2*b.x-(a.x+c.x)/2,y:2*b.y-(a.y+c.y)/2},c,t))}];
  }
  if (tool==='fib-extension') {
    const [from,to,base]=item.vertices;
    return [.382,.5,.618,1,1.272,1.618,2.618].map(r=>{
      const y=g.y(base.value+(to.value-from.value)*r);
      return line({x:c.x,y},{x:g.right,y},{text:r.toFixed(3)});
    });
  }
  const dy=c.y-a.y;
  if (tool==='fib-channel') return fib.map(r=>line({x:a.x,y:a.y+dy*r},{x:b.x,y:b.y+dy*r}));
  if (tool==='disjoint' && d) return [{points:[a,b,d,c],closed:true,fill:true}];
  if (tool==='flat-channel') return [{points:[a,b,{x:b.x,y:c.y},{x:a.x,y:c.y}],closed:true,fill:true}];
  if (tool==='parallel') return [{points:[a,b,{x:b.x,y:b.y+dy},{x:a.x,y:a.y+dy}],closed:true,fill:true}];
  if (tool==='rotated') {
    const vx=b.x-a.x,vy=b.y-a.y;
    const normal=((c.x-a.x)*-vy+(c.y-a.y)*vx)/(vx*vx+vy*vy || 1);
    return [{points:[a,b,{x:b.x-vy*normal,y:b.y+vx*normal},{x:a.x-vy*normal,y:a.y+vx*normal}],closed:true,fill:true}];
  }
  return [{points}];
}

function drawText(ctx,path,geometry) {
  const {text,points,badge,table}=path;
  const anchor=points[0];
  const lines=text.split(table ? /[\n]/ : /\r?\n/).slice(0,8);
  ctx.font='12px system-ui';
  ctx.textAlign='left';
  const values=lines.map(line=>table?line.split('|').slice(0,5).map(s=>s.trim()).join('   │   '):line);
  const width=Math.min(geometry.right-geometry.left-12,Math.max(15,...values.map(line=>ctx.measureText(line).width))+12);
  const x=Math.max(geometry.left,Math.min(anchor.x+5,geometry.right-width));
  const y=Math.max(geometry.top+4,anchor.y-10);
  const tint=ctx.fillStyle;
  if (badge) {
    ctx.fillStyle=geometry.colors.paper;
    ctx.fillRect(x,y-5,width,values.length*17+5);
    ctx.strokeRect(x,y-5,width,values.length*17+5);
  }
  ctx.fillStyle=tint;
  for (let i=0;i<values.length;i++) ctx.fillText(values[i],x+(badge?6:0),y+5+i*17,Math.max(1,width-12));
}

function drawPositionBadge(ctx,path,g) {
  const [{x,y}]=path.points;
  if (y<g.top || y>g.bottom) return;
  const maxWidth=g.right-g.left-8;
  if (maxWidth<20) return;
  ctx.font=path.textSize+'px system-ui';
  const rows=[];
  for (const line of path.text.split('\n')) {
    let row='';
    for (const part of line.split(' · ')) {
      const joined=row ? row+' · '+part : part;
      if (row && ctx.measureText(joined).width>maxWidth-14) {
        rows.push(row);
        row=part;
      } else row=joined;
    }
    rows.push(row);
  }
  const rowHeight=path.textSize+4;
  const height=rows.length*rowHeight+8;
  const width=Math.min(maxWidth,Math.max(...rows.map(row=>ctx.measureText(row).width))+14);
  const left=Math.max(g.left+4,Math.min(x-width/2,g.right-width-4));
  const above=y-height-5, below=y+5;
  const desired=path.placement==='above' ? above : below;
  const boxes=g.positionLabelBoxes ?? [];
  const occupied=boxes.filter(box=>left<box.right && left+width>box.left);
  const candidates=[above,below,...occupied.flatMap(box=>[box.top-height-4,box.bottom+4])];
  const top=candidates.map(candidate=>Math.max(g.top+2,Math.min(candidate,g.bottom-height-2)))
    .sort((a,b)=>Math.abs(a-desired)-Math.abs(b-desired))
    .find(candidate=>occupied.every(box=>candidate>=box.bottom+3 || candidate+height<=box.top-3));
  if (top===undefined || top+height>g.bottom) return;
  boxes.push({left,right:left+width,top,bottom:top+height});
  ctx.fillStyle=g.colors.paper;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(left,top,width,height,3);
  else ctx.rect(left,top,width,height);
  ctx.fill();
  ctx.save();
  ctx.globalAlpha*=.22;
  ctx.fillStyle=path.color;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle=path.textColor;
  ctx.textAlign='center';
  ctx.textBaseline='middle';
  rows.forEach((row,i)=>ctx.fillText(row,left+width/2,top+4+(i+.5)*rowHeight,width-14));
}

export function drawCap(ctx,point,towards,cap) {
  if (cap==='circle') {
    ctx.beginPath();ctx.arc(point.x,point.y,3,0,2*Math.PI);ctx.stroke();
  } else if (cap==='arrow') {
    const direction=Math.atan2(towards.y-point.y,towards.x-point.x);
    ctx.beginPath();
    ctx.moveTo(point.x+9*Math.cos(direction-.45),point.y+9*Math.sin(direction-.45));
    ctx.lineTo(point.x,point.y);
    ctx.lineTo(point.x+9*Math.cos(direction+.45),point.y+9*Math.sin(direction+.45));
    ctx.stroke();
  }
}

const imageCache=new Map();
function drawImage(ctx,path,invalidate) {
  if (typeof Image==='undefined' || typeof path.image!=='string' ||
      !/^data:image\/(png|jpeg|webp);base64,/.test(path.image) || path.image.length>490000) return;
  let image=imageCache.get(path.image);
  if (!image) {
    if (imageCache.size>=16) imageCache.delete(imageCache.keys().next().value);
    image=new Image();
    image.onload=invalidate;
    imageCache.set(path.image,image);
    image.src=path.image;
  }
  if (!image.complete || !image.naturalWidth) return;
  const [a,,b]=path.points;
  ctx.drawImage(image,Math.min(a.x,b.x),Math.min(a.y,b.y),Math.abs(a.x-b.x),Math.abs(a.y-b.y));
}

export function drawFigure(ctx,item,geometry,style) {
  const paths=figurePaths(item,geometry,style);
  const position=positionTools.has(item.tool);
  for (const path of paths) {
    if (!path.points.length || path.points.some(p=>!Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const alpha=ctx.globalAlpha*(path.alpha ?? 1);
    ctx.save();
    ctx.globalAlpha=alpha;
    if (path.color) ctx.strokeStyle=ctx.fillStyle=path.color;
    if (!position && style.strokeColor) ctx.strokeStyle=style.strokeColor;
    if (path.width) ctx.lineWidth=path.width;
    if (path.dash) ctx.setLineDash(path.dash);
    ctx.beginPath();
    path.points.forEach((p,i)=>i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y));
    if (path.closed) ctx.closePath();
    if (path.fill) {
      if (!position && style.fillColor) ctx.fillStyle=style.fillColor;
      ctx.globalAlpha=alpha*(path.stroke===false ? path.fillOpacity : style.fillOpacity ?? path.fillOpacity ?? .14);
      ctx.fill();
      ctx.globalAlpha=alpha;
    }
    if (path.image) drawImage(ctx,path,geometry.invalidate);
    if (path.points.length>1 && path.stroke!==false) {
      ctx.stroke();
      if (path.endCap) {
        ctx.setLineDash([]);
        drawCap(ctx,path.points.at(-1),path.points.at(-2),path.endCap);
      }
      if (!path.closed && paths.length===1) {
        drawCap(ctx,path.points[0],path.points[1],style.startCap);
        drawCap(ctx,path.points.at(-1),path.points.at(-2),style.endCap);
      }
    }
    if (path.positionBadge) drawPositionBadge(ctx,path,geometry);
    else if (path.text) drawText(ctx,path,geometry);
    ctx.restore();
  }
}

export function figureHit(item,point,geometry,style) {
  const g=positionTools.has(item.tool) ? {...geometry,hitTesting:true} : geometry;
  return figurePaths(item,g,style).some(path=>{
    const vertices=path.closed ? [...path.points,path.points[0]] : path.points;
    if (!vertices.length) return false;
    if (vertices.length===1) return Math.hypot(point.x-vertices[0].x,point.y-vertices[0].y)<=24;
    if (path.closed && (path.fill || path.image)) {
      let inside=false;
      for (let i=1;i<vertices.length;i++) {
        const a=vertices[i-1], b=vertices[i];
        if ((a.y>point.y)!==(b.y>point.y) && point.x<(b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x) inside=!inside;
      }
      if (inside) return true;
    }
    return vertices.slice(1).some((b,i)=>{
      const a=vertices[i],dx=b.x-a.x,dy=b.y-a.y;
      const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
      return Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy)<=9;
    });
  });
}
