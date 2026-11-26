import {forecastPaths} from './forecast-drawings.mjs';
import {patternLabels} from './drawings.mjs';
import {footprintProfile, volumeProfile, volumeSeries} from './drawing-data.mjs';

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

function positionPaths(tool,a,b,c,item,g) {
  const direction=tool==='long' ? 1 : -1;
  const entry=item.vertices[0].value;
  const target=entry+direction*Math.abs(item.vertices[1].value-entry);
  const stop=entry-direction*Math.abs(item.vertices[2].value-entry);
  const end=Math.max(a.x+8,b.x,c.x);
  const reward=Math.abs(target-entry), risk=Math.abs(entry-stop);
  const ratio=risk ? (reward/risk).toFixed(2) : '—';
  const price=value=>g.priceFormat?.format(value) ?? String(value);
  const boxes=[
    rectangle(a,{x:end,y:g.y(target)},{fill:true,color:g.colors.up}),
    rectangle(a,{x:end,y:g.y(stop)},{fill:true,color:g.colors.down}),
    line(a,{x:end,y:a.y}),
    {...annotation({x:a.x,y:g.y(target)-4},'TP '+price(target)+'  ·  +'+price(reward)),badge:true,color:g.colors.up},
    {...annotation({x:a.x,y:g.y(stop)+18},'SL '+price(stop)+'  ·  −'+price(risk)),badge:true,color:g.colors.down},
    {...annotation({x:a.x,y:a.y-8},(direction===1?'LONG':'SHORT')+'  '+price(entry)+'  ·  R '+ratio),badge:true,color:g.colors.ink}
  ];
  return boxes;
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

export function figurePaths(item, geometry) {
  const g=geometry;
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
    return tool==='fib-circle' ? fib.slice(1).map(r=>oval(a,rx*r,ry*r)) : [oval(a,rx,ry)];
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
  if (has(['long','short'],tool)) return positionPaths(tool,a,b,c,item,g);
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
  const paths=figurePaths(item,geometry);
  for (const path of paths) {
    if (!path.points.length || path.points.some(p=>!Number.isFinite(p.x) || !Number.isFinite(p.y))) continue;
    const alpha=ctx.globalAlpha;
    ctx.save();
    ctx.globalAlpha*=path.alpha ?? 1;
    if (path.color) ctx.strokeStyle=ctx.fillStyle=path.color;
    if (path.width) ctx.lineWidth=path.width;
    ctx.beginPath();
    path.points.forEach((p,i)=>i ? ctx.lineTo(p.x,p.y) : ctx.moveTo(p.x,p.y));
    if (path.closed) ctx.closePath();
    if (path.fill) {
      ctx.globalAlpha=alpha*(style.fillOpacity ?? path.fillOpacity ?? .14);
      ctx.fill();
      ctx.globalAlpha=alpha;
    }
    if (path.image) drawImage(ctx,path,geometry.invalidate);
    if (path.points.length>1) {
      ctx.stroke();
      if (!path.closed && paths.length===1) {
        drawCap(ctx,path.points[0],path.points[1],style.startCap);
        drawCap(ctx,path.points.at(-1),path.points.at(-2),style.endCap);
      }
    }
    if (path.text) drawText(ctx,path,geometry);
    ctx.restore();
  }
}

export function figureHit(item,point,geometry) {
  return figurePaths(item,geometry).some(path=>{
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
