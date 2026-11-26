import assert from 'node:assert/strict';
import test from 'node:test';
import {studyValues} from '../src/studies.mjs';

const bars=Array.from({length:80},(_,i)=>({time:i+1,close:i+1,low:i,high:i+2}));
test('EMA compuestas arrancan tras el calentamiento y reproducen una rampa lineal',()=>{
  for(const [kind,start] of [['DEMA',5],['TEMA',7]]) {
    const values=studyValues(kind,bars,3);
    assert.equal(values[0].time,start);
    for(const {time,value} of values) assert.equal(value,time);
    assert.deepEqual(studyValues(kind,bars.slice(0,20),3),values.filter(p=>p.time<=20));
  }
});
test('Mass Index vale la longitud de la suma con un rango constante, sin dividir por cero',()=>{
  const values=studyValues('MassIndex',bars,9,25);
  assert.equal(values[0].time,41);
  assert.ok(values.every(v=>v.value===25));
  assert.deepEqual(studyValues('MassIndex',bars.map(v=>({...v,high:v.low})),9,25),[]);
});
test('cambiar el período modifica el valor y la primera observación',()=>{
  const slow=studyValues('EMA',bars,20),fast=studyValues('EMA',bars,5);
  assert.equal(slow[0].value,10.5);
  assert.equal(fast.find(v=>v.time===20).value,18);
});
