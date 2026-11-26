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

export function studyValues(study, candles, period, sumPeriod = 25) {
  if (![period, sumPeriod].every(n => Number.isInteger(n) && n >= 1 && n <= 500)) throw new RangeError('Período fuera de rango.');
  const source = candles.map(b => study === 'MassIndex' ? b.high - b.low : b.close);
  let values;
  if (study === 'SMA') values = average(source, period);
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
  return values.flatMap((value, i) => Number.isFinite(value) ? [{time: candles[i].time, value}] : []);
}
