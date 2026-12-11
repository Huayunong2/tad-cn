/*
 * The formula bar's errors (doc/direct-plan.md, phase 3), in the mock-up's
 * words: the ones that need no database (an unfinished expression), and
 * DuckDB's errors made plain, each with a fix when there's an obvious one
 * ("Use revenue", "Add )").
 */
import { quoteId, Token, tokenize } from "./calcColumns";

/** A fix: put `text` in place of the expression's [s, e). */
export interface FxFix {
  label: string;
  s: number;
  e: number;
  text: string;
}

export interface FxError {
  msg: string;
  /** Unfinished, rather than wrong: not shown in red while it's being typed. */
  incomplete?: boolean;
  fix?: FxFix;
}

/** The expression with a fix made. */
export const applyFix = (sql: string, fix: FxFix): string => sql.slice(0, fix.s) + fix.text + sql.slice(fix.e);

const lev = (a: string, b: string): number => {
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) {
    d.push([i]);
  }
  for (let j = 1; j <= b.length; j++) {
    d[0][j] = j;
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
};

/** The name a mistyped one was probably meant to be, if any (as in the mock-up). */
export const nearest = (word: string, names: Iterable<string>): string | null => {
  const w = word.toLowerCase();
  let best: string | null = null;
  let bd = 99;
  const all = Array.from(names);
  for (const c of all) {
    const d = lev(w, c.toLowerCase());
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  if (best !== null && bd <= (w.length <= 5 ? 1 : 2)) {
    return best;
  }
  if (w.length >= 3) {
    return all.find((c) => c.toLowerCase().startsWith(w)) ?? null;
  }
  return null;
};

const KEYWORD_ENDS = ["AND", "OR", "NOT", "WHEN", "THEN", "ELSE", "CASE", "IS", "IN", "LIKE", "BETWEEN"];

const isWord = (t: Token, w: string) => t.t === "id" && !t.quoted && t.v.toUpperCase() === w;

/**
 * What's unfinished or unbalanced in an expression, found without the
 * database, or null.
 */
export const precheck = (sql: string): FxError | null => {
  const toks = tokenize(sql).filter((t) => t.t !== "comment" || t.open);
  const end = sql.length;
  const last = toks[toks.length - 1];
  if (last === undefined) {
    return null;
  }
  if (last.t === "str" && last.open) {
    return { msg: "文本值缺少结束引号。", incomplete: true, fix: { label: "添加单引号", s: end, e: end, text: "'" } };
  }
  if (last.t === "id" && last.quoted && last.open) {
    return { msg: "列名缺少结束双引号。", incomplete: true, fix: { label: "添加双引号", s: end, e: end, text: '"' } };
  }
  if (last.t === "comment") {
    return { msg: "注释缺少结束符 */。", incomplete: true, fix: { label: "添加 */", s: end, e: end, text: " */" } };
  }
  const opens: number[] = [];
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.v === "(" && t.t === "punct") {
      opens.push(k);
    } else if (t.v === ")" && t.t === "punct") {
      if (opens.length === 0) {
        return { msg: "右括号“)”缺少对应的左括号“(”。", fix: { label: "移除", s: t.s, e: t.e, text: "" } };
      }
      opens.pop();
    }
  }
  const nCase = toks.filter((t) => isWord(t, "CASE")).length;
  const nEnd = toks.filter((t) => isWord(t, "END")).length;
  const tooSoon =
    (last.t === "op" && last.v !== "::") ||
    (last.t === "punct" && (last.v === "(" || last.v === ",")) ||
    KEYWORD_ENDS.some((w) => isWord(last, w));
  if (tooSoon) {
    return { msg: `表达式尚未结束，“${last.t === "id" ? last.v.toUpperCase() : last.v}”后还需要内容。`, incomplete: true };
  }
  if (opens.length > 0) {
    const k = opens[opens.length - 1];
    const before = toks[k - 1];
    const what = before !== undefined && before.t === "id" && !before.quoted ? `${before.v} 后的` : "";
    return { msg: `${what}左括号“(”缺少结束括号。`, incomplete: true, fix: { label: "添加 )", s: end, e: end, text: ")" } };
  }
  if (nCase > nEnd) {
    return { msg: "CASE 需要 WHEN … THEN … 和 END。", incomplete: true, fix: { label: "添加 END", s: end, e: end, text: " END" } };
  }
  return null;
};

