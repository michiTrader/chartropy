import test from 'node:test';
import assert from 'node:assert/strict';
import {closedOverlays} from '../demo/feed.mjs';
import {readRecording} from '../src/recording.mjs';

test('el flujo recorta la tendencia al cierre conocido y oculta los niveles futuros',()=>{
  const candles=[1,2,3,4].map(time=>({time,open:5,close:5,high:6,low:4}));
  const rec=readRecording({version:2,symbol:'Demo',timeframe:'M1',priceDigits:0,candles,events:[],
    layers:[{id:'trend',kind:'segment',name:'Tendencia',items:[{time:1,to:4,value:4,toValue:10}]},
      {id:'later',kind:'line',name:'Confirmado',items:[{time:1,availableAt:3,value:7}]}]});
  const slice=closedOverlays(rec,1);
  assert.equal(slice.layers[0].items[0].to,2);
  assert.equal(slice.layers[0].items[0].toValue,6);
  assert.equal(slice.layers[1].items.length,0);
  assert.doesNotThrow(()=>readRecording({...rec,...slice,candles:candles.slice(0,2),panels:[]}));
});
