const mix=(a,b,t)=>a+(b-a)*t;
const line=(a,b,style)=>({points:[a,b],...style});
const byLength=(length,make)=>Array.from({length},(_,i)=>make(i));
const polar=(center,radius,angle)=>({x:center.x+radius*Math.cos(angle),y:center.y+radius*Math.sin(angle)});

function regression(item,g) {
  const pairs=[];
  for (let index=item.index;index<=Math.min(item.endIndex,g.cursor);index++) {
    const value=g.candles[index]?.close;
    if (Number.isFinite(value)) pairs.push([index-item.index,value]);
  }
  if (pairs.length<2) return [];
  const average=col=>pairs.reduce((sum,pair)=>sum+pair[col],0)/pairs.length;
  const mx=average(0),my=average(1);
  const covariance=pairs.reduce((sum,[x,y])=>sum+(x-mx)*(y-my),0);
  const variance=pairs.reduce((sum,[x])=>sum+(x-mx)**2,0);
  const slope=covariance/variance;
  const intercept=my-mx*slope;
  const deviation=Math.sqrt(pairs.reduce((sum,[x,y])=>sum+(y-intercept-slope*x)**2,0)/pairs.length);
  const last=pairs.at(-1)[0];
  return [-2,0,2].map(k=>line({x:g.x(item.index),y:g.y(intercept+deviation*k)},
    {x:g.x(item.index+last),y:g.y(intercept+slope*last+deviation*k)}));
}

function fork(tool,item,g,a,b,c) {
  const [first,second,third]=item.vertices;
  const middle={index:(second.index+third.index)/2,value:(second.value+third.value)/2};
  const start=tool==='modified-fork' ?
    {index:(first.index+second.index)/2,value:(first.value+second.value)/2} : first;
  if (middle.index===start.index) return [line(a,b),line(b,c)];
  const slope=(middle.value-start.value)/(middle.index-start.index);
  const direction=middle.index>start.index?1:-1;
  const edge=direction>0?g.right:g.left;
  const viewIndex=g.first+(edge-g.x(g.first))/g.cell;
  return [start,second,third].map(anchor=>line({x:g.x(anchor.index),y:g.y(anchor.value)},
    {x:edge,y:g.y(anchor.value+(viewIndex-anchor.index)*slope)}));
}

function project(tool,item,g) {
  const [from,to,base]=item.vertices;
  const low=Math.min(from.index,to.index),high=Math.min(Math.max(from.index,to.index),g.cursor);
  const source=g.candles[low];
  if (!source) return [];
  const shift=base.value-source.open;
  const paths=[];
  for(let index=low;index<=high && index<low+300;index++) {
    const price=g.candles[index];
    if (!price) continue;
    const x=g.x(base.index+(base.xOffset??0)+index-low);
    if (x<g.left-g.cell || x>g.right+g.cell) continue;
    if (tool==='price-projection') {
      paths.push({x,y:g.y(price.close+shift)});
      continue;
    }
    const color=price.close>=price.open?g.colors.up:g.colors.down;
    paths.push(line({x,y:g.y(price.high+shift)},{x,y:g.y(price.low+shift)},{color}));
    const body=g.cell*.30,open=g.y(price.open+shift),close=g.y(price.close+shift);
    paths.push({points:[{x:x-body,y:open},{x:x+body,y:open},{x:x+body,y:close},{x:x-body,y:close}],
      color,closed:true,fill:true,fillOpacity:.55});
  }
  return tool==='price-projection' ? [{points:paths}] : paths;
}

function arcs(tool,points) {
  const [a,b,c]=points;
  const radius=Math.hypot(b.x-a.x,b.y-a.y);
  const first=Math.atan2(b.y-a.y,b.x-a.x);
  if (tool==='fib-spiral') {
    const phi=(1+Math.sqrt(5))/2;
    return [{points:byLength(90,i=>polar(a,radius*phi**((i-89)/24),first+(i-89)*Math.PI/48))}];
  }
  const span=c?Math.atan2(c.y-a.y,c.x-a.x)-first:Math.PI;
  const rings=tool==='sector'?[1]:[.236,.382,.5,.618,.786,1];
  return rings.map(factor=>{
    const curve=byLength(32,i=>polar(a,radius*factor,first+span*i/31));
    if (tool==='sector') return {points:[a,...curve],closed:true,fill:true};
    return {points:curve};
  });
}

export function forecastPaths(tool,points,item,g) {
  const [a,b,c]=points;
  if (!b) return null;
  if (tool==='regression') return regression(item,g);
  if (['pitchfork','modified-fork'].includes(tool) && c) return fork(tool,item,g,a,b,c);
  if (['bar-pattern','price-projection'].includes(tool) && c) return project(tool,item,g);
  if (['fib-arcs','fib-spiral','fib-wedge','sector'].includes(tool)) return arcs(tool,points);
  if (tool==='fib-trend-time' && c) {
    return [0,1,2,3,5,8,13,21,34,55].map(factor=>{
      const x=c.x+(b.x-a.x)*factor;
      return line({x,y:g.top},{x,y:g.bottom});
    });
  }
  if (tool==='sine') {
    const half=Math.abs(b.x-a.x);
    if (half<3) return [line(a,b)];
    const periods=Math.max(1,Math.min(12,Math.ceil((g.right-a.x)/(2*half))));
    return [{points:byLength(24*periods+1,i=>{
      const t=i/24;
      return {x:a.x+2*half*t,y:mix(a.y,b.y,(1-Math.cos(t*2*Math.PI))/2)};
    })}];
  }
  return null;
}
