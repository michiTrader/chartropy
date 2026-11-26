import test from 'node:test';
import assert from 'node:assert/strict';
import {CandleChart} from '../src/candle-chart.mjs';
import {readRecording} from '../src/recording.mjs';
import {visibleLayers} from '../src/layers.mjs';
import {segmentPixels} from '../src/layer-renderer.mjs';

test('el cursor relativo conserva el ancla, respeta el eje bloqueado y el área con velas',()=>{
  const chart=Object.assign(Object.create(CandleChart.prototype),{
    touchDrag:{start:{x:30,y:130},anchor:{x:80,y:48}},
    cursorOptions:{touch:'relative',movement:'x',speed:.5},
    frame:{left:10,right:240,top:12,bottom:140,cell:5},
    count:36,offset:0,inspect(point){this.inspected=point;}
  });
  chart.moveTouchCursor({x:110,y:85});
  assert.deepEqual(chart.inspected,{x:120,y:48,touch:true});
  chart.moveTouchCursor({x:500,y:100});
  assert.equal(chart.inspected.x,189.99);
});

test('el segmento termina en sus anclas y el rayo sigue visible después del ancla en replay',()=>{
  const candles=[1,2,3,4,5,6].map(time=>({time,open:2,close:2,high:3,low:1}));
  const recording=readRecording({version:2,symbol:'Demo',timeframe:'M1',priceDigits:2,candles,events:[],
    layers:[{id:'line',name:'Horizontal',kind:'segment',items:[
      {time:2,to:2,availableAt:3,value:2,toValue:2,extend:'forward'}
    ]}]});
  assert.equal(visibleLayers(recording,0,1,1)[0].items.length,0);
  const [ray]=visibleLayers(recording,4,5,5)[0].items;
  assert.ok(ray);
  const geometry={x:i=>i*10,y:i=>i*10,left:40,right:65,cursor:5};
  assert.deepEqual(segmentPixels(ray,geometry),[10,20,65,20]);
  assert.deepEqual(segmentPixels({...ray,extend:undefined,endIndex:3},geometry),[10,20,30,20]);
});
