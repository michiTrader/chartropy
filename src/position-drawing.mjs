export const positionTools = new Set(['long','short']);
export const positionEntryWidth = .75;
export const positionStatFields = [
  ['distance','Distancia'],['percent','Porcentaje'],['ticks','Ticks'],['amount','Saldo'],
  ['pnl','P&L'],['quantity','Cantidad'],['ratio','Riesgo/beneficio']
];
export const positionDefaults = {
  account:10000, currency:'', sizing:'percent', risk:1, riskCash:100, quantity:1, lotStep:.001, multiplier:1,
  leverage:1, quantityPrecision:'auto', labels:'details', labelSize:11, priceLabels:true,
  alwaysStats:false, alwaysZones:true, showProgress:true
};

export function positionAnchors(points, tool) {
  const [entry,target,stop,width] = points;
  if (!stop) return points;
  const direction = tool==='long' ? 1 : -1;
  // Older drawings stored the right edge on one of the price anchors.
  const edge = width ?? [entry,target,stop].reduce((latest,point)=>{
    return point.time>latest.time || (point.time===latest.time && (point.xOffset ?? 0)>(latest.xOffset ?? 0))
      ? point : latest;
  });
  const right=edge.time<entry.time || (edge.time===entry.time && (edge.xOffset ?? 0)<=(entry.xOffset ?? 0))
    ? {...entry,xOffset:(entry.xOffset ?? 0)+1} : edge;
  return [entry,
    {...entry,value:entry.value+direction*Math.abs(target.value-entry.value)},
    {...entry,value:entry.value-direction*Math.abs(stop.value-entry.value)},
    {...right,value:entry.value}];
}

export function movePositionHandle(points, tool, key, anchor, tick, coordinate) {
  const [entry,target,stop,width] = points;
  const direction = tool==='long' ? 1 : -1;
  if (key===0) {
    const start = coordinate(anchor)<coordinate(width)-.25 ? anchor : {...entry,value:anchor.value};
    return [start,{...start,value:start.value+(target.value-entry.value)},
      {...start,value:start.value+(stop.value-entry.value)},{...width,value:start.value}];
  }
  if (key===3) return coordinate(anchor)>coordinate(entry)+.25
    ? [entry,target,stop,{...anchor,value:entry.value}] : points;
  const side = key===1 ? direction : -direction;
  const distance = Math.max(tick, Math.round(side*(anchor.value-entry.value)/tick)*tick);
  return points.map((point,index)=>index===key ? {...point,value:entry.value+side*distance} : point);
}

export function positionSizing(entry, target, stop, settings) {
  const config = {...positionDefaults,...settings};
  const risk = Math.abs(entry-stop);
  const reward = Math.abs(entry-target);
  const cash = config.sizing==='cash' ? config.riskCash : config.account*config.risk/100;
  const raw = config.sizing==='fixed' ? config.quantity : risk ? cash/(risk*config.multiplier) : 0;
  const capacity = entry ? config.account*config.leverage/(Math.abs(entry)*config.multiplier) : Infinity;
  const lots = Math.min(raw,capacity)/config.lotStep;
  const quantity = Math.floor(lots+Math.abs(lots)*Number.EPSILON*4)*config.lotStep;
  const exposure = quantity*config.multiplier;
  return {risk,reward,ratio:risk ? reward/risk : null,quantity,exposure,
    targetAmount:config.account+reward*exposure,stopAmount:config.account-risk*exposure};
}

// The entry candle cannot tell us which high or low happened after the entry.
// A subsequent candle that reaches both boundaries also has no known fill order.
const historyCache=new WeakMap();
export function positionProgress(vertices, tool, candles, cursor) {
  const [entry,target,stop,width]=positionAnchors(vertices,tool);
  if (!width || !candles) return null;
  const side=tool==='long' ? 1 : -1;
  const start=entry.index+(entry.xOffset ?? 0);
  const end=width.index+(width.xOffset ?? 0);
  const last=Math.min(Math.floor(end),cursor,candles.length-1);
  const cached=historyCache.get(vertices);
  if (cached?.candles===candles && cached.last===last) return cached.progress;
  const progress=cached?.candles===candles && cached.last<last ? {...cached.progress} :
    {best:entry.value,bestIndex:start,worst:entry.value,worstIndex:start,lastPrice:entry.value,outcome:'open'};
  const first=Math.max(entry.index+1,Math.floor(start)+1,
    cached?.candles===candles && cached.last<last ? cached.last+1 : 0);
  if (progress.outcome==='open') for (let index=first;index<=last;index++) {
    const bar=candles[index];
    const extreme=side===1 ? bar.high : bar.low;
    const adverse=side===1 ? bar.low : bar.high;
    const hitTarget=side*(extreme-target.value)>=0;
    const hitStop=side*(adverse-stop.value)<=0;
    if (!hitStop && side*(extreme-progress.best)>0) {
      progress.best=hitTarget ? target.value : extreme;
      progress.bestIndex=index;
    }
    if (!hitTarget && side*(adverse-progress.worst)<0) {
      progress.worst=hitStop ? stop.value : adverse;
      progress.worstIndex=index;
    }
    progress.lastPrice=bar.close;
    if (hitTarget || hitStop) {
      progress.outcome=hitTarget && hitStop ? 'ambiguous' : hitTarget ? 'target' : 'stop';
      progress.lastPrice=hitTarget && hitStop ? null : hitTarget ? target.value : stop.value;
      break;
    }
  }
  historyCache.set(vertices,{candles,last,progress});
  return progress;
}
