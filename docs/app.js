import {tools,execute} from './vision.js';
import {sampleImage,readImage} from './sample.js';
import {createGraphView,fit,frame,zoom,symbol} from './graph-view.js';

const $=selector=>document.querySelector(selector);
const state={graph:[],results:new Map(),selected:3};
let api, source, nextId, sourceName, showRaw=false, fileRequest=0;
const library=$('#nlist');
const preview=$('#preview');

function message(text,kind='ready') {
  $('#message').textContent=text;
  $('#lamp').className=kind;
}
function display() {
  const n=state.graph.find(n=>n.id===state.selected);
  const r=state.results.get(state.selected);
  const showSource=showRaw || !api;
  const image=showSource?source:r?.image;
  const ctx=preview.getContext('2d');
  preview.width=image?.width || source.width;
  preview.height=image?.height || source.height;
  if(image) ctx.drawImage(image,0,0);
  $('#stage').textContent=showSource?sourceName:tools[n.type].name;
  $('#dim').textContent=image?image.width+' × '+image.height+' px':'';
  $('#raw').setAttribute('aria-pressed',showRaw);
  $('#output').setAttribute('aria-pressed',!showRaw);
  $('#object-count').textContent=!showRaw && r?.objects?r.text:'';
  const details=$('#details');
  details.replaceChildren();
  if(!showRaw && r?.objects?.length) {
    const t=document.createElement('table');
    t.innerHTML='<thead><tr><th>Object</th><th title="Area enclosed by the external contour, including holes">Outer area (px²)</th><th>Size (px)</th></tr></thead>';
    const body=t.createTBody();
    r.objects.forEach(({area,box},index)=>{
      const row=body.insertRow();
      for(const val of [String(index+1).padStart(2,'0'),Math.round(area).toLocaleString('en-US'),box.width+' × '+box.height]) row.insertCell().textContent=val;
    });
    details.append(t);
    if(r.count>r.objects.length) details.append('Showing the first '+r.objects.length+' objects.');
  } else {
    const p=document.createElement('p');
    p.textContent=showRaw?sourceName+' · '+source.width+' × '+source.height+' px':r?.text || (api?'Ready to run.':'Loading OpenCV…');
    details.append(p);
  }
  $('#graph-stats').textContent=state.graph.length+' nodes · '+state.graph.filter(n=>n.input!=null).length+' links';
}
function run() {
  if(!api) return;
  try {
    const begin=performance.now();
    state.results=execute(api,state.graph,source);
    const missing=[...state.results.values()].filter(r=>!r.image).length;
    message(missing?missing+' disconnected node'+(missing===1?'':'s')+'. Connect an image input.':'Run complete · '+Math.round(performance.now()-begin)+' ms',missing?'':'ready');
  } catch(err) {
    state.results.clear(); message('Run failed · '+(err.message || String(err)),'error');
  }
  graphView.paint(); display();
}
function select(id) {
  state.selected=id; showRaw=false; graphView.paint(); display();
}
function palette(open) {
  document.body.classList.toggle('no-side',!open);
  $('#palette-toggle').classList.toggle('on',open);
  $('#palette-toggle').setAttribute('aria-expanded',open);
  if(open) $('#search').focus();
}
function add(type) {
  if(state.graph.length>=24) {message('This demo supports 24 nodes.','');return;}
  const parent=state.graph.find(n=>n.id===state.selected);
  const node={id:nextId++,type,value:tools[type].value,input:parent.id,x:parent.x+274,y:parent.y};
  while(state.graph.some(n=>Math.abs(n.x-node.x)<235 && Math.abs(n.y-node.y)<175)) node.y+=180;
  state.graph.push(node); state.selected=node.id; showRaw=false;
  palette(false); graphView.render(); frame(node.id); run(); display();
}
function remove(id) {
  if(state.graph.find(n=>n.id===id)?.type==='start') return;
  state.graph=state.graph.filter(n=>n.id!==id);
  for(const n of state.graph) if(n.input===id) n.input=null;
  if(state.selected===id) state.selected=state.graph[0].id;
  graphView.cancel(); graphView.render(); run(); display();
}
function connect(id,target) {
  const node=state.graph.find(n=>n.id===target);
  if(!node || node.type==='start') return;
  let p=state.graph.find(n=>n.id===id);
  if(!p) return;
  while(p) {
    if(p.id===target) {message('A connection cannot form a cycle.','');return;}
    p=state.graph.find(n=>n.id===p.input);
  }
  node.input=id; graphView.drawWires(); run(); display();
}
function disconnect(id) {
  state.graph.find(n=>n.id===id).input=null;
  graphView.drawWires(); run(); display();
}
function openImage() { $('#upload').click(); }
const graphView=createGraphView(state,{run,select,connect,disconnect,remove,open:openImage,message});
function reset() {
  ++fileRequest;
  source=sampleImage(); sourceName='Washer sample';
  $('#project').textContent='Washer inspection'; nextId=4;
  state.graph=[{id:1,type:'start',x:0,y:0,input:null},
    {id:2,type:'threshold',x:277,y:100,input:1,value:105,props:true},
    {id:3,type:'contours',x:554,y:220,input:2,value:400}];
  state.selected=3; state.results.clear(); showRaw=false;
  graphView.cancel(); palette(false); graphView.render(); frame(2);
  run(); display();
}
function listNodes() {
  const q=$('#search').value.trim().toLowerCase(); library.replaceChildren();
  let group='';
  for(const [type, spec] of Object.entries(tools)) {
    if(type==='start' || !(spec.name+' '+spec.category).toLowerCase().includes(q)) continue;
    if(group!==spec.category) {
      group=spec.category; const label=document.createElement('div');label.className='mcat';
      label.textContent=group;library.append(label);
    }
    const button=document.createElement('button'); button.className='mit';
    button.style.setProperty('--cat',spec.color); button.dataset.type=type;
    button.innerHTML=symbol(type)+'<span class="mit-body"><b>'+spec.name+'</b><small>'+spec.description+'</small></span>';
    button.onclick=()=>add(type);library.append(button);
  }
  if(!library.children.length) library.textContent='No matching nodes.';
}
$('#brun').onclick=run;
$('#open').onclick=openImage;
$('#reset').onclick=reset;
$('#fit').onclick=fit;
$('#zoom-in').onclick=()=>zoom(1.25);
$('#zoom-out').onclick=()=>zoom(.8);
$('#raw').onclick=()=>{showRaw=true;display();};
$('#output').onclick=()=>{showRaw=false;display();};
$('#palette-toggle').onclick=()=>palette(document.body.classList.contains('no-side'));
$('#add').onclick=()=>palette(true);
$('#close-palette').onclick=()=>palette(false);
$('#search').oninput=listNodes;
$('#search').onkeydown=ev=>{if(ev.key==='Enter') library.querySelector('button')?.click();};
$('#help').onclick=()=>$('#guide').showModal();
$('#close-help').onclick=()=>$('#guide').close();
$('#upload').onchange=async ev=>{
  const file=ev.target.files[0];if(!file) return;
  ev.target.value=''; const req=++fileRequest;
  try {
    const image=await readImage(file); if(req!==fileRequest) return;
    source=image; sourceName=file.name; $('#project').textContent=sourceName;
    run(); display();
  } catch { if(req===fileRequest) message('Could not open the image. Choose a PNG, JPEG, WebP or BMP under 20 MB.','error'); }
};
window.addEventListener('keydown',ev=>{
  if($('#guide').open) return;
  if(ev.key==='Escape'){graphView.cancel();palette(false);return;}
  if(ev.ctrlKey && ev.key==='Enter'){ev.preventDefault();run();return;}
  if(ev.target.matches('input,textarea,select')) return;
  if(ev.key==='Delete'){ev.preventDefault();remove(state.selected);}
});
listNodes(); reset();
new ResizeObserver(()=>frame(state.selected===3 && state.graph.some(n=>n.id===2)?2:state.selected)).observe($('#pane-code'));

function failed() {
  $('#brun').disabled=true; message('OpenCV could not start. Reload the page to retry.','error');
  $('#details').textContent='The browser could not load the OpenCV WebAssembly runtime.';
}
const script=document.createElement('script');
script.src='vendor/opencv.js';
script.onload=async()=>{
  try {
    api=await window.cv;
    if(typeof api?.Mat!=='function') throw new Error('OpenCV did not initialize.');
    $('#brun').disabled=false; run();
  } catch (error) {console.error('OpenCV initialization failed',error); failed();}
};
script.onerror=failed;
document.head.append(script);
