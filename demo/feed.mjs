import {LiveRecording} from '../src/live.mjs';

// A partial bar can carry OHLC immediately. Its final studies and events appear only at close.
export function closedOverlays(recording, index) {
  const time = recording.times[index];
  const layers = recording.layers.map(({points,ranges,rangeEnds,confirmation,items,...style}) => ({...style,
    items:items.filter(item=>(item.availableAt ?? item.time)<=time).map(item=>{
      if (!(item.to > time)) return item;
      const ratio = (time - item.time)/(item.to - item.time);
      return {...item,to:time,endOffset:0,toValue:['segment','arrowline'].includes(style.kind)
        ? item.value + ratio*(item.toValue-item.value) : item.toValue};
    })}));
  const trades=(recording.trades ?? []).filter(trade=>trade.time<=time).map(trade=>{
    if (trade.exitTime==null || trade.exitTime<=time) return trade;
    const {exitTime,exit,pnl,...open}=trade;
    return open;
  });
  return {layers,trades,events:recording.events.filter(e=>e.time<=time),
    indicatorReadouts:(recording.indicatorReadouts ?? []).map(series=>({...series,values:series.values.filter(v=>v.time<=time)}))};
}

export function simulatedFeed(recording, start, onUpdate, onStatus) {
  const {candles,symbol,timeframe,priceDigits} = recording;
  const session = new LiveRecording();
  const meta = {version:2, symbol, timeframe, priceDigits, panels:recording.panels.slice(1)};
  let index = start;
  let sequence = 0;
  let partial = false;
  let ticks = 0;
  const deliver = (packet, closed=index) => {
    if (session.apply({sequence: sequence++, ...packet})) onUpdate(session.recording, index, closed);
  };
  const snapshot = () => deliver({type:'snapshot',recording:{...meta,...closedOverlays(recording,index),candles:candles.slice(0,index+1)}});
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
      deliver({type: 'delta', candles: [{time, open, close: middle, high: Math.max(open, middle), low: Math.min(open, middle)}]},index-1);
      partial = true;
    } else {
      deliver({type:'delta',candles:[candles[index]],...closedOverlays(recording,index)});
      partial = false;
      if (index === candles.length - 1) {
        clearInterval(timer);
        onStatus('Grabación completada');
      }
    }
  }, 450);
  return () => clearInterval(timer);
}
