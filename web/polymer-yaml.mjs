// Read the indentation-based block records written by TAPD / YAML.jl.
// Only connectivity fields affect recognition.
function scalar(value) {
  const text = value.trim();
  if (text.startsWith('"')) return JSON.parse(text);
  if (text.startsWith("'") && text.endsWith("'")) return text.slice(1,-1).replace(/''/g,"'");
  if (!text || /[\[\]{}:]/.test(text)) throw new Error("YAML 的连接点名称应为文本。");
  return text;
}

function endList(value) {
  if (!/^\[.*\]$/.test(value)) throw new Error("YAML 的 ends 应为列表。");
  const content=value.slice(1,-1).trim();
  return content ? content.split(",").map(endpoint) : [];
}

function endpoint(value) {
  const text=value.trim();
  if (!/^[+-]?\d+$/.test(text)) return scalar(text);
  const number=Number(text);
  if (!Number.isSafeInteger(number)) throw new Error("YAML 端点编号超出安全整数范围。");
  return number;
}

export function parsePolymerYaml(text) {
  const rows = text.replace(/^\uFEFF/,"").split(/\r?\n/).flatMap((line,index)=>{
    if (!line.trim() || /^\s*(?:#|---\s*$|\.\.\.\s*$)/.test(line)) return [];
    if (/^ *\t/.test(line)) throw new Error(`YAML 第 ${index+1} 行请用空格缩进。`);
    return [{ indent: line.length-line.trimStart().length, text: line.trim() }];
  });
  const mapping = (row,key) => new RegExp(`^(?:- +)?${key}: *(?:#.*)?$`).test(row.text);
  const start = rows.findIndex(row=>mapping(row,"blocks"));
  if (start < 0) throw new Error("YAML 中找不到 blocks 列表。");
  const component = rows.findIndex(row=>mapping(row,"components"));
  if (component >= 0) {
    const root=rows[component].indent;
    const members=[];
    for (let i=component+1; i<rows.length; i++) {
      const row=rows[i];
      if (row.indent < root || row.indent === root && !row.text.startsWith("- ")) break;
      if (row.text.startsWith("- ") && (!members.length || row.indent <= members[0])) members.push(row.indent);
    }
    if (members.length !== 1 || start < component) {
      throw new Error("PAI 一次识别一个分子，请只粘贴要识别的组分。");
    }
  }
  if (rows.slice(start+1).some(row=>mapping(row,"blocks"))) {
    throw new Error("YAML 有多个 blocks 列表，请只粘贴一个分子。");
  }
  const header=rows[start];
  const keyIndent=header.indent+(header.text.startsWith("- ") ? 2 : 0);
  const blocks=[];
  let block, blockIndent, endIndent;
  for (const row of rows.slice(start+1)) {
    const item=row.text.match(/^-\s+(.*)$/);
    if (row.indent < keyIndent || row.indent === keyIndent && !item) break;
    if (item && (blockIndent===undefined || row.indent===blockIndent)) {
      blockIndent=row.indent;
      block={}; blocks.push(block); endIndent=undefined;
    }
    if (!block || row.indent<blockIndent) break;
    if (item && endIndent!==undefined && row.indent>=endIndent && row.indent>blockIndent) {
      block.ends.push(endpoint(item[1]));
      continue;
    }
    const field=(item ? item[1] : row.text).match(/^([\w-]+):\s*(.*)$/);
    if (!field) continue;
    endIndent=undefined;
    if (field[1]==="segment") block.segment=scalar(field[2]);
    if (field[1]==="length" || field[1]==="fraction") block[field[1]]=field[2].trim();
    if (field[1]==="ends") {
      const value=field[2].trim();
      block.ends=value ? endList(value) : [];
      if (!value) endIndent=row.indent+(item ? 2 : 0);
    }
  }
  return {blocks};
}
