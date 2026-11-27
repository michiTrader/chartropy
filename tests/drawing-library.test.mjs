import assert from 'node:assert/strict';
import test from 'node:test';
import {readRecording} from '../src/recording.mjs';
import {drawingFigure,drawingVisible} from '../src/drawings.mjs';
import {figurePaths} from '../src/figure-renderer.mjs';
import {drawLayer} from '../src/layer-renderer.mjs';
import {visibleLayers} from '../src/layers.mjs';
import {footprintProfile,volumeProfile,volumeSeries} from '../src/drawing-data.mjs';

const candles=[1,2,3,4].map(time=>({time,open:time+2,close:time+2,high:time+3,low:time+1,volume:time*10}));
const sample={version:2,symbol:'QA',timeframe:'M5',priceDigits:2,events:[],candles};
const geometry={x:i=>10+i*25,y:v=>180-v*20,cell:25,first:0,last:3,cursor:3,candles,
  top:12,bottom:180,left:10,right:300,colors:{up:'#558844',down:'#aa4455'}};

test('las figuras se anclan a las velas y esperan el último vértice en replay',()=>{
  const layer={id:'triangle',name:'Triángulo',...drawingFigure('triangle',[
    {time:1,value:2},{time:2,value:6},{time:3,value:3}],2)};
  const recording=readRecording({...sample,layers:[layer]});
  assert.equal(visibleLayers(recording,0,1,1)[0].items.length,0);
  const [figure]=visibleLayers(recording,0,2,2)[0].items;
  assert.deepEqual(figure.vertices.map(point=>point.index),[0,1,2]);
  assert.equal(figurePaths(figure,geometry)[0].closed,true);
  assert.throws(()=>readRecording({...sample,layers:[{...layer,items:[{...layer.items[0],availableAt:2}]}]}));
});

test('la visibilidad respeta el rango y la unidad de cada temporalidad',()=>{
  const rules={M:{enabled:true,min:3,max:20},H:{enabled:false,min:1,max:24}};
  assert.equal(drawingVisible(rules,'5m'),true);
  assert.equal(drawingVisible(rules,'M30'),false);
  assert.equal(drawingVisible(rules,'H1'),false);
  assert.equal(drawingVisible(rules,'D1'),true);
});

test('el trazo de una figura conserva su propio color y opacidad',()=>{
  const anchors=[{time:1,value:2},{time:2,value:6},{time:3,value:3}];
  const triangle={id:'triangle',name:'Triangle',manualTool:'triangle',...drawingFigure('triangle',anchors,3)};
  const rect={id:'rect',name:'Rectangle',kind:'rect',manualTool:'rect',items:[{...anchors[0],to:3,toValue:6,availableAt:3}]};
  const style={color:'#202B3C',strokeColor:'#2040A0',fillColor:'#F19A39',opacity:.8,fillOpacity:.25};
  const recording=readRecording({...sample,layers:[{...triangle,...style},{...rect,...style}]});
  const paints=[];
  const ctx={save(){},restore(){},setLineDash(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},
    fill(){paints.push([this.fillStyle,this.globalAlpha]);},stroke(){paints.push([this.strokeStyle,this.globalAlpha]);},
    fillRect(){this.fill();},strokeRect(){this.stroke();}};
  for (const layer of visibleLayers(recording,0,3,3)) drawLayer(ctx,layer,geometry);
  assert.deepEqual(paints,[['#F19A39',.2],['#2040A0',.8],['#F19A39',.2],['#2040A0',.8]]);
});

test('el volumen se conserva en el perfil y el VWAP expone únicamente datos del intervalo',()=>{
  assert.equal(volumeSeries(candles,1,2).at(-1).value,4.6);
  const approx=volumeProfile(candles,0,1,8);
  assert.ok(Math.abs(approx.reduce((sum,bin)=>sum+bin.volume,0)-30)<1e-10);
  const levels=new Map([[0,[{known:0,tickSize:1,levels:[{price:3,bid:3,ask:7}]}]],
    [1,[{known:2,tickSize:1,levels:[{price:3,bid:7,ask:13}]}]]]);
  assert.equal(footprintProfile(levels,0,1,1),null);
  assert.equal(footprintProfile(levels,0,1,2)[0].volume,30);
});
