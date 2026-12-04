const SVG="http://www.w3.org/2000/svg";

function layout(graph, spine) {
  const main=new Set(spine);
  function subtree(node,parent) {
    const children=[...graph.get(node).keys()].filter(v=>v!==parent).map(v=>subtree(v,node));
    return {node,children,leaves:children.reduce((n,child)=>n+child.leaves,0)||1};
  }
  const points=new Map();
  let width=0, low=0, high=0;
  function draw(branch, left, depth, sign) {
    const x=left+branch.leaves*46/2, y=sign*depth*57;
    points.set(branch.node,[x,y]);
    low=Math.min(low,y); high=Math.max(high,y);
    for (const child of branch.children) {
      draw(child,left,depth+1,sign);
      left+=child.leaves*46;
    }
  }
  for (const node of spine) {
    const sides=[[],[]], widths=[0,0];
    for (const next of graph.get(node).keys()) {
      if (main.has(next)) continue;
      const arm=subtree(next,node), side=widths[0]<=widths[1]?0:1;
      sides[side].push(arm);
      widths[side]+=arm.leaves*46;
    }
    const column=Math.max(78,...widths)+18;
    const center=width+column/2;
    points.set(node,[center,0]);
    for (const [side,arms] of sides.entries()) {
      let x=center-widths[side]/2;
      for (const arm of arms) {
        draw(arm,x,1,side===0?-1:1);
        x+=arm.leaves*46;
      }
    }
    width+=column;
  }
  return {points, width, low, high};
}

function svgElement(tag, attrs={}) {
  const node=document.createElementNS(SVG,tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  return node;
}

export function renderTopology(container, codeLine, trace, graph, activeLabel) {
  const {points,width,low,high}=layout(graph,trace.spine);
  const svg=svgElement("svg",{viewBox:`0 ${low-26} ${width} ${high-low+52}`,
                              width:Math.max(width,260), role:"group",
                              "aria-label":"输入的 A/B 拓扑图，浅色底线标出主链"});
  const ids=new Map([...graph.keys()].map((node,i)=>[node,i]));
  const key=(u,v)=>ids.get(u)<ids.get(v)?`${ids.get(u)}:${ids.get(v)}`:`${ids.get(v)}:${ids.get(u)}`;
  const spineEdges=new Set(trace.spine.slice(1).map((v,i)=>key(trace.spine[i],v)));
  const lines=new Map();
  for (const [u,neighbors] of graph) {
    for (const [v,label] of neighbors) {
      if (ids.get(u)>ids.get(v)) continue;
      const labelText=`${u} → ${v} · ${label}`;
      const group=svgElement("g",{class:"topology-edge",role:"button",tabindex:0,
                                  "aria-label":labelText,"aria-pressed":"false"});
      const [x1,y1]=points.get(u), [x2,y2]=points.get(v);
      const attrs={x1,y1,x2,y2};
      if (spineEdges.has(key(u,v))) group.append(svgElement("line",{...attrs,class:"spine-band"}));
      group.append(svgElement("line",{...attrs,class:`block-edge species-${label}`}));
      group.append(svgElement("line",{...attrs,class:"edge-hit"}));
      const title=svgElement("title");
      title.textContent=labelText;
      group.append(title);
      svg.append(group);
      lines.set(key(u,v),group);
    }
  }
  for (const [node,[x,y]] of points) {
    if (trace.spine.length===1 && node===trace.spine[0]) {
      svg.append(svgElement("circle",{cx:x,cy:y,r:12,class:"spine-center"}));
    }
    const dot=svgElement("circle",{cx:x,cy:y,r:graph.get(node).size>=3?6:4,class:"topology-node"});
    const name=svgElement("title");
    name.textContent=String(node);
    dot.append(name);
    svg.append(dot);
  }
  container.replaceChildren(svg);
  codeLine.replaceChildren(document.createTextNode("CT1-"));
  const edgeLetters=new Map();
  let selected, selectedFromGraph;
  function clear() {
    if (selected) selected.setAttribute("aria-pressed","false");
    selected=undefined;
    selectedFromGraph=false;
    for (const line of lines.values()) {
      line.classList.remove("highlight","dim");
      line.setAttribute("aria-pressed","false");
    }
    activeLabel.textContent="";
  }
  function select(button, targets, fromGraph=false) {
    clear();
    selected=button;
    selectedFromGraph=fromGraph;
    button.setAttribute("aria-pressed","true");
    for (const [id,line] of lines) {
      const active=targets.has(id);
      line.classList.add(active?"highlight":"dim");
      line.setAttribute("aria-pressed",String(active));
    }
    activeLabel.textContent=`已高亮 ${targets.size} 个嵌段。`;
  }
  for (const {text,edges} of trace.tokens) {
    if (!edges.length) { codeLine.append(document.createTextNode(text)); continue; }
    const targets=new Set(edges.map(([u,v])=>key(u,v)));
    const button=document.createElement("button");
    button.type="button";
    button.textContent=text;
    button.dataset.symbol=text;
    button.setAttribute("aria-pressed","false");
    button.title=`${text} · ${targets.size} 个嵌段`;
    button.addEventListener("click",()=>selected===button && !selectedFromGraph?clear():select(button,targets));
    if (/^[ABX]$/.test(text)) for (const id of targets) edgeLetters.set(id,button);
    codeLine.append(button);
  }
  for (const [id,line] of lines) {
    const activate=()=>select(edgeLetters.get(id),new Set([id]),true);
    line.addEventListener("click",activate);
    line.addEventListener("keydown",event=>{
      if (event.key==="Enter" || event.key===" ") {
        event.preventDefault();
        activate();
      }
    });
  }
  return clear;
}
