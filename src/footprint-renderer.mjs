import {footprintRows} from './footprint.mjs';

const compact=new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:2});
const full=new Intl.NumberFormat('es-CO',{maximumFractionDigits:2});

function channels(hex) {
  return /^#[\da-f]{6}$/i.test(hex) ? [1,3,5].map(i=>Number.parseInt(hex.slice(i,i+2),16)) : [255,255,255];
}

function brightness([r,g,b]) {return .2126*r+.7152*g+.0722*b;}

export function footprintColors(layer,colors) {
  const light=brightness(channels(colors.paper))>132;
  return {
    bid:layer.bidColor ?? (light ? '#d64859' : '#e16777'),
    ask:layer.tint ?? (light ? '#158879' : '#36ad95'),
    poc:layer.pocColor ?? (light ? '#192334' : '#cad7eb'),
    valueArea:layer.valueAreaColor ?? colors.muted
  };
}

export function drawFootprint(ctx,item,layer,{y,cell,top,bottom,colors,footprintBody=0},cx) {
  const size=layer.levelFont ?? 11;
  let options=layer;
  if (layer.levelTicks==null && layer.numbers!==false && cell>=82 && item.levels.length) {
    const price=item.levels[0].price;
    const tickPixels=Math.abs(y(price+item.tickSize)-y(price));
    if (tickPixels>0 && tickPixels<size+2) {
      options={...layer,levelTicks:Math.min(100,Math.ceil((size+2)/tickPixels))};
    }
  }
  const {levels,step,poc,val,vah,total,bidTotal,askTotal,imbalances}=footprintRows(item,options);
  if (!levels.length || cell<3) return;
  const mode=layer.footprintMode ?? 'bidask';
  const layout=layer.footprintLayout ?? 'profile';
  const opacity=layer.opacity ?? 1;
  const tints=footprintColors(layer,colors);
  const paper=brightness(channels(colors.paper));
  const filledInk=(fill,alpha)=>fill*alpha+paper*(1-alpha)>150 ? '#172233' : '#f6f8fd';
  const bidTone=brightness(channels(tints.bid)), askTone=brightness(channels(tints.ask));
  const pocInk=filledInk(brightness(channels(tints.poc)),opacity);
  const gutter=Math.min(cell*.52,Math.max(footprintBody+4,layer.numberGap ?? 16));
  const sideWidth=(cell-gutter-6)/2;
  const left=cx-cell/2+3, right=cx+cell/2-3;
  const value=({bid,ask})=>mode==='delta' ? ask-bid : ask+bid;
  const single=mode!=='bidask';
  const peak=levels.reduce((n,row)=>Math.max(n,single ? Math.abs(value(row)) : Math.max(row.bid,row.ask)),1);
  const number=value=>(layer.numberFormat==='full' ? full : compact).format(value);
  const signed=value=>(value>0 ? '+' : '')+number(value);
  ctx.font='500 '+size+'px system-ui';
  ctx.textBaseline='middle';

  function column(side,volume,tint,tone,rowTop,height,center,highlight,imbalance) {
    const capacity=Math.max(1,single ? right-left : sideWidth);
    const anchor=side<0 ? cx-gutter/2 : side>0 ? cx+gutter/2 : left;
    const ratio=Math.abs(volume)/peak;
    const band=highlight || layout==='heat' ? capacity : Math.max(volume===0 ? 0 : 1,capacity*ratio);
    const start=side<0 ? anchor-band : anchor;
    const alpha=highlight ? opacity : opacity*(.20+.78*Math.sqrt(ratio));
    ctx.globalAlpha=alpha;
    if ((layout!=='numbers' || highlight) && band>0) {
      ctx.fillStyle=highlight ? tints.poc : tint;
      ctx.fillRect(start,rowTop,band,height);
    }
    if (layer.imbalances!==false && imbalance && side!==0 && capacity>=12 && !highlight) {
      ctx.globalAlpha=opacity;
      ctx.fillStyle=tint;
      const end=side<0 ? anchor-capacity : anchor+capacity-2;
      ctx.fillRect(end,rowTop,2,height);
    }
    if (layer.numbers===false || height<size+1 || capacity<25) return;
    const text=number(volume);
    const x=side===0 ? cx : anchor+side*4;
    ctx.textAlign=side<0 ? 'right' : side>0 ? 'left' : 'center';
    ctx.globalAlpha=opacity;
    ctx.fillStyle=layer.numberColor ?? (highlight ? pocInk : colors.ink);
    ctx.fillText(text,x,center,capacity-6);
    if (!highlight && !layer.numberColor && layout!=='numbers' && band>4) {
      const ink=filledInk(tone,alpha);
      if (ink==='#f6f8fd' && paper>150) {
        ctx.save();
        ctx.beginPath();ctx.rect(start,rowTop,band,height);ctx.clip();
        ctx.fillStyle=ink;
        ctx.fillText(text,x,center,capacity-6);
        ctx.restore();
      }
    }
  }

  for (const row of levels) {
    const center=y(row.price), rowTop=y(row.price+step/2), rowBottom=y(row.price-step/2);
    if (rowBottom<top || rowTop>bottom) continue;
    const height=Math.max(1,rowBottom-rowTop-1);
    const highlight=row.price===poc && layer.poc!==false;
    const mark=imbalances.get(row.price);
    if (single) {
      const amount=value(row), negative=amount<0;
      column(0,amount,negative?tints.bid:tints.ask,negative?bidTone:askTone,rowTop,height,center,highlight,false);
    } else {
      column(-1,row.bid,tints.bid,bidTone,rowTop,height,center,highlight,mark?.bid);
      column(1,row.ask,tints.ask,askTone,rowTop,height,center,highlight,mark?.ask);
    }
  }

  if (layer.valueArea!==false && cell>=24) {
    ctx.globalAlpha=opacity*.84;
    ctx.strokeStyle=tints.valueArea;
    ctx.lineWidth=1;
    for (const [price,edge] of [[vah,1],[val,-1]]) {
      if (!Number.isFinite(price)) continue;
      const level=y(price+edge*step/2);
      if (level<top || level>bottom) continue;
      ctx.setLineDash([2,3]);
      ctx.beginPath();ctx.moveTo(left+5,level);ctx.lineTo(right,level);ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();ctx.moveTo(left+1,level+4*edge);ctx.lineTo(left+1,level);ctx.lineTo(left+5,level);ctx.stroke();
    }
  }

  const edge=y(levels[0].price-step/2);
  const showSideTotals=!single;
  const summaryY=edge+(showSideTotals ? 20 : 4);
  if (layer.columnTotals===false || cell<90 || edge<top || summaryY+35>bottom) return;
  ctx.globalAlpha=opacity;
  ctx.textAlign='center';
  const delta=askTotal-bidTotal;
  if (showSideTotals) {
    ctx.font='600 10px system-ui';
    ctx.fillStyle=tints.bid;
    ctx.fillText(number(bidTotal),cx-cell*.24,edge+10,sideWidth);
    ctx.fillStyle=tints.ask;
    ctx.fillText(number(askTotal),cx+cell*.24,edge+10,sideWidth);
  }
  const boxWidth=Math.min(130,right-left-6), boxLeft=cx-boxWidth/2;
  ctx.fillStyle=colors.paper;
  ctx.fillRect(boxLeft,summaryY,boxWidth,35);
  ctx.strokeStyle=colors.line;
  ctx.lineWidth=1;
  ctx.strokeRect(boxLeft+.5,summaryY+.5,boxWidth-1,34);
  ctx.font='600 10px system-ui';
  ctx.fillStyle=colors.muted;
  ctx.textAlign='left';
  ctx.fillText('Delta',boxLeft+7,summaryY+10);
  ctx.fillText('Volumen',boxLeft+7,summaryY+25);
  ctx.textAlign='right';
  ctx.fillStyle=delta<0 ? tints.bid : tints.ask;
  ctx.fillText(signed(delta),boxLeft+boxWidth-7,summaryY+10,boxWidth-54);
  ctx.fillStyle=colors.ink;
  ctx.fillText(number(total),boxLeft+boxWidth-7,summaryY+25,boxWidth-54);
}
