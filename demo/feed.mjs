import {LiveRecording} from '../src/live.mjs';

export function simulatedFeed({candles, symbol, timeframe, priceDigits}, start, onUpdate, onStatus) {
  const session = new LiveRecording();
  const meta = {version: 1, symbol, timeframe, priceDigits, events: []};
  let index = start;
  let sequence = 0;
  let partial = false;
  let ticks = 0;
  const deliver = packet => {
    if (session.apply({sequence: sequence++, ...packet})) onUpdate(session.recording, index);
  };
  const snapshot = () => deliver({type: 'snapshot', recording: {...meta, candles: candles.slice(0, index + 1)}});
  snapshot();
  onStatus('Recibiendo velas');
  const timer = setInterval(() => {
    if (++ticks === 9) {
      sequence++;
      session.apply({type: 'delta', sequence: sequence++, candles: [candles[index]]});
      onStatus('Recuperando la grabación');
      return;
    }
    if (session.needsSnapshot) {
      snapshot(); partial = false;
      onStatus('Conexión recuperada');
      return;
    }
    if (!partial && index < candles.length - 1) {
      const candle = candles[++index];
      const {time, open, close} = candle;
      const middle = (open + close) / 2;
      deliver({type: 'delta', candles: [{time, open, close: middle, high: Math.max(open, middle), low: Math.min(open, middle)}]});
      partial = true;
    } else {
      deliver({type: 'delta', candles: [candles[index]]});
      partial = false;
      if (index === candles.length - 1) {
        clearInterval(timer);
        onStatus('Grabación completada');
      }
    }
  }, 450);
  return () => clearInterval(timer);
}
