import {parsePolymerYaml} from "./polymer-yaml.mjs?view=3";

const MAX_BLOCKS = 128;
const SWAP = { A: "B", B: "A" };
const FRACTION_TOLERANCE = 1e-6;

function fromPolymer(data) {
  const components = data.system?.components ?? data.components;
  if (components !== undefined && (!Array.isArray(components) || components.length !== 1)) {
    throw new Error("PAI 一次识别一个分子。请粘贴 components 中要识别的那一个分子对象。");
  }
  const molecule = components === undefined ? data : components[0];
  const blocks = Array.isArray(molecule) ? molecule : molecule?.blocks;
  if (!Array.isArray(blocks) || !blocks.length) {
    throw new Error("请输入 nodes/edges、分子的 blocks，或含一个分子组分的 Polyorder config.json。");
  }
  if (blocks.length > MAX_BLOCKS) throw new Error(`请输入 1–${MAX_BLOCKS} 个嵌段。`);
  const junctions = new Map(), nodes = [];
  function newNode() {
    nodes.push(nodes.length);
    return nodes.at(-1);
  }
  const edges = blocks.map((block, i) => {
    if (!Array.isArray(block?.ends) || block.ends.length > 2 ||
        block.ends.some(name => !(typeof name==="string" && name.trim()) && !Number.isSafeInteger(name))) {
      throw new Error(`第 ${i+1} 个嵌段的 ends 应包含零至两个连接点编号，编号可为整数或名称。`);
    }
    const ends = block.ends.map(name => {
      if (!junctions.has(name)) junctions.set(name,newNode());
      return junctions.get(name);
    });
    while (ends.length < 2) ends.push(newNode());
    const edge=[...ends,block.segment];
    const measures=["length","fraction"].filter(key=>Object.hasOwn(block,key));
    if (measures.length>1) throw new Error(`第 ${i+1} 个嵌段请只提供一种分数字段。`);
    if (measures.length) edge.push(block[measures[0]]);
    return edge;
  });
  return {nodes,edges};
}

export function parseBlocks(input) {
  const text = input.trim();
  if (!text) throw new Error("请输入嵌段连接表。");
  if (text.startsWith("{") || text.startsWith("[")) {
    const data = JSON.parse(text);
    if ("nodes" in data || "edges" in data) {
      if (!Array.isArray(data.nodes) || !Array.isArray(data.edges)) {
        throw new Error("连接表 JSON 必须同时包含 nodes 和 edges 数组。");
      }
      return data;
    }
    return fromPolymer(data);
  }
  if (/^\s*(?:- +)?(?:system|components|blocks):/m.test(text)) {
    return fromPolymer(parsePolymerYaml(text));
  }
  const edges = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    const trimmed=line.trim();
    const fields = trimmed.includes(",") ? trimmed.split(",").map(s=>s.trim())
                                          : trimmed.split(/\s+/);
    if (!edges.length && /^u,v,species(?:,(?:fraction|length))?$/i.test(fields.join(","))) continue;
    if (fields.length < 3 || fields.length > 4 || !fields[0] || !fields[1]) {
      throw new Error(`第 ${index + 1} 行应为 u, v, 组分，或再附一个嵌段分数。`);
    }
    edges.push(fields);
  }
  return { nodes: [...new Set(edges.flatMap(([u,v]) => [u,v]))], edges };
}

function graphOf({nodes, edges}) {
  if (!edges.length || edges.length > MAX_BLOCKS) throw new Error(`请输入 1–${MAX_BLOCKS} 个嵌段。`);
  if (nodes.some(node => !(typeof node === "string" || Number.isSafeInteger(node)))) {
    throw new Error("端点编号必须是字符串或整数。");
  }
  if (new Set(nodes).size !== nodes.length) throw new Error("端点编号重复。");
  const graph = new Map(nodes.map(node => [node,new Map()]));
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length < 3 || edge.length > 4) throw new Error("嵌段记录需要两个端点和组分。");
    const [u,v,label] = edge;
    if (!graph.has(u) || !graph.has(v)) throw new Error("嵌段引用了未声明的端点。");
    if (u === v || graph.get(u).has(v)) throw new Error("连接表中存在自环或重复嵌段。");
    if (label !== "A" && label !== "B") throw new Error("嵌段组分必须为大写 A 或 B。");
    graph.get(u).set(v,label);
    graph.get(v).set(u,label);
  }
  if (edges.length !== graph.size - 1) throw new Error("连接表必须是一棵树，边数应等于节点数减一。");
  const seen = new Set([nodes[0]]), stack = [nodes[0]];
  while (stack.length) {
    for (const v of graph.get(stack.pop()).keys()) {
      if (!seen.has(v)) { seen.add(v); stack.push(v); }
    }
  }
  if (seen.size !== graph.size) throw new Error("连接表含有彼此不连通的结构。");
  return graph;
}

export function validateFractions(edges) {
  if (!edges.some(edge=>edge.length===4)) return null;
  const bySpecies={A:0,B:0};
  for (const [i,edge] of edges.entries()) {
    if (edge.length!==4) throw new Error(`第 ${i+1} 个嵌段缺少分数。请为每个嵌段提供分数。`);
    const raw=edge[3];
    const value=typeof raw==="number" ? raw
      : typeof raw==="string" && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim())
        ? Number(raw) : NaN;
    if (!Number.isFinite(value) || value<=0 || value>1) {
      throw new Error(`第 ${i+1} 个嵌段的分数必须是大于 0 且不超过 1 的有限数值。`);
    }
    bySpecies[edge[2]]+=value;
  }
  const total=bySpecies.A+bySpecies.B;
  if (Math.abs(total-1)>FRACTION_TOLERANCE) {
    throw new Error(`嵌段分数之和为 ${Number(total.toPrecision(12))}，应为 1（允许误差 0.000001）。`);
  }
  return {total,...bySpecies};
}

