// Adapt the pinned single-file build for same-origin loading and a strict script CSP.
// Usage: node tools/prepare-opencv.mjs <downloaded-opencv.js>
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';

const directory=new URL('../docs/vendor/',import.meta.url);
const upstream=await readFile(process.argv[2]);
assert.equal(createHash('sha256').update(upstream).digest('hex'),'5ad229d2666fce6803a3af4a569121bd6da8d09d5c164dbafb0d7f758460c25e');
let js=upstream.toString();
const encoded=js.match(/function findWasmBinary\(\)\{var f="data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)";return f\}/);
assert.ok(encoded);
await writeFile(new URL('opencv.wasm',directory),Buffer.from(encoded[1],'base64'));
js=js.replace(encoded[0],'function findWasmBinary(){return scriptDirectory+"opencv.wasm"}');
js=js.replace('return Promise.resolve().then(()=>getBinarySync(binaryFile))','return readAsync(binaryFile)');

// Bind C++ arguments directly using the registered Embind types. The upstream
// factories construct equivalent JavaScript functions from source strings.
function craftInvokerFunction(humanName,types,classType,invoke,target,isAsync) {
  if(isAsync) throw new Error('Unexpected asynchronous binding in this OpenCV build.');
  const method=types[1]!==null && classType!==null;
  return createNamedFunction(humanName,function(...values) {
    if(values.length!==types.length-2) throwBindingError(humanName+' expects '+(types.length-2)+' arguments');
    const wired=[], cleanup=[];
    function convert(type,value) {wired.push(type.toWireType(cleanup,value));}
    try {
      if(method) convert(types[1],this);
      for(let i=0;i<values.length;i++) convert(types[i+2],values[i]);
      const result=invoke(target,...wired);
      if(types[0].name!=='void') return types[0].fromWireType(result);
    } finally {runDestructors(cleanup);}
  });
}
function methodCaller(count,address,kind) {
  const [result,...types]=emval_lookupTypes(count,address);
  return emval_addMethodCaller(function(object,fn,destructors,args) {
    const values=[];
    for(const type of types) {
      values.push(type.readValueFromPointer(args));
      args+=type.argPackAdvance;
    }
    const value=kind===1?Reflect.construct(fn,values):Reflect.apply(fn,object,values);
    if(!result.isVoid) return emval_returnValue(result,destructors,value);
  });
}
function replaceRange(begin,end,text) {
  const from=js.indexOf(begin), to=js.indexOf(end,from);
  assert.ok(from>=0 && to>from);
  js=js.slice(0,from)+text+js.slice(to);
}
replaceRange('function newFunc(constructor,argumentList)','var heap32VectorToArray',craftInvokerFunction.toString());
replaceRange('var __emval_get_method_caller=', 'var __emval_get_property=', 'var __emval_get_method_caller='+methodCaller.toString()+';');
await writeFile(new URL('opencv.js',directory),'/* OpenCV 4.11.0 · Apache-2.0 · adapted for CSP, see README.md */\n'+js);
