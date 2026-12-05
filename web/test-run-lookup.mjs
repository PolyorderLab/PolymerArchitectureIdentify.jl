import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const elements=new Map();
function element(tag) {
  return {tag,value:"",children:[],dataset:{},attrs:{},events:{},
    append(...nodes){this.children.push(...nodes)},
    replaceChildren(...nodes){this.children=nodes},
    setAttribute(name,value){this.attrs[name]=value},
    addEventListener(name,callback){this.events[name]=callback}
  };
}
function get(id) {
  if (!elements.has(id)) elements.set(id,element(id));
  return elements.get(id);
}
globalThis.document={
  getElementById:get, createElement:element,
  createElementNS:(_,tag)=>element(tag), createTextNode:text=>({textContent:text})
};
await import("./recognize.mjs");

const real=process.argv.includes("--stdin");
const records=real?JSON.parse(readFileSync(0,"utf8")):[
  {id:5922,config:{system:{components:[{blocks:[
    {segment:"A",length:.15,ends:[1]},{segment:"A",length:.05,ends:[1]},
    {segment:"A",length:.05,ends:[2]},{segment:"B",length:.25,ends:[1,2]},
    {segment:"B",length:.50,ends:[2]}
  ]}]}}}
];
const pending=[];
globalThis.fetch=(url,{signal})=>new Promise(resolve=>pending.push({url,signal,resolve}));
const submit={preventDefault(){}};
function request(id) {
  get("run-id").value=String(id);
  return get("recognize-run").events.submit(submit);
}
const expected={5922:"CT1-(2A)B(A.B)",30238:"CT1-(2A.AB.B)"};
const stalled=request(321);
for (const record of records) {
  const task=request(record.id);
  assert.equal(pending.at(-1).url,"/api/runs/"+record.id);
  pending.at(-1).resolve({ok:true,json:async()=>record});
  await task;
  assert.equal(get("topology").textContent,expected[record.id]);
  assert.match(get("skeleton").textContent,/^CT1-.*X/);
  assert.match(get("fraction-summary").textContent,/合计 1/);
  assert.equal(get("run-record").href,"/api/runs/"+record.id);
  assert.equal(get("results").hidden,false);
  assert.equal(get("topology-graph").children[0].tag,"svg");
  assert.ok(get("code-parts").children.some(el=>el.tag==="button"));
}
assert.equal(pending[0].signal.aborted,true);
pending[0].resolve({ok:true,json:async()=>({id:321,config:{}})});
await stalled;
assert.equal(get("results").hidden,false);
const missing=request(99999);
pending.at(-1).resolve({ok:false,status:404});
await missing;
assert.match(get("status").textContent,/未找到/);
assert.equal(get("results").hidden,true);
get("blocks").value="0,1,A\n1,2,B";
get("recognize").events.submit(submit);
assert.equal(get("topology").textContent,"CT1-AB");
assert.equal(get("run-source").hidden,true);
console.log(`Run lookup scenarios passed for ${records.map(r=>r.id).join(", ")}`);
