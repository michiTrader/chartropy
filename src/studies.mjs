// Aligned rolling windows keep leading warm-up samples out of subsequent EMA seeds.
function average(values, period, exponential = false) {
  let sum = 0, count = 0, previous = NaN;
  return values.map((value, i) => {
    if (!Number.isFinite(value)) { count = 0; sum = 0; previous = NaN; return NaN; }
    count++;
    if (exponential && count > period) {
      previous += 2 / (period + 1) * (value - previous);
      return previous;
    }
    sum += value;
    if (count > period) sum -= values[i - period];
    if (count < period) return NaN;
    previous = sum / period;
    return previous;
  });
}

function wilderRsi(source, period) {
  let gains=0, losses=0;
  return source.map((value,index)=>{
    if (!index) return NaN;
    const change=value-source[index-1];
    const up=Math.max(0,change), down=Math.max(0,-change);
    if (index<=period) {
      gains+=up/period; losses+=down/period;
      return NaN;
    }
    gains=(gains*(period-1)+up)/period;
    losses=(losses*(period-1)+down)/period;
    return losses>0 ? 100-100/(1+gains/losses) : 100;
  });
}

export function studyValues(study,candles,period,sumPeriod=25,{source:priceSource='close',offset=0}={}) {
  if (![period, sumPeriod].every(n => Number.isInteger(n) && n >= 1 && n <= 500)) throw new RangeError('Período fuera de rango.');
  const source=candles.map(bar=>{
    if (study==='MassIndex') return bar.high-bar.low;
    if (priceSource==='hl2') return (bar.high+bar.low)/2;
    if (priceSource==='hlc3') return (bar.high+bar.low+bar.close)/3;
    if (priceSource==='ohlc4') return (bar.open+bar.high+bar.low+bar.close)/4;
    return bar[priceSource] ?? bar.close;
  });
  let values;
  if (study === 'RSI') values = wilderRsi(source,period);
  else if (study === 'SMA') values = average(source, period);
  else {
    const first = average(source, period, true);
    if (study === 'EMA') values = first;
    else {
      const second = average(first, period, true);
      if (study === 'DEMA') values = first.map((v, i) => 2 * v - second[i]);
      else if (study === 'TEMA') {
        const third = average(second, period, true);
        values = first.map((v, i) => 3 * (v - second[i]) + third[i]);
      } else if (study === 'MassIndex') {
        const ratio = first.map((v, i) => second[i] > 0 ? v / second[i] : NaN);
        values = average(ratio, sumPeriod).map(v => v * sumPeriod);
      } else throw new Error('Estudio desconocido.');
    }
  }
  return values.flatMap((value,index)=>{
    const target=candles[index+offset];
    if (!Number.isFinite(value) || !target) return [];
    return [{time:target.time,value,...(offset<0 ? {availableAt:candles[index].time} : {})}];
  });
}
