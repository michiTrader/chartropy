import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir, mkdtemp, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const browser = process.argv[2];
if (!browser) throw new Error('Indica la ruta de un navegador Chromium.');
const output = resolve('dist/qa');
await mkdir(output,{recursive:true});
const profile = await mkdtemp(join(tmpdir(),'chartropy-qa-'));
const processHandle = spawn(browser,['--headless','--remote-debugging-port=0','--disable-extensions',
  '--disable-background-networking','--no-first-run','--user-data-dir='+profile,'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
let socket;
try {
  const endpoint = await new Promise((done,fail)=>{
    let log='';
    const timeout=setTimeout(()=>fail(new Error(log)),10000);
    processHandle.stderr.on('data',chunk=>{
      log+=chunk; const found=log.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if(found){clearTimeout(timeout);done(new URL(found[1]).host);}
    });
    processHandle.once('error',fail);
  });
  const tab=await (await fetch('http://'+endpoint+'/json/new?about:blank',{method:'PUT'})).json();
  socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  const pending=new Map(), errors=[]; let n=0;
  socket.onmessage=({data})=>{
    const msg=JSON.parse(data);
    if(msg.method==='Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description);
    pending.get(msg.id)?.(msg);
  };
  const send=(method,params={})=>new Promise((ok,fail)=>{
    const id=++n, timeout=setTimeout(()=>fail(new Error(method+' timeout')),12000);
    pending.set(id,msg=>{clearTimeout(timeout);pending.delete(id);msg.error?fail(Error(msg.error.message)):ok(msg.result);});
    socket.send(JSON.stringify({method,params,id}));
  });
  const page=async expression=>{
    const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    if(result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  async function wait(check) {
    for(let i=0;i<80;i++){if(await page(check)) return;await delay(100);}
    throw Error(check+' '+JSON.stringify(errors)+' '+await page("document.querySelector('#error')?.textContent"));
  }
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate',{url:process.argv[3] || pathToFileURL(resolve('dist/ChartTropy.html')).href});
  await wait("document.querySelector('#catalog')?.options.length===97");
  const change=(id,value)=>page(`(() => {const e=document.getElementById(${JSON.stringify(id)});e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change'));})()`);
  const pointer=async(type,x,y,pressed=false)=>send('Input.dispatchMouseEvent',{
    type,x,y,button:type==='mouseMoved'?'none':'left',buttons:pressed?1:0,clickCount:1});
  const click=async(x,y)=>{await pointer('mousePressed',x,y,true);await pointer('mouseReleased',x,y);};
  await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await page(`globalThis.bodies=[];globalThis.originalRect=CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect=function(x,y,w,h){
      if(this.canvas.id==='chart' && ['#b2c4db','#8b778e'].includes(this.fillStyle) && w>2 && w<22 && h>2){
        const r=this.canvas.getBoundingClientRect();bodies.push([r.x+x+w/2,r.y+y+h/2]);
      } return originalRect.call(this,x,y,w,h);
    };document.querySelector('#zoom-in').click();`);
  await wait('bodies.length>16');
  const [cx,cy]=await page('bodies[Math.floor(bodies.length*.6)]');
  await click(cx,cy);await click(cx,cy);
  await wait("document.querySelector('#editor').open && document.querySelector('#editor-title').textContent==='Apariencia del gráfico'");
  await page(`{const menu=document.querySelector('#editor-fields select');menu.value='Porcelana';menu.dispatchEvent(new Event('change'))}`);
  assert.equal(await page("getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()"),'#fdfdfd');
  await page(`{const menu=document.querySelector('#editor-fields select');menu.value='Grafito';menu.dispatchEvent(new Event('change'));document.querySelector('#editor').close();CanvasRenderingContext2D.prototype.fillRect=originalRect;}`);
  await change('drawing-tool','segment');
  await page("document.querySelector('#draw-zone').click()");
  await click(cx-75,cy+20);await click(cx+45,cy+42);
  await wait("document.querySelector('#layer-toggles').textContent.includes('Tendencia 1')");
  await page("document.querySelector('#layer-toggles .layer-row:last-child button').click();document.querySelector('#editor-fields button').click()");
  await wait("!document.querySelector('#finish-edit').hidden");
  await pointer('mousePressed',cx-75,cy+20,true);
  await pointer('mouseMoved',cx-55,cy+32,true);
  await pointer('mouseReleased',cx-55,cy+32);
  await page("document.querySelector('#finish-edit').click();document.querySelector('#undo-zone').click()");
  assert.ok(await page("document.querySelector('#undo-zone').hidden"));
  const paint=()=>page('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
  const chartImage=()=>page("document.querySelector('#chart').toDataURL()");
  const drag=async(x,y,dx,dy)=>{
    await pointer('mousePressed',x,y,true);
    await pointer('mouseMoved',x+dx,y+dy,true);
    await pointer('mouseReleased',x+dx,y+dy);
    await paint();
  };
  await page("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'m',bubbles:true}))");
  assert.equal(await page("document.querySelector('[aria-keyshortcuts=M]').getAttribute('aria-pressed')"),'true');
  await page("document.querySelector('[aria-keyshortcuts=P]').click()");
  await drag(cx-35,cy+16,80,50);
  assert.ok(await page("document.querySelector('#whiteboard').getContext('2d').getImageData(0,0,whiteboard.width,whiteboard.height).data.some((x,i)=>i%4===3&&x)"));
  await page("document.querySelector('[aria-keyshortcuts=P]').click();document.querySelector('[aria-keyshortcuts=U]').click()");
  assert.ok(await page("document.querySelector('#whiteboard').hidden"));
  await paint();
  const [l,t,w,h]=await page("(()=>{const r=document.querySelector('#chart').getBoundingClientRect();return [r.left,r.top,r.width,r.height]})()");
  let image=await chartImage();
  await drag(l+w-40,t+h*.45,0,65);
  assert.ok(await chartImage()!==image,'El arrastre del eje de precios debe cambiar la escala');
  image=await chartImage();
  await drag(l+w*.60,t+h-13,58,0);
  assert.ok(await chartImage()!==image,'El arrastre del eje de tiempo debe cambiar la escala');
  const oldWidth=await page("document.querySelector('.chart-window').offsetWidth");
  await page("document.querySelector('.window-resize').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}))");
  assert.ok(await page("document.querySelector('.chart-window').offsetWidth") > oldWidth);
  await change('superimpose','300000');
  assert.equal(await page("document.querySelector('#higher-only').disabled"),false);
  await page("document.querySelector('#higher-only').click()");
  await paint();
  await page("document.querySelector('#higher-only').click()");
  await paint();
  image=await chartImage();
  await change('chart-style','hidden');
  await paint();
  assert.ok(await chartImage()!==image,'Ocultar la serie base debe conservar las demás capas y quitar las velas');
  await change('chart-style','candle');
  await change('catalog','ZigZag');
  await wait("document.querySelector('#instrument').textContent.startsWith('ZigZag')");
  await page("document.querySelector('.layer-row button').click()");
  await page(`{const field=[...document.querySelectorAll('#editor select')].find(s=>s.querySelector('[value=origin]'));field.value='origin';field.dispatchEvent(new Event('change'));}`);
  assert.ok(await page("!document.querySelector('#pivot-warning').hidden"));
  await page("document.querySelector('#editor').close()");
  await paint();
  const zig=await send('Page.captureScreenshot',{format:'png'});
  await writeFile(join(output,'ZigZag-1280.png'),Buffer.from(zig.data,'base64'));
  {
    const compute=await page("Boolean(document.querySelector('meta[name=chartropy-compute]'))");
    await change('catalog','RSI');
    await wait("document.querySelector('#instrument').textContent.startsWith('RSI')");
    assert.equal(await page("document.querySelectorAll('.layer-row').length"),1);
    await page("document.querySelector('.layer-row button').click()");
    assert.equal(await page("[...document.querySelectorAll('#editor-fields label')].filter(l=>l.textContent.startsWith('Nivel')).length"),2);
    await page(`{const input=document.querySelector('#editor-fields input[type=number]');input.value=7;input.dispatchEvent(new Event('change'));if(${compute}) document.querySelector('#editor-fields button').click();}`);
    if (compute) await wait("document.querySelector('#editor-fields input[type=number]').value==='7' && !document.querySelector('#editor-fields button').disabled");
    else await wait("document.querySelector('#editor-fields input[type=number]').value==='7'");
    await page(`{const input=[...document.querySelectorAll('#editor-fields label')].find(l=>l.textContent.startsWith('Nivel')).querySelector('input');input.value=75;input.dispatchEvent(new Event('change'));}`);
    await paint();
    await page("document.querySelector('#editor').close()");
  }
  for(const width of [1280,390]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500});
    for(const name of ['Heatmap','Footprint','TEMA','stress','dense']){
      await change(name==='TEMA'?'catalog':'example',name);
      await wait(`document.querySelector('#instrument').textContent.startsWith(${JSON.stringify(name==='stress'?'Carga combinada':name==='dense'?'Carga máxima':name)})`);
      await page('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      assert.ok(await page('document.documentElement.scrollWidth<=innerWidth'));
      if(name==='Footprint') {
        assert.ok(await page("document.querySelectorAll('#footprint-detail tr').length>3"));
        assert.match(await page("document.querySelector('#footprint-detail').textContent"),/POC/);
      }
      if(name==='TEMA'){
        await page("document.querySelector('.layer-row button').click()");
        await page("{const p=document.querySelector('#editor input[type=number]');p.value=12;p.dispatchEvent(new Event('change'));document.querySelector('#editor').close()}");
        assert.match(await page("document.querySelector('#layer-toggles').textContent"),/TEMA 12/);
      }
      if(name==='stress' || name==='dense'){
        await page("document.querySelector('#run-bench').click()");
        await wait("document.querySelector('#bench-result').textContent.includes('180 cuadros')");
        console.log(width,name,await page("document.querySelector('#bench-result').textContent"));
      }
      if(['Heatmap','Footprint','stress'].includes(name)){
        const shot=await send('Page.captureScreenshot',{format:'png'});
        await writeFile(join(output,name+'-'+width+'.png'),Buffer.from(shot.data,'base64'));
      }
    }
  }
  if(process.argv.includes('--gallery')){
    await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
    const names=await page("Array.from(document.querySelector('#catalog').options,o=>o.value).filter(Boolean)");
    for(let number=0;number<names.length;number++){
      const name=names[number];
      await change('catalog',name);
      await wait("document.querySelector('#instrument').textContent.startsWith("+JSON.stringify(name+' ·')+")");
      await page('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      if(number%16===0) await page("globalThis.sheet=document.createElement('canvas');sheet.width=1200;sheet.height=720");
      const data=await page(`(()=>{
        const ctx=sheet.getContext('2d'), x=${number%4}*300,y=${Math.floor(number%16/4)}*180;
        ctx.fillStyle='#191c22';ctx.fillRect(x,y,300,180);
        ctx.drawImage(document.querySelector('#chart'),x,y+24,300,156);
        ctx.fillStyle='#e7eaf1';ctx.font='bold 14px system-ui';ctx.fillText(${JSON.stringify(name)},x+8,y+17);
        return ${number%16===15 || number===names.length-1} ? sheet.toDataURL().split(',')[1] : null;
      })()`);
      if(data) await writeFile(join(output,'catalog-'+(1+Math.floor(number/16))+'.png'),Buffer.from(data,'base64'));
    }
    console.log(names.length+' vistas individuales dibujadas y capturadas.');
  }
  assert.deepEqual(errors,[]);
} finally {socket?.close();processHandle.kill();}
