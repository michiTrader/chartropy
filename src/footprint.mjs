const cache=new WeakMap();

export function footprintRows(bar, options={}) {
  const ticks=Math.max(1,Math.floor(options.levelTicks ?? 1));
  const minimum=Math.max(0,options.minVolume ?? 0);
  const area=Math.min(100,Math.max(1,options.valueAreaPercent ?? 70));
  const key=[ticks,minimum,area,options.valueAreaPercent===undefined].join(':');
  const previous=cache.get(bar.levels);
  if (previous?.key===key) return previous.value;
  const step=bar.tickSize*ticks;
  const grouped=new Map();
  for (const {price,bid,ask} of bar.levels) {
    const bucket=Math.floor(Math.round(price/bar.tickSize)/ticks);
    const row=grouped.get(bucket) ?? {price:ticks===1?price:bucket*step+(step-bar.tickSize)/2,bid:0,ask:0};
    row.bid+=bid;row.ask+=ask;
    grouped.set(bucket,row);
  }
  const full=[...grouped.values()].sort((a,b)=>a.price-b.price);
  const size=row=>row.bid+row.ask;
  const total=full.reduce((sum,row)=>sum+size(row),0);
  let peak=0;
  for (let i=1;i<full.length;i++) if (size(full[i])>size(full[peak])) peak=i;
  let low=peak,high=peak,accum=full.length?size(full[peak]):0;
  while (accum<total*area/100 && (low>0 || high<full.length-1)) {
    if (high===full.length-1 || (low>0 && size(full[low-1])>=size(full[high+1]))) accum+=size(full[--low]);
    else accum+=size(full[++high]);
  }
  const native=ticks===1 && options.valueAreaPercent===undefined;
  const value={levels:full.filter(row=>size(row)>=minimum),step,total,
    poc:native && Number.isFinite(bar.poc) ? bar.poc : full[peak]?.price,
    val:native && Number.isFinite(bar.val) ? bar.val : full[low]?.price,
    vah:native && Number.isFinite(bar.vah) ? bar.vah : full[high]?.price};
  cache.set(bar.levels,{key,value});
  return value;
}