function encode(graph, colored, detail = false) {
  const paint = (word, swap) => colored
    ? (swap ? word.replace(/[AB]/g, ch => SWAP[ch]) : word)
    : "X".repeat(word.length);
  const junctions = [...graph.keys()].filter(node => graph.get(node).size > 2);
  const exchanges = colored ? [false,true] : [false];
  function trace(u, v) {
    let word = graph.get(u).get(v);
    const vertices = [u,v];
    while (graph.get(v).size === 2) {
      const w = [...graph.get(v).keys()].find(neighbor => neighbor !== u);
      word += graph.get(v).get(w);
      vertices.push(w);
      [u,v] = [v,w];
    }
    return {end:v,word,vertices};
  }
  function letters({word,vertices}, swap) {
    return [...paint(word,swap)].map((text,i)=>({text, edges:[[vertices[i],vertices[i+1]]]}));
  }
  if (!junctions.length) {
    const tip = [...graph.keys()].find(node => graph.get(node).size === 1);
    const forward = trace(tip,graph.get(tip).keys().next().value);
    const reverse = {word:[...forward.word].reverse().join(""),vertices:[...forward.vertices].reverse()};
    const variants = [forward,reverse].flatMap(path =>
      exchanges.map(swap=>({code:paint(path.word,swap),path,swap})));
    const best = variants.reduce((a,b)=>b.code<a.code?b:a);
    return detail ? {code:"CT1-"+best.code, spine:best.path.vertices, swap:best.swap,
                     tokens:letters(best.path,best.swap)} : "CT1-"+best.code;
  }
  const links = new Map(), arms = new Map();
  for (const u of junctions) {
    links.set(u,new Map()); arms.set(u,[]);
    for (const v of graph.get(u).keys()) {
      const arm = trace(u,v);
      if (graph.get(arm.end).size === 1) arms.get(u).push(arm);
      else links.get(u).set(arm.end,arm);
    }
  }
  let paths = [], longest = 0;
  for (const tip of junctions) {
    if (links.get(tip).size > 1) continue;
    const work = [[tip,null,[tip]]];
    while (work.length) {
      const [site,parent,path] = work.pop();
      const children = [...links.get(site).keys()].filter(node=>node!==parent);
      if (children.length) {
        for (const child of children) work.push([child,site,[...path,child]]);
      } else if (path.length >= longest) {
        if (path.length > longest) { paths = []; longest = path.length; }
        paths.push(path);
      }
    }
  }
  function group(site, excluded, swap) {
    const words = arms.get(site).map(arm=>paint(arm.word,swap));
    for (const [v,arm] of links.get(site)) {
      if (!excluded.includes(v)) words.push(paint(arm.word,swap)+group(v,[site],swap));
    }
    const counts = new Map();
    for (const word of words.sort()) counts.set(word,(counts.get(word)||0)+1);
    return "(" + [...counts].map(([word,n])=>(n>1?n:"")+word).join(".") + ")";
  }
  const variants = paths.flatMap(path=>exchanges.map(swap=>({path,swap,code:path.map((site,i)=>
    group(site,path,swap) + (i+1<path.length ? paint(links.get(site).get(path[i+1]).word,swap) : "")
  ).join("")})));
  const {path,swap,code} = variants.reduce((a,b)=>b.code<a.code?b:a);
  if (!detail) return "CT1-" + code;

  const plain = text => ({text,edges:[]});
  function explainGroup(site, excluded) {
    const byWord=new Map();
    function add(tokens) {
      const word=tokens.map(token=>token.text).join("");
      if (!byWord.has(word)) byWord.set(word,[]);
      byWord.get(word).push(tokens);
    }
    for (const arm of arms.get(site)) add(letters(arm,swap));
    for (const [v,arm] of links.get(site)) {
      if (!excluded.includes(v)) add([...letters(arm,swap),...explainGroup(v,[site])]);
    }
    const parts=[];
    for (const word of [...byWord.keys()].sort()) {
      if (parts.length) parts.push(plain("."));
      const repetitions=byWord.get(word);
      const merged=repetitions[0].map((token,i)=>({
        text:token.text,edges:repetitions.flatMap(items=>items[i].edges)
      }));
      if (repetitions.length>1) parts.push({text:String(repetitions.length),edges:merged.flatMap(token=>token.edges)});
      parts.push(...merged);
    }
    return [{text:"(",edges:parts.flatMap(token=>token.edges)},...parts,plain(")")];
  }
  const spine=[path[0]], tokens=[];
  for (const [i,site] of path.entries()) {
    tokens.push(...explainGroup(site,path));
    if (i+1<path.length) {
      const arm=links.get(site).get(path[i+1]);
      spine.push(...arm.vertices.slice(1));
      tokens.push(...letters(arm,swap));
    }
  }
  if (tokens.map(token=>token.text).join("")!==code) throw new Error("CT1 图示无法匹配编号。");
  return {code:"CT1-"+code,spine,swap,tokens};
}

export function identify(record) {
  const graph = graphOf(record);
  validateFractions(record.edges);
  return { topology_code: encode(graph,true), skeleton_code: encode(graph,false) };
}

export function identifyWithTrace(record) {
  const graph=graphOf(record);
  const fractions=validateFractions(record.edges);
  return {graph, fractions, colored:encode(graph,true,true), skeleton:encode(graph,false,true)};
}
