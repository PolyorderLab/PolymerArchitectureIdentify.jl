import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {identify, identifyWithTrace, parseBlocks} from "./ct1.mjs";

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
          length: 0.65
          ends: ["N2", "N3"]
      type: "OTD"
`;
assert.deepEqual(identify(parseBlocks(yaml)), {topology_code:"CT1-AB", skeleton_code:"CT1-XX"});
assert.deepEqual(identifyWithTrace(parseBlocks(yaml)).fractions,{A:.35,B:.65,total:1});
assert.deepEqual(identifyWithTrace(parseBlocks("u,v,species,fraction\n1,2,A,0.3\n2,3,B,0.7")).fractions,
                 {A:.3,B:.7,total:1});
assert.equal(identifyWithTrace(parseBlocks("1,2,A\n2,3,B")).fractions,null);
for (const invalid of ["1,2,A,0.3\n2,3,B,0.6","1,2,A,0.3\n2,3,B","1,2,A,-0.1\n2,3,B,1",
                       "1,2,A,NaN\n2,3,B,1","1,2,A,\n2,3,B,1"]) {
  assert.throws(()=>identify(parseBlocks(invalid)), /分数/);
}
assert.throws(()=>parseBlocks(yaml+'    - type: "OTD"\n'), /一次识别一个/);
const numericEnds=[
  {segment:"A",length:0.15,ends:[1]}, {segment:"A",length:0.05,ends:[1]},
  {segment:"A",length:0.05,ends:[2]}, {segment:"B",length:0.25,ends:[1,2]},
  {segment:"B",length:0.5,ends:[2]}
];
assert.deepEqual(identify(parseBlocks(JSON.stringify({blocks:numericEnds}))),
                 {topology_code:"CT1-(2A)B(A.B)",skeleton_code:"CT1-(2X)X(2X)"});
assert.throws(()=>identify(parseBlocks(JSON.stringify({blocks:[
  {segment:"A",ends:[1]}, {segment:"B",ends:["1"]}
]}))),/树/);
assert.deepEqual(identify(parseBlocks("blocks:\n  - segment: A\n    ends: [1]\n  - segment: B\n    ends: [1]")),
                 {topology_code:"CT1-AB",skeleton_code:"CT1-XX"});

function checkTrace(record, expected) {
  const {graph,colored,skeleton}=identifyWithTrace(record);
  for (const [trace,code] of [[colored,expected.topology_code],[skeleton,expected.skeleton_code]]) {
    assert.equal(trace.code,code);
    assert.equal("CT1-"+trace.tokens.map(token=>token.text).join(""),code);
    const visited=new Map();
    for (const token of trace.tokens) {
      if (!/^[ABX]$/.test(token.text)) continue;
      for (const [u,v] of token.edges) {
        const label=graph.get(u).get(v);
        assert.ok(label);
        assert.equal(token.text,trace===skeleton?"X":trace.swap?(label==="A"?"B":"A"):label);
        if (!visited.has(u)) visited.set(u,new Set());
        if (!visited.has(v)) visited.set(v,new Set());
        assert.equal(visited.get(u).has(v),false);
        visited.get(u).add(v); visited.get(v).add(u);
      }
    }
    assert.equal([...visited.values()].reduce((sum,v)=>sum+v.size,0),2*record.edges.length);
    assert.ok(trace.spine.slice(1).every((v,i)=>graph.get(trace.spine[i]).has(v)));
  }
}

const branches=parseBlocks("0,1,B\n0,2,B\n0,3,B");
const starTrace=identifyWithTrace(branches).colored;
assert.equal(starTrace.swap,true);
assert.equal(starTrace.tokens.find(t=>t.text==="3").edges.length,3);
assert.equal(starTrace.tokens.find(t=>t.text==="A").edges.length,3);
checkTrace(branches,{topology_code:"CT1-(3A)",skeleton_code:"CT1-(3X)"});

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
    checkTrace({nodes,edges},expected);
    const swapped=edges.map(([u,v,c])=>[Number(n)+1-v,Number(n)+1-u,c==="A"?"B":"A"]).reverse();
    assert.deepEqual(identify({nodes:[...nodes].reverse(),edges:swapped}),expected,key);
  }
  console.log(`${input.length} atlas records, edge traces and their permuted A/B-swapped forms passed`);
}
