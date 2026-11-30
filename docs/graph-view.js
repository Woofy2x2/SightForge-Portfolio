import {tools} from './vision.js';
import {symbols} from './editor/node-symbols.js';

const canvas = document.querySelector('#canvas');
const world = document.querySelector('#world');
const layer = document.querySelector('#nodes');
const wires = document.querySelector('#wires');
const view = {x:0,y:0,scale:1};
let armed = null;
let pointer = null;
let draggedPort = false;

export function symbol(type) {
  return '<span class="nicon"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+symbols[type]+'</svg></span>';
}
function action(name, icon, title, cls='') {
  return '<button class="'+cls+'" data-action="'+name+'" data-icon="'+icon+'" data-icon-only title="'+title+'" aria-label="'+title+'"></button>';
}
function port(node, side) {
  return '<div class="prow '+side+'"><span class="pl">image<small>image</small></span><button class="port '+side+'" data-type="image" data-port="'+side+'" aria-label="'+tools[node.type].name+' image '+(side==='in'?'input':'output')+'"></button></div>';
}
function applyView() {
  world.style.transform='translate('+view.x+'px,'+view.y+'px) scale('+view.scale+')';
  canvas.style.backgroundPosition='0 0,'+view.x+'px '+view.y+'px';
  canvas.style.backgroundSize='auto,'+(24*view.scale)+'px '+(24*view.scale)+'px';
}
export function zoom(factor, x=canvas.clientWidth/2, y=canvas.clientHeight/2) {
  const s=Math.max(.25, Math.min(2.25,view.scale*factor));
  view.x=x-(x-view.x)*s/view.scale; view.y=y-(y-view.y)*s/view.scale;
  view.scale=s; applyView();
}
export function fit() {
  const cards=[...layer.children];
  if (!cards.length) return;
  const left=Math.min(...cards.map(e=>e.offsetLeft)), right=Math.max(...cards.map(e=>e.offsetLeft+e.offsetWidth));
  const top=Math.min(...cards.map(e=>e.offsetTop)), bottom=Math.max(...cards.map(e=>e.offsetTop+e.offsetHeight));
  const w=canvas.clientWidth, h=canvas.clientHeight;
  view.scale=Math.max(.20,Math.min(1.18,(w-44)/(right-left),(h-98)/(bottom-top)));
  view.x=(w-(right-left)*view.scale)/2-left*view.scale;
  view.y=(h-(bottom-top)*view.scale)/2-top*view.scale;
  applyView();
}
export function frame(id) {
  if(canvas.clientWidth>=540) {fit();return;}
  const card=layer.querySelector('[data-id="'+id+'"]');
  if(!card) {fit();return;}
  view.scale=Math.min(1,(canvas.clientWidth-32)/card.offsetWidth,(canvas.clientHeight-90)/card.offsetHeight);
  view.x=canvas.clientWidth/2-(card.offsetLeft+card.offsetWidth/2)*view.scale;
  view.y=canvas.clientHeight/2-(card.offsetTop+card.offsetHeight/2)*view.scale;
  applyView();
}
function wirePath(a,b) {
  const bend=Math.max(32,Math.abs(b.x-a.x)*.48);
  return 'M'+a.x+' '+a.y+' C'+(a.x+bend)+' '+a.y+' '+(b.x-bend)+' '+b.y+' '+b.x+' '+b.y;
}
function endpoint(id,side) {
  const p=layer.querySelector('[data-id="'+id+'"] .port.'+side);
  if (!p) return null;
  const r=p.getBoundingClientRect(), w=world.getBoundingClientRect();
  return {x:(r.left+r.width/2-w.left)/view.scale,y:(r.top+r.height/2-w.top)/view.scale};
}

