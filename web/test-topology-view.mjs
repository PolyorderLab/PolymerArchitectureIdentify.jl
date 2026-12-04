import assert from "node:assert/strict";
import {identifyWithTrace,parseBlocks} from "./ct1.mjs";
import {renderTopology} from "./topology-view.mjs";

function element(tag) {
  return {
    tag, children:[], dataset:{}, attrs:{}, events:{}, textContent:"",
    classList:new Set(),
    append(...nodes){this.children.push(...nodes)},
    replaceChildren(...nodes){this.children=nodes},
    setAttribute(key,value){this.attrs[key]=value},
    addEventListener(key,callback){this.events[key]=callback}
  };
}
globalThis.document = {
  createElement:element,
  createElementNS:(_,tag)=>element(tag),
  createTextNode:text=>({textContent:text})
};
const original=element;
document.createElementNS=(_,tag)=>{
  const el=original(tag);
  el.classList.remove=(...names)=>names.forEach(name=>el.classList.delete(name));
  return el;
};
const model=identifyWithTrace(parseBlocks("c,a,B\nc,b,B\nc,d,B"));
const view=element("div"), code=element("p"), status=element("p");
const reset=renderTopology(view,code,model.colored,model.graph,status);
const svg=view.children[0];
const edges=svg.children.filter(e=>e.attrs.class==="topology-edge");
assert.equal(edges.length,3);
assert.ok(svg.children.some(e=>e.attrs.class==="spine-center"));
assert.ok(edges.every(e=>e.children[0].attrs.class.includes("species-B")));
const letter=code.children.find(e=>e.textContent==="A");
letter.events.click();
assert.equal(letter.attrs["aria-pressed"],"true");
assert.ok(edges.every(e=>e.classList.has("highlight")));
assert.match(status.textContent,/3/);
for (const edge of edges) {
  edge.events.click();
  assert.equal(letter.attrs["aria-pressed"],"true");
  assert.ok(edge.classList.has("highlight"));
  assert.equal(edges.filter(e=>e.classList.has("highlight")).length,1);
}
edges[1].events.keydown({key:"Enter",preventDefault(){}});
assert.equal(edges[1].attrs["aria-pressed"],"true");
letter.events.click();
assert.ok(edges.every(e=>e.classList.has("highlight")));
reset();
assert.ok(edges.every(e=>!e.classList.has("highlight")));
const linear=identifyWithTrace(parseBlocks("a,b,A\nb,c,B"));
renderTopology(view,code,linear.colored,linear.graph,status);
const blocks=view.children[0].children.filter(e=>e.attrs.class==="topology-edge");
assert.ok(blocks.every(e=>e.children[0].attrs.class==="spine-band"));
code.children.find(e=>e.textContent==="B").events.click();
assert.equal(blocks.filter(e=>e.classList.has("highlight")).length,1);
assert.equal(blocks.filter(e=>e.classList.has("dim")).length,1);
console.log("SVG rendering, main spine and click highlighting passed");