/** A type's name in words: VARCHAR is text, BIGINT a whole number … */
export const typeWord = (t: string): string => {
  const u = t.trim().toUpperCase();
  if (/^(VARCHAR|STRING_LITERAL|TEXT|STRING|CHAR)/.test(u)) {
    return "文本";
  }
  if (/^U?(TINYINT|SMALLINT|INTEGER|BIGINT|HUGEINT)$|^INTEGER_LITERAL$|^U?INT\d*$/.test(u)) {
    return "整数";
  }
  if (/^(DOUBLE|FLOAT|REAL|DECIMAL)/.test(u)) {
    return "数值";
  }
  if (u === "DATE") {
    return "日期";
  }
  if (u.startsWith("TIMESTAMP")) {
    return "时间戳";
  }
  if (u === "TIME") {
    return "时间";
  }
  if (u === "BOOLEAN" || u === "BOOL") {
    return "布尔值";
  }
  if (u === "INTERVAL") {
    return "时间间隔";
  }
  return u;
};

const andList = (xs: string[]): string =>
  xs.length <= 1 ? xs.join("") : xs.slice(0, -1).join(", ") + "和" + xs[xs.length - 1];

/** A list of types, split at its top-level commas. */
const splitTypes = (s: string): string[] => {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      depth--;
    }
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) {
    out.push(cur.trim());
  }
  return out;
};

/** The call's tokens: the name's index, and its parentheses'. */
const callAt = (toks: Token[], name: string): { k: number; open: number; close: number } | null => {
  for (let k = 0; k + 1 < toks.length; k++) {
    if (toks[k].t === "id" && !toks[k].quoted && toks[k].v.toLowerCase() === name.toLowerCase() && toks[k + 1].v === "(") {
      let depth = 0;
      for (let j = k + 1; j < toks.length; j++) {
        if (toks[j].v === "(" && toks[j].t === "punct") {
          depth++;
        } else if (toks[j].v === ")" && toks[j].t === "punct" && --depth === 0) {
          return { k, open: k + 1, close: j };
        }
      }
      return null;
    }
  }
  return null;
};

const ensureStop = (s: string) => (/[.!?”]$/.test(s) ? s : s + ".");

/**
 * DuckDB's error (or Tad's refusal) for an expression, in plain words, with
 * a fix if there's an obvious one. `columns` are the names it can use;
 * `functions`, the functions it can.
 */
