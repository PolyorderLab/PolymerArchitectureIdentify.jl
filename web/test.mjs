import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {identify, parseBlocks} from "./ct1.mjs";

assert.deepEqual(identify(parseBlocks("u,v,species\n0,1,A\n1,2,B")),
                 {topology_code:"CT1-AB", skeleton_code:"CT1-XX"});
assert.deepEqual(identify(parseBlocks("0\t1\tA\n0\t2\tA\n0\t3\tB")),
                 {topology_code:"CT1-(2A.B)", skeleton_code:"CT1-(3X)"});
assert.throws(()=>identify(parseBlocks("0,1,A\n1,0,B")), /重复/);
assert.throws(()=>identify(parseBlocks("0,1,A\n2,3,B")), /树/);
const blocks=[{segment:"A",length:0.35,ends:["J"]},{segment:"B",length:0.65,ends:["J"]}];
for (const data of [blocks,{blocks},{components:[{blocks}]},{system:{components:[{blocks}]}}]) {
  assert.deepEqual(identify(parseBlocks(JSON.stringify(data))),
                   {topology_code:"CT1-AB", skeleton_code:"CT1-XX"});
}
assert.throws(()=>parseBlocks(JSON.stringify({components:[{blocks},{blocks}]})), /一次识别一个/);
const yaml=`system:
  components:
    - blocks:
        - label: "b1"
          length: 0.35
          segment: "A"
          ends:
            - "N1"
            - "N2"
        - segment: "B"
          ends: ["N2", "N3"]
      type: "OTD"
`;
assert.deepEqual(identify(parseBlocks(yaml)), {topology_code:"CT1-AB", skeleton_code:"CT1-XX"});
assert.throws(()=>parseBlocks(yaml+'    - type: "OTD"\n'), /一次识别一个/);

if (process.argv[2]) {
  const input = readFileSync(process.argv[2],"ascii").trim().split(/\r?\n/);
  for (const line of input) {
    const [key,n,blocks,topology_code,skeleton_code] = line.split("\t");
    const edges = blocks.split(";").map(block=>{
      const [u,v,species]=block.split(",");
      return [Number(u),Number(v),species];
    });
    const nodes=Array.from({length:Number(n)},(_,i)=>i+1);
    const expected={topology_code,skeleton_code};
    assert.deepEqual(identify({nodes,edges}),expected,key);
    const swapped=edges.map(([u,v,c])=>[Number(n)+1-v,Number(n)+1-u,c==="A"?"B":"A"]).reverse();
    assert.deepEqual(identify({nodes:[...nodes].reverse(),edges:swapped}),expected,key);
  }
  console.log(`${input.length} atlas records and their permuted A/B-swapped forms passed`);
}
