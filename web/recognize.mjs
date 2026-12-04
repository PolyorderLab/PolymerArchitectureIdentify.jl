import { identify, parseBlocks } from "./ct1.mjs";

const get = id => document.getElementById(id);
const input = get("blocks"), results = get("results"), status = get("status");
const examples = {
  linear: "u,v,species\nleft,junction,A\njunction,right,B",
  star: "center,tip1,A\ncenter,tip2,A\ncenter,tip3,B",
  polymer: JSON.stringify({blocks:[
    {label:"b1",segment:"A",length:0.35,ends:["J"]},
    {label:"b2",segment:"B",length:0.65,ends:["J"]}
  ]},null,2),
  branched: "left,center,A\ncenter,right,B\ncenter,side,B\nleft,l1,A\nleft,l2,A\nright,r1,A\nright,r2,B\nside,s1,A\nside,s2,A"
};
function reset() {
  results.hidden = true;
  status.textContent = "";
}
input.addEventListener("input", reset);
get("examples").addEventListener("change", event => {
  if (!event.target.value) return;
  input.value = examples[event.target.value];
  reset();
  input.focus();
});
get("recognize").addEventListener("submit", event => {
  event.preventDefault();
  reset();
  try {
    const codes = identify(parseBlocks(input.value));
    for (const [id,code] of [["topology",codes.topology_code], ["skeleton",codes.skeleton_code]]) {
      const link = get(id);
      link.textContent = code;
      link.href = "/atlas/topology/?match=exact&id=" + encodeURIComponent(code);
    }
    results.hidden = false;
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? "JSON 格式无效，请检查括号和引号。" : error.message;
  }
});