export function createGraphView(state,actions) {
  function drawWires() {
    let html='';
    for(const node of state.graph) {
      const a=endpoint(node.input,'out'), b=endpoint(node.id,'in');
      if(!a || !b) continue;
      const d=wirePath(a,b);
      html+='<g><path class="hit" data-target="'+node.id+'" d="'+d+'"><title>Disconnect wire</title></path><path class="wire" d="'+d+'"/></g>';
    }
    wires.innerHTML=html;
  }
  function card(node) {
    const spec=tools[node.type];
    const e=document.createElement('article');
    e.className='node'; e.dataset.id=node.id; e.setAttribute('aria-label',spec.name);
    e.style.left=node.x+'px'; e.style.top=node.y+'px'; e.style.setProperty('--cat',spec.color);
    const param=spec.param ? '<div class="params"><label>'+spec.param+'<input type="number" aria-label="'+spec.param+'" min="'+spec.min+'" max="'+spec.max+'" value="'+node.value+'"></label></div>' : '';
    const open=node.type==='start'?'<button class="props-btn" data-action="open" data-icon="folder">Open image</button>':
      param?'<button class="props-btn" data-action="props" data-icon="settings" aria-expanded="'+Boolean(node.props)+'">Properties</button>':'';
    const del=node.type==='start'?'':action('remove','delete','Remove node','rbtn');
    e.innerHTML='<div class="nh">'+symbol(node.type)+'<span class="nt">'+spec.name+'</span>'+action('run','play','Run and view node','rbtn rbtn-run')+del+'</div>'+
      '<div class="nb">'+port(node,'out')+(node.type==='start'?'':port(node,'in'))+'</div>'+
      '<div class="node-meta"><span class="nid">#'+node.id+'</span><span class="node-status"></span>'+action('view','eye','View node output','eye')+'</div>'+
      '<div class="nf">Ready</div><div class="node-props">'+param+'</div>'+(open?'<footer>'+open+'</footer>':'');
    e.classList.toggle('props-open',Boolean(node.props));
    return e;
  }
  function paint() {
    for (const el of layer.children) {
      const id=Number(el.dataset.id), result=state.results.get(id);
      const on=id===state.selected;
      el.classList.toggle('sel',on); el.classList.toggle('r-ok',Boolean(result?.image));
      const status=el.querySelector('.node-status');
      status.dataset.state=result?.image?'pass':'idle';
      status.textContent=result?.image?'✓ OK':'';
      el.querySelector('.eye').classList.toggle('on',on);
      const note=el.querySelector('.nf'); note.textContent=result?.text || 'Ready';
      note.classList.toggle('pending',!result?.image);
      el.querySelector('.port.out').classList.toggle('armed',id===armed);
    }
  }
  function render() {
    layer.replaceChildren(...state.graph.map(card)); drawWires(); paint();
  }
  function choosePort(id,side) {
    if(side==='out') {
      armed=armed===id?null:id;
      actions.message(armed?'Choose an image input to connect.':'Connection canceled.');
    } else if(armed!==null) {
      const source=armed; armed=null; actions.connect(source,id);
    } else { actions.message('Choose an output port first.'); }
    paint();
  }
  canvas.addEventListener('click',ev=>{
    const p=ev.target.closest('[data-port]');
    const el=ev.target.closest('.node');
    const id=el?Number(el.dataset.id):null;
    if(p) { if(!draggedPort) choosePort(id,p.dataset.port); return; }
    const hit=ev.target.closest('.hit');
    if(hit) { actions.disconnect(Number(hit.dataset.target));return; }
    if(!el || ev.target.closest('input')) return;
    const which=ev.target.closest('[data-action]')?.dataset.action;
    if(which==='remove') actions.remove(id);
    else if(which==='open') actions.open();
    else if(which==='props') {
      const n=state.graph.find(n=>n.id===id); n.props=!n.props;
      el.classList.toggle('props-open',n.props);
      el.querySelector('[data-action=props]').setAttribute('aria-expanded',n.props); drawWires();
    } else { actions.select(id); if(which==='run') actions.run(); }
  });
  layer.addEventListener('change',ev=>{
    if(ev.target.type!=='number') return;
    const n=state.graph.find(n=>n.id===Number(ev.target.closest('.node').dataset.id));
    const t=tools[n.type], raw=ev.target.valueAsNumber;
    n.value=Number.isFinite(raw)?Math.max(t.min,Math.min(t.max,Math.round(raw))):t.value;
    ev.target.value=n.value; actions.run();
  });
  canvas.addEventListener('pointerdown',ev=>{
    if(ev.button!==0 || pointer) return;
    const p=ev.target.closest('[data-port]'), header=ev.target.closest('.nh');
    if(!p && ev.target.closest('button,input,.node-props,.hit,#run-toolbar,#canvas-tools')) return;
    const el=ev.target.closest('.node');
    if(el && !p && !header) return;
    draggedPort=false;
    pointer={id:ev.pointerId,sx:ev.clientX,sy:ev.clientY,x:ev.clientX,y:ev.clientY,el,p};
    // Keep the original click target. Capture only when the gesture becomes a drag.
  });
  window.addEventListener('pointermove',ev=>{
    const g=pointer;
    if(!g || ev.pointerId!==g.id) return;
    if(!g.moved && Math.hypot(ev.clientX-g.sx,ev.clientY-g.sy)<4) return;
    g.moved=true;
    const dx=ev.clientX-g.x, dy=ev.clientY-g.y;
    g.x=ev.clientX; g.y=ev.clientY;
    if(g.p) {
      if(g.p.dataset.port==='out') { armed=Number(g.el.dataset.id); paint(); }
    } else if(g.el) {
      const n=state.graph.find(n=>n.id===Number(g.el.dataset.id));
      n.x+=dx/view.scale; n.y+=dy/view.scale;
      g.el.style.left=n.x+'px'; g.el.style.top=n.y+'px'; drawWires();
    } else { view.x+=dx; view.y+=dy; applyView(); }
  });
  function release(ev) {
    if(!pointer || ev.pointerId!==pointer.id) return;
    if(pointer.p && pointer.moved) {
      draggedPort=true;
      const target=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.port.in');
      if(ev.type==='pointerup' && target && pointer.p.dataset.port==='out') choosePort(Number(target.closest('.node').dataset.id),'in');
      else { armed=null; paint(); }
      setTimeout(()=>{draggedPort=false;},0);
    }
    pointer=null;
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);
  canvas.addEventListener('wheel',ev=>{
    ev.preventDefault();
    const r=canvas.getBoundingClientRect();
    zoom(Math.exp(-ev.deltaY*.0015),ev.clientX-r.left,ev.clientY-r.top);
  },{passive:false});
  return {render,paint,drawWires,cancel(){armed=null;paint();}};
}
