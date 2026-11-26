import assert from 'node:assert/strict';
import test from 'node:test';
import {readRecording} from '../src/recording.mjs';
import {visibleLayers} from '../src/layers.mjs';
import {closedOverlays} from '../demo/feed.mjs';

test('la ubicación visual y el ZigZag respetan el momento de confirmación incluso al volver atrás',()=>{
  const timeline=[1,2,3,4,5,6];
  const candle = time=>({time,open:3,high:5,low:1,close:4});
  const recording=readRecording({version:2,symbol:'Test',timeframe:'M1',priceDigits:2,events:[],candles:timeline.map(candle),
    layers:[
      {id:'high',group:'pivots',name:'Máximos',kind:'scatter',pivot:true,items:[{time:2,availableAt:4,value:5}]},
      {id:'zig',group:'zig',name:'ZigZag',kind:'segment',pivot:true,
        items:[{time:2,to:3,confirmedFrom:4,availableAt:6,value:5,toValue:1}]}
    ]});
  const origin=new Map([['pivots','origin'],['zig','origin']]);
  function at(cursor,mode) {return visibleLayers(recording,0,cursor,cursor,undefined,mode).map(l=>l.items);}
  assert.deepEqual(at(2,origin),[[],[]]);
  assert.deepEqual(at(4,origin).map(items=>items.length),[1,0]);
  assert.equal(at(5)[0][0].index,3);
  assert.equal(at(5,origin)[0][0].index,1);
  assert.deepEqual(at(5)[1].map(p=>[p.index,p.endIndex]),[[3,5]]);
  assert.deepEqual(at(5,origin)[1].map(p=>[p.index,p.endIndex]),[[1,2]]);
  assert.equal(closedOverlays(recording,4).layers[1].items.length,0);
});
