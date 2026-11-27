export const selectionDefaults = {
  object:true, objectDuration:470, objectOpacity:.28, objectBlur:1.5, objectColor:null,
  time:true, timeDuration:1450, timeOpacity:.12, timeColor:null,
  marker:true, markerHeight:45, markerOpacity:.19
};

export class SelectionEffects {
  constructor(canvas) {
    this.canvas=canvas;
    this.options={...selectionDefaults};
    this.reducedMotion=canvas.ownerDocument?.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)');
  }

  flashLayer(target) {
    if (this.layerAnimation) {
      this.layerAnimation.onfinish=null;
      this.layerAnimation.cancel();
      this.layerAnimation=null;
    }
    if (this.layer) this.layer.hidden=true;
    this.target=this.options.object && this.options.objectOpacity>0 && target && {id:target.id,pane:target.pane};
  }

  flashTime(index) {
    if (this.timeAnimation) {
      this.timeAnimation.onfinish=null;
      this.timeAnimation.cancel();
      this.timeAnimation=null;
    }
    if (this.time) this.time.hidden=true;
    this.bar=this.options.time && this.options.timeOpacity>0 && !this.reducedMotion?.matches ? index : null;
  }

  createOverlay(under=false) {
    const node=this.canvas.ownerDocument.createElement('div');
    node.hidden=true;
    node.setAttribute('aria-hidden','true');
    Object.assign(node.style,{position:'absolute',pointerEvents:'none',overflow:'hidden',opacity:'0'});
    if (under) this.canvas.before(node);
    else this.canvas.after(node);
    return node;
  }

  position(node,left,top,width,height) {
    Object.assign(node.style,{left:this.canvas.offsetLeft+left+'px',top:this.canvas.offsetTop+top+'px',
      width:width+'px',height:height+'px'});
  }

  animate(node,frames,duration,done) {
    node.hidden=false;
    const animation=node.animate(frames,{duration,fill:'both',easing:'ease-out'});
    animation.onfinish=()=>{
      node.hidden=true;
      animation.cancel();
      done();
    };
    return animation;
  }

  paintTime({left,right,top,bottom,cell},x,first,last,color) {
    if (this.bar==null || !this.canvas.parentElement) return;
    const start=Math.max(left,x(this.bar)-cell/2);
    const end=Math.min(right,x(this.bar)+cell/2);
    if (this.bar<first || this.bar>last || end<=start) {
      if (this.time) this.time.hidden=true;
      if (!this.timeAnimation) this.bar=null;
      return;
    }
    const node=this.time ??= this.createOverlay(true);
    node.dataset.selectionEffect='time';
    node.style.zIndex='0';
    this.position(node,start,top,end-start,bottom-top);
    node.style.background=this.options.timeColor ?? color;
    node.hidden=false;
    const opacity=this.options.timeOpacity;
    this.timeAnimation ??= this.animate(node,[{opacity},{opacity,offset:.30},{opacity:0}],this.options.timeDuration,()=>{
      this.timeAnimation=null;
      this.bar=null;
    });
  }

  paintLayer(panes,colors,dpi,draw) {
    if (!this.target || !this.canvas.parentElement) return;
    const {id,pane:panel}=this.target;
    const pane=panes.find(candidate=>candidate.id===panel);
    const layer=pane?.layers.find(candidate=>candidate.id===id);
    if (!pane || (id!=='candles' && !layer?.items.length)) {
      if (this.layer) this.layer.hidden=true;
      if (!this.layerAnimation) this.target=null;
      return;
    }
    if (!this.layer) {
      this.layer=this.createOverlay();
      this.layer.dataset.selectionEffect='object';
      this.layer.style.zIndex='2';
      this.mask=this.canvas.ownerDocument.createElement('canvas');
      Object.assign(this.mask.style,{display:'block',width:'100%',height:'100%',margin:'0'});
      this.layer.append(this.mask);
      this.maskContext=this.mask.getContext('2d');
    }
    const {left,top,right,bottom}=pane;
    const width=right-left,height=bottom-top;
    this.position(this.layer,left,top,width,height);
    this.layer.hidden=false;
    const scale=Math.min(2,dpi);
    const pixelWidth=Math.max(1,Math.round(width*scale));
    const pixelHeight=Math.max(1,Math.round(height*scale));
    if (this.mask.width!==pixelWidth) this.mask.width=pixelWidth;
    if (this.mask.height!==pixelHeight) this.mask.height=pixelHeight;
    const ctx=this.maskContext;
    ctx.setTransform(scale,0,0,scale,-left*scale,-top*scale);
    ctx.clearRect(left,top,width+1,height+1);
    ctx.textBaseline='middle';
    draw(ctx,pane,layer);
    ctx.save();
    ctx.globalCompositeOperation='source-in';
    const {objectColor,objectBlur,objectOpacity,objectDuration}=this.options;
    const color=objectColor ?? colors.signal;
    ctx.fillStyle=color;
    ctx.fillRect(left,top,width+1,height+1);
    ctx.restore();
    this.mask.style.filter=objectBlur>0 ? `drop-shadow(0 0 ${objectBlur}px ${color})` : 'none';
    this.layerAnimation ??= this.animate(this.layer,this.reducedMotion?.matches
      ? [{opacity:objectOpacity},{opacity:objectOpacity}]
      : [{opacity:objectOpacity*.55},{opacity:objectOpacity,offset:.17},{opacity:0}],objectDuration,()=>{
      this.layerAnimation=null;
      this.target=null;
    });
  }
}
