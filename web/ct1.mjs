import {parsePolymerYaml} from "./polymer-yaml.mjs";

const MAX_BLOCKS = 128;
const SWAP = { A: "B", B: "A" };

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
        block.ends.some(name => typeof name !== "string" || !name.trim())) {
      throw new Error(`第 ${i+1} 个嵌段的 ends 应为含零至两个连接点名称的数组。`);
    }
    const ends = block.ends.map(name => {
      if (!junctions.has(name)) junctions.set(name,newNode());
      return junctions.get(name);
    });
    while (ends.length < 2) ends.push(newNode());
    return [...ends,block.segment];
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
    const fields = line.trim().split(/[,\t ]+/);
    if (!edges.length && fields.join(",").toLowerCase() === "u,v,species") continue;
    if (fields.length !== 3) throw new Error(`第 ${index + 1} 行应为 u, v, A 或 u, v, B。`);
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

function encode(graph, colored) {
  const paint = (word, swap) => colored
    ? (swap ? word.replace(/[AB]/g, ch => SWAP[ch]) : word)
    : "X".repeat(word.length);
  const junctions = [...graph.keys()].filter(node => graph.get(node).size > 2);
  const exchanges = colored ? [false,true] : [false];
  function trace(u, v) {
    let word = graph.get(u).get(v);
    while (graph.get(v).size === 2) {
      const w = [...graph.get(v).keys()].find(neighbor => neighbor !== u);
      word += graph.get(v).get(w);
      [u,v] = [v,w];
    }
    return [v,word];
  }
  if (!junctions.length) {
    const tip = [...graph.keys()].find(node => graph.get(node).size === 1);
    const [,word] = trace(tip,graph.get(tip).keys().next().value);
    const variants = [word,[...word].reverse().join("")].flatMap(w => exchanges.map(swap=>paint(w,swap)));
    return "CT1-" + variants.sort()[0];
  }
  const links = new Map(), arms = new Map();
  for (const u of junctions) {
    links.set(u,new Map()); arms.set(u,[]);
    for (const v of graph.get(u).keys()) {
      const [end,word] = trace(u,v);
      if (graph.get(end).size === 1) arms.get(u).push(word);
      else links.get(u).set(end,word);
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
    const words = arms.get(site).map(word=>paint(word,swap));
    for (const [v,word] of links.get(site)) {
      if (!excluded.includes(v)) words.push(paint(word,swap)+group(v,[site],swap));
    }
    const counts = new Map();
    for (const word of words.sort()) counts.set(word,(counts.get(word)||0)+1);
    return "(" + [...counts].map(([word,n])=>(n>1?n:"")+word).join(".") + ")";
  }
  const variants = paths.flatMap(path=>exchanges.map(swap=>path.map((site,i)=>
    group(site,path,swap) + (i+1<path.length ? paint(links.get(site).get(path[i+1]),swap) : "")
  ).join("")));
  return "CT1-" + variants.sort()[0];
}

export function identify(record) {
  const graph = graphOf(record);
  return { topology_code: encode(graph,true), skeleton_code: encode(graph,false) };
}