export const friendlyError = (
  raw: string,
  sql: string,
  columns: readonly string[],
  functions: Iterable<string>
): FxError => {
  const toks = tokenize(sql);
  const firstLine = raw.split("\n")[0].replace(/^[A-Za-z ]+ Error: /, "").trim();
  const tokFor = (pred: (t: Token) => boolean) => toks.find(pred);

  // A column that isn't there:
  let m = /Referenced column "((?:[^"]|"")+)" not found/.exec(raw);
  if (m) {
    const name = m[1].replace(/""/g, '"');
    const t = tokFor((x) => x.t === "id" && (x.quoted ? x.v === name : x.v.toLowerCase() === name.toLowerCase()));
    const near = nearest(name, columns);
    const at = t ?? { s: 0, e: 0, quoted: false };
    if (at.quoted) {
      if (near !== null) {
        return { msg: `没有名为“${name}”的列。`, fix: { label: `使用 ${near}`, s: at.s, e: at.e, text: quoteId(near) } };
      }
      return {
        msg: `没有名为“${name}”的列。文本值需用单引号括起。`,
        fix: t ? { label: `使用 '${name}'`, s: at.s, e: at.e, text: "'" + name.replace(/'/g, "''") + "'" } : undefined,
      };
    }
    if (near !== null) {
      return { msg: `没有名为“${name}”的列。`, fix: t ? { label: `使用 ${near}`, s: at.s, e: at.e, text: quoteId(near) } : undefined };
    }
    return {
      msg: `没有名为“${name}”的列。如果这是文本，请加单引号。`,
      fix: t ? { label: `使用 '${name}'`, s: at.s, e: at.e, text: "'" + name.replace(/'/g, "''") + "'" } : undefined,
    };
  }

  // A syntax error, at a token:
  m = /syntax error at or near "(.*)"/.exec(firstLine);
  if (m) {
    const word = m[1];
    const k = toks.findIndex((x) => sql.slice(x.s, x.e) === word || (x.t === "id" && x.v === word));
    if (k > 0 && toks[k].t === "id" && !toks[k].quoted && toks[k - 1].t === "id" && !toks[k - 1].quoted) {
      // Two words that make a column's name: it takes double quotes.
      const two = `${toks[k - 1].v} ${toks[k].v}`;
      const c = columns.find((x) => x.toLowerCase() === two.toLowerCase());
      if (c !== undefined) {
        return {
          msg: `没有名为“${toks[k - 1].v}”的列。含空格的列名需用双引号括起。`,
          fix: { label: `使用 ${quoteId(c)}`, s: toks[k - 1].s, e: toks[k].e, text: quoteId(c) },
        };
      }
    }
    if (k < 0) {
      return { msg: "表达式不完整。", incomplete: true };
    }
    return { msg: `此处不应出现“${word}”。请检查前面是否缺少运算符或逗号。` };
  }
  if (/syntax error at end of input/.test(firstLine)) {
    return { msg: "表达式不完整。", incomplete: true };
  }

  // Functions Tad refuses:
  m = /^There’s no function called “(.+)”\.$/.exec(raw);
  if (m) {
    const name = m[1];
    const near = nearest(name, functions);
    const t = tokFor((x) => x.t === "id" && !x.quoted && x.v === name);
    return { msg: `没有名为“${name}”的函数。`, fix: near !== null && t ? { label: `使用 ${near}`, s: t.s, e: t.e, text: near } : undefined };
  }
  m = /^(.+)\(\) combines many rows into one/.exec(raw);
  if (m) {
    const msg = `${m[1]}() 汇总多行，而计算列需要为每一行生成值。可使用行透视按组汇总。`;
    const call = callAt(toks, m[1]);
    if (call !== null) {
      const inner = toks.slice(call.open + 1, call.close);
      const flat = inner.every((x) => x.v !== ",");
      const text = inner.length > 0 ? sql.slice(inner[0].s, inner[inner.length - 1].e) : "";
      if (flat && text && text !== "*") {
        return { msg, fix: { label: `使用 ${text}`, s: toks[call.k].s, e: toks[call.close].e, text } };
      }
    }
    return { msg };
  }

  // Values of the wrong type:
  m = /No function matches the given name and argument types '(.+?)\((.*)\)'/.exec(raw);
  if (m) {
    const [name, args] = [m[1], splitTypes(m[2])];
    const words = args.map(typeWord);
    if (!/^[A-Za-z_]/.test(name)) {
      const ops = toks.filter((x) => x.t === "op" && x.v === name);
      if (name === "+" && words.includes("文本")) {
        return {
          msg: "“+”用于数值相加。拼接文本请使用 ||。",
          fix: ops.length === 1 ? { label: "使用 ||", s: ops[0].s, e: ops[0].e, text: "||" } : undefined,
        };
      }
      if (args.length === 1) {
        return { msg: `“${name}”需要数值，当前类型为${words[0]}。` };
      }
      return { msg: `“${name}”无法组合${andList(words)}。` };
    }
    const sigs = Array.from(raw.matchAll(/\t"?[^"(\t]+"?\((.*)\) -> /g)).map((x) => x[1]);
    const takes =
      sigs.length > 0 && sigs.length <= 2
        ? "接受以下参数：" +
          sigs.map((p) => `${name}(${splitTypes(p).map((a) => a.replace(/"/g, "").split(" ")[0]).join(", ")})`).join("或") +
          "."
        : "";
    return { msg: `${name}() 不接受${args.length === 0 ? "空参数" : andList(words)}。${takes}` };
  }
  m = /Could not choose a best candidate function for the function call "(.+?)\((.*)\)"/.exec(raw);
  if (m) {
    const words = splitTypes(m[2]).map(typeWord);
    const hint = words.includes("文本") ? "日期文字前需加 DATE，例如 DATE '2026-03-14'。" : "";
    return { msg: `${m[1]}() 不接受${andList(words)}。${hint}` };
  }

  // Values that can't be converted (found when the rows are read):
  m = /Could not convert string '(.*)' to (\w+)/.exec(raw);
  if (m) {
    return { msg: `'${m[1]}' 无法转换为${typeWord(m[2].replace(/^INT\d+$/, "INTEGER"))}。` };
  }
  m = /invalid date field format: "(.*?)"/.exec(raw);
  if (m) {
    return { msg: `'${m[1]}' 不是有效日期。请使用 '2026-03-14' 这样的写法。` };
  }
  return { msg: ensureStop(firstLine) };
};
