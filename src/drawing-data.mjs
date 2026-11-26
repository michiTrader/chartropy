export function volumeSeries(candles, first, last) {
  const values=[];
  let volume=0, value=0;
  for (let index=first;index<=last;index++) {
    const bar=candles[index];
    if (!bar || !Number.isFinite(bar.volume) || bar.volume<0) continue;
    volume+=bar.volume;
    value+=(bar.high+bar.low+bar.close)/3*bar.volume;
    if (volume) values.push({index,value:value/volume});
  }
  return values;
}

// OHLCV gives volume per candle. Distribute it uniformly across its price range.
export function volumeProfile(candles,first,last,rows=24) {
  let low=Infinity,high=-Infinity;
  for(let index=first;index<=last;index++) {
    const bar=candles[index];
    if (!bar || !Number.isFinite(bar.volume) || bar.volume<=0) continue;
    low=Math.min(low,bar.low);
    high=Math.max(high,bar.high);
  }
  if (low===Infinity) return [];
  const width=(high-low)/rows || Math.max(Math.abs(high)*1e-6,1e-8);
  const bins=Array.from({length:rows},(_,i)=>({low:low+i*width,high:low+(i+1)*width,volume:0}));
  for (let index=first;index<=last;index++) {
    const bar=candles[index];
    if (!bar || !Number.isFinite(bar.volume) || bar.volume<=0) continue;
    if (bar.high===bar.low) {
      bins[Math.min(rows-1,Math.floor((bar.low-low)/width))].volume+=bar.volume;
      continue;
    }
    for (const bin of bins) {
      const span=Math.max(0,Math.min(bar.high,bin.high)-Math.max(bar.low,bin.low));
      bin.volume+=span/(bar.high-bar.low)*bar.volume;
    }
  }
  return bins;
}

export function footprintProfile(records,first,last,cursor) {
  if (!records || (last-first+1)>records.size) return null;
  const levels=new Map();
  for (let index=first;index<=last;index++) {
    const footprint=records.get(index)?.find(item=>item.known<=cursor);
    if (!footprint || !footprint.levels.length) return null;
    for (const {price,bid,ask} of footprint.levels) {
      if (!levels.has(price)) levels.set(price,{low:price-footprint.tickSize/2,high:price+footprint.tickSize/2,volume:0});
      levels.get(price).volume+=bid+ask;
    }
  }
  return [...levels.values()];
}
