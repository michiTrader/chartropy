import test from 'node:test';
import assert from 'node:assert/strict';
import {footprintRows} from '../src/footprint.mjs';
import {studyValues} from '../src/studies.mjs';

test('agrupar niveles del footprint conserva ambos lados y calcula el POC agrupado',()=>{
  const bar={tickSize:.25,poc:100.25,vah:100.5,val:100,levels:[
    {price:100,bid:3,ask:4},{price:100.25,bid:5,ask:6},{price:100.5,bid:5,ask:6}
  ]};
  const single=footprintRows(bar);
  const grouped=footprintRows(bar,{levelTicks:2,valueAreaPercent:60,minVolume:12});
  assert.equal(single.poc,bar.poc);
  assert.deepEqual(grouped.levels,[{price:100.125,bid:8,ask:10}]);
  assert.equal(grouped.step,.5);
  assert.equal(grouped.total,29);
  assert.deepEqual([grouped.bidTotal,grouped.askTotal],[13,16]);
  assert.equal(grouped.poc,100.125);
});

test('los desequilibrios comparan el lado contrario en el nivel contiguo',()=>{
  const bar={tickSize:.25,levels:[{price:100,bid:20,ask:2},{price:100.25,bid:2,ask:80},
    {price:100.75,bid:1,ask:70}]};
  const data=footprintRows(bar);
  assert.deepEqual(data.imbalances.get(100.25),{bid:false,ask:true});
  assert.equal(data.imbalances.has(100.75),false);
  assert.equal(footprintRows(bar,{imbalancePercent:500}).imbalances.has(100.25),false);
});

test('el desplazamiento retrospectivo de SMA conserva la confirmación en replay',()=>{
  const candles=[1,2,3,4].map(time=>({time,open:time*10,close:time}));
  assert.deepEqual(studyValues('SMA',candles,2,25,{source:'open',offset:-1}),[
    {time:1,value:15,availableAt:2},{time:2,value:25,availableAt:3},{time:3,value:35,availableAt:4}
  ]);
});
