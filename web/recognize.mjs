import { identifyWithTrace, parseBlocks } from "./ct1.mjs?view=3";
import { renderTopology } from "./topology-view.mjs?view=2";

const get = id => document.getElementById(id);
const input = get("blocks"), results = get("results"), status = get("status");
const mode=get("view-mode");
let model, pendingRun, generation=0;

function showTopology() {
  if (!model) return;
  const trace=model[mode.value];
  get("swap-note").hidden=!trace.swap;
  renderTopology(get("topology-graph"),get("code-parts"),trace,model.graph,get("active-segment"));
}
mode.addEventListener("change",showTopology);
const examples = {
  linear: [["N1","N2","A",0.35],["N2","N3","B",0.65]],
  star: [["N1","N2","A",0.25],["N1","N3","A",0.25],["N1","N4","B",0.5]],
  five: [["N1","N2","B",0.07],["N1","N3","B",0.08],["N1","N4","A",0.5],
         ["N1","N5","B",0.25],["N5","N6","A",0.1]],
  branched: [["N1","N2","A"],["N1","N3","B"],["N1","N4","B"],["N2","N5","A"],
             ["N2","N6","A"],["N3","N7","A"],["N3","N8","B"],["N4","N9","A"],["N4","N10","A"]]
};
const legacyRun5922 = `system:
  components:
    - type: BCP
      label: torus7
      length: 1.0
      volume_fraction: 1.0
      blocks:
        - label: A1
          segment: A
          length: 0.15
          ends:
            - 1
        - label: A2
          segment: A
          length: 0.05
          ends:
            - 1
        - label: A3
          segment: A
          length: 0.05
          ends:
            - 2
        - label: B1
          segment: B
          length: 0.25
          ends:
            - 1
            - 2
        - label: B2
          segment: B
          length: 0.5
          ends:
            - 2
`;
function yamlExample(edges) {
  const blocks=edges.map(([u,v,label,length=1/edges.length],i)=>
    `        - label: "b${i+1}"\n          length: ${length}\n          segment: "${label}"\n          ends:\n            - "${u}"\n            - "${v}"`);
  return "system:\n  components:\n    - blocks:\n"+blocks.join("\n")+'\n      type: "OTD"\n';
}
function reset() {
  pendingRun?.abort();
  pendingRun=undefined;
  model=undefined;
  results.hidden = true;
  status.textContent = "";
  return ++generation;
}
input.addEventListener("input", reset);
get("examples").addEventListener("change", event => {
  if (!event.target.value) return;
  input.value = event.target.value==="run5922" ? legacyRun5922 : yamlExample(examples[event.target.value]);
  reset();
  input.focus();
});
get("file").addEventListener("change", async event => {
  const current=reset();
  const file=event.target.files[0];
  if (!file) return;
  if (!/\.(ya?ml|json|txt)$/i.test(file.name) || file.size>65536) {
    status.textContent="请选择不超过 64 KiB 的 YAML、JSON 或文本配置。";
    return;
  }
  try {
    const text=await file.text();
    if (current!==generation) return;
    input.value=text;
    input.focus();
  } catch {
    if (current===generation) status.textContent="文件读取失败，请粘贴配置文本。";
  }
});
function recognizeText(text, runId) {
  model=identifyWithTrace(parseBlocks(text));
  const fraction=model.fractions;
  const fmt=n=>String(Number(n.toPrecision(10)));
  get("fraction-summary").textContent=fraction
    ? `嵌段分数通过校验 · A = ${fmt(fraction.A)}，B = ${fmt(fraction.B)}，合计 ${fmt(fraction.total)}。`
    : "未提供嵌段分数，已完成拓扑识别。";
  for (const [id,code] of [["topology",model.colored.code], ["skeleton",model.skeleton.code]]) {
    const link=get(id);
    link.textContent=code;
    link.href="/atlas/topology/?match=exact&id="+encodeURIComponent(code);
  }
  mode.value="colored";
  showTopology();
  get("run-source").hidden=runId===undefined;
  if (runId!==undefined) {
    const link=get("run-record");
    link.textContent=`数据库 run ${runId} · 查看原记录`;
    link.href="/api/runs/"+runId;
  }
  status.textContent="";
  results.hidden=false;
}
get("recognize").addEventListener("submit", event => {
  event.preventDefault();
  reset();
  try {
    recognizeText(input.value);
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? "JSON 格式无效，请检查括号和引号。" : error.message;
  }
});

const runInput=get("run-id");
runInput.addEventListener("input",reset);
get("recognize-run").addEventListener("submit",async event=>{
  event.preventDefault();
  const current=reset();
  const id=runInput.value.trim();
  if (!/^[1-9]\d{0,17}$/.test(id)) {
    status.textContent="请输入有效的正整数 Run ID。";
    return;
  }
  const controller=new AbortController();
  pendingRun=controller;
  status.textContent=`正在读取 run ${id} 的配置…`;
  let record;
  try {
    const response=await fetch("/api/runs/"+id,{signal:controller.signal});
    if (!response.ok) {
      const reason=response.status===404?"数据库未找到此记录。"
        : `数据库未返回这条记录（HTTP ${response.status}），请检查编号或稍后重试。`;
      throw new Error(reason);
    }
    record=await response.json();
  } catch (error) {
    if (current===generation) status.textContent=error.message;
    return;
  } finally {
    if (pendingRun===controller) pendingRun=undefined;
  }
  if (current!==generation) return;
  if (!record || String(record.id)!==id) {
    status.textContent="数据库未返回该 Run ID 的记录。";
    return;
  }
  if (!record.config || !Object.keys(record.config).length) {
    status.textContent=`run ${id} 没有保存可读取的配置。`;
    return;
  }
  try {
    recognizeText(JSON.stringify(record.config),id);
  } catch (error) {
    status.textContent=`run ${id} 的配置无法识别。 ${error.message}`;
  }
});
