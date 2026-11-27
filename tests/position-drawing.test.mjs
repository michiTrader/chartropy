import assert from 'node:assert/strict';
import test from 'node:test';
import {positionAnchors,movePositionHandle,positionProgress,positionSizing} from '../src/position-drawing.mjs';
import {figureHit,figurePaths} from '../src/figure-renderer.mjs';

const point=(index,value,xOffset=0)=>({index,time:index+1,value,xOffset});
const candles=[
  {high:200,low:0,close:100},
  {high:104,low:98,close:103},
  {high:107,low:101,close:103},
  {high:113,low:97,close:109},
  {high:140,low:88,close:90}
];
const long=[point(0,100),point(0,110),point(0,93),point(4,100)];

test('las posiciones antiguas conservan sus tres precios y recuperan el borde derecho',()=>{
  const legacy=[point(0,100,.1),point(2,89),point(3,105,.4)];
  const points=positionAnchors(legacy,'short');
  assert.deepEqual(points,[point(0,100,.1),point(0,89,.1),point(0,105,.1),point(3,100,.4)]);
  const coordinate=p=>p.index+p.xOffset;
  const moved=movePositionHandle(points,'short',0,point(1,103),.01,coordinate);
  assert.deepEqual(moved,[point(1,103),point(1,92),point(1,108),point(3,103,.4)]);
  const adjusted=movePositionHandle(moved,'short',1,point(3,101.126),.25,coordinate);
  assert.deepEqual(adjusted[1],point(1,101.25));
  assert.deepEqual(movePositionHandle(adjusted,'short',3,point(4,99,6),.25,coordinate)[3],point(4,103,6));
});

test('el progreso respeta el ancho, el cursor y la primera salida',()=>{
  assert.deepEqual(positionProgress(long,'long',candles,0),{best:100,bestIndex:0,worst:100,worstIndex:0,lastPrice:100,outcome:'open'});
  assert.deepEqual(positionProgress(long,'long',candles,2),{best:107,bestIndex:2,worst:98,worstIndex:1,lastPrice:103,outcome:'open'});
  assert.deepEqual(positionProgress(long,'long',candles,4),{best:110,bestIndex:3,worst:98,worstIndex:1,lastPrice:110,outcome:'target'});
  assert.deepEqual(positionProgress(long,'long',candles,1),{best:104,bestIndex:1,worst:98,worstIndex:1,lastPrice:103,outcome:'open'});
  const limited=[...long.slice(0,3),point(1,100,.25)];
  assert.equal(positionProgress(limited,'long',candles,4).best,104);
  const short=[point(0,100),point(0,95),point(0,110),point(4,100)];
  assert.deepEqual(positionProgress(short,'short',candles,4),{best:98,bestIndex:1,worst:110,worstIndex:3,lastPrice:110,outcome:'stop'});
  const tied=[point(0,100),point(0,110),point(0,97),point(4,100)];
  assert.deepEqual(positionProgress(tied,'long',candles,4),{best:107,bestIndex:2,worst:98,worstIndex:1,lastPrice:null,outcome:'ambiguous'});
});

test('el tamaño usa el riesgo, el multiplicador y el incremento de cantidad',()=>{
  const config={account:10000,risk:1,multiplier:2,lotStep:.5};
  assert.deepEqual(positionSizing(100,120,94,config),{risk:6,reward:20,ratio:20/6,quantity:8,exposure:16,
    targetAmount:10320,stopAmount:9904});
  assert.equal(positionSizing(100,120,94,{...config,sizing:'cash',riskCash:30}).quantity,2.5);
  assert.equal(positionSizing(100,120,94,{...config,sizing:'fixed',quantity:2.9}).quantity,2.5);
  assert.equal(positionSizing(100,120,94,{...config,account:500,leverage:2,sizing:'fixed',quantity:10}).quantity,5);
});

test('el dibujo rellena el recorrido arriba y abajo, y mantiene las zonas al deseleccionar',()=>{
  const item={tool:'long',vertices:long};
  const geometry={left:0,right:400,x:index=>index*50,y:value=>400-value,candles,cursor:2,
    colors:{up:'#088888',down:'#aa5500',ink:'#111111'},selectedDrawingId:'position',positionPriceLabels:[]};
  const layer={id:'position'};
  const paths=figurePaths(item,geometry,layer);
  const fills=paths.filter(path=>path.fill);
  assert.equal(fills.length,4);
  assert.ok(fills[2].fillOpacity>fills[0].fillOpacity);
  assert.equal(fills[2].points[2].y,geometry.y(107));
  assert.equal(fills[3].points[2].y,geometry.y(98));
  const guides=paths.filter(path=>path.endCap==='arrow');
  assert.deepEqual(guides.map(path=>path.points[1].y),[geometry.y(107),geometry.y(98)]);
  const short={tool:'short',vertices:[point(0,100),point(0,95),point(0,110),point(4,100)]};
  assert.deepEqual(figurePaths(short,geometry,layer).filter(path=>path.endCap==='arrow').map(path=>path.points[1].y),
    [geometry.y(98),geometry.y(107)]);
  assert.match(paths.find(path=>path.text?.startsWith('Long')).text,/Abierta · P&L/);
  assert.equal(geometry.positionPriceLabels.length,6);
  assert.equal(figurePaths(item,geometry,{...layer,position:{showProgress:false,labels:'hidden'}}).length,5);
  const deselected={...geometry,selectedDrawingId:null,positionPriceLabels:[]};
  const inactive=figurePaths(item,deselected,layer);
  assert.equal(inactive.filter(path=>path.fill).length,4);
  assert.ok(!inactive.some(path=>path.text));
  assert.equal(deselected.positionPriceLabels.length,0);
  const hidden=figurePaths(item,deselected,{...layer,position:{alwaysZones:false}});
  assert.equal(hidden.length,1);
  assert.equal(hidden[0].width,.75);
  assert.equal(figureHit(item,{x:100,y:geometry.y(100)},geometry,layer),true);
  assert.equal(figureHit(item,{x:100,y:geometry.y(125)},deselected,layer),false);
});
