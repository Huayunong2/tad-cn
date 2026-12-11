/*
 * The functions and keywords the formula bar suggests first, with how to
 * call them, as in the mock-up (its FNS and KW_ITEMS). Other allowed DuckDB
 * functions are suggested too, without these notes, once a name is typed.
 *
 * Types are the mock-up's: int, dbl, num (either), text, date, bool, any;
 * "...": more of the one before; "?": optional. A return of "same" is the
 * argument's type, "common" the arguments' common type, "first" the first's.
 */
export interface FnDoc {
  args: string[];
  ret: string;
  sig: string;
  doc: string;
}

export const FNS: Record<string, FnDoc> = {
  year: { args: ["date"], ret: "int", sig: "year(date)", doc: "年份，例如 2026。" },
  quarter: { args: ["date"], ret: "int", sig: "quarter(date)", doc: "季度，取值 1 到 4。" },
  month: { args: ["date"], ret: "int", sig: "month(date)", doc: "月份，取值 1 到 12。" },
  day: { args: ["date"], ret: "int", sig: "day(date)", doc: "当月日期，取值 1 到 31。" },
  week: { args: ["date"], ret: "int", sig: "week(date)", doc: "ISO 周数，取值 1 到 53。" },
  isodow: { args: ["date"], ret: "int", sig: "isodow(date)", doc: "星期几，周一为 1，周日为 7。" },
  dayname: { args: ["date"], ret: "text", sig: "dayname(date)", doc: "星期名称，例如 Monday。" },
  monthname: { args: ["date"], ret: "text", sig: "monthname(date)", doc: "月份名称，例如 March。" },
  date_trunc: {
    args: ["text", "date"],
    ret: "date",
    sig: "date_trunc(part, date)",
    doc: "日期所在年、季度、月或周的第一天。",
  },
  today: { args: [], ret: "date", sig: "today()", doc: "今天的日期。" },
  strftime: {
    args: ["date", "text"],
    ret: "text",
    sig: "strftime(date, format)",
    doc: "设置日期格式。例如 '%Y-%m' 显示为 2026-03，'%a %d %b' 显示为 Sat 14 Mar。",
  },
  round: { args: ["num", "int?"], ret: "same", sig: "round(number, digits)", doc: "四舍五入到指定位数，默认取整数。" },
  floor: { args: ["num"], ret: "same", sig: "floor(number)", doc: "向下取整。" },
  ceil: { args: ["num"], ret: "same", sig: "ceil(number)", doc: "向上取整。" },
  abs: { args: ["num"], ret: "same", sig: "abs(number)", doc: "取绝对值。" },
  sqrt: { args: ["num"], ret: "dbl", sig: "sqrt(number)", doc: "平方根。" },
  ln: { args: ["num"], ret: "dbl", sig: "ln(number)", doc: "自然对数。" },
  log10: { args: ["num"], ret: "dbl", sig: "log10(number)", doc: "以 10 为底的对数。" },
  greatest: { args: ["any", "..."], ret: "common", sig: "greatest(a, b, …)", doc: "取最大值。" },
  least: { args: ["any", "..."], ret: "common", sig: "least(a, b, …)", doc: "取最小值。" },
  lower: { args: ["text"], ret: "text", sig: "lower(text)", doc: "将字母转为小写。" },
  upper: { args: ["text"], ret: "text", sig: "upper(text)", doc: "将字母转为大写。" },
  length: { args: ["text"], ret: "int", sig: "length(text)", doc: "字符数。" },
  left: { args: ["text", "int"], ret: "text", sig: "left(text, count)", doc: "取开头 count 个字符。" },
  right: { args: ["text", "int"], ret: "text", sig: "right(text, count)", doc: "取末尾 count 个字符。" },
  trim: { args: ["text"], ret: "text", sig: "trim(text)", doc: "移除文本两端的空格。" },
  split_part: {
    args: ["text", "text", "int"],
    ret: "text",
    sig: "split_part(text, separator, n)",
    doc: "拆分文本并取第 n 段。例如 split_part('Ana Berg', ' ', 2) 返回 Berg。",
  },
  replace: { args: ["text", "text", "text"], ret: "text", sig: "replace(text, find, with)", doc: "替换文本中所有匹配的内容。" },
  contains: { args: ["text", "text"], ret: "bool", sig: "contains(text, part)", doc: "判断是否包含指定文本，区分大小写。" },
  starts_with: { args: ["text", "text"], ret: "bool", sig: "starts_with(text, part)", doc: "判断是否以指定文本开头。" },
  concat: { args: ["any", "..."], ret: "text", sig: "concat(a, b, …)", doc: "将值拼接为文本，跳过 NULL。" },
  coalesce: { args: ["any", "..."], ret: "common", sig: "coalesce(a, b, …)", doc: "返回第一个非 NULL 值。" },
  nullif: { args: ["any", "any"], ret: "first", sig: "nullif(a, b)", doc: "a 和 b 相等时返回 NULL，否则返回 a。" },
};

export interface KwItem {
  label: string;
  insert: string;
  caretAt?: number;
  doc: string;
}

export const KW_ITEMS: KwItem[] = [
  { label: "AND", insert: "AND ", doc: "两侧条件均为真时返回真。" },
  { label: "OR", insert: "OR ", doc: "任一条件为真时返回真。" },
  { label: "NOT", insert: "NOT ", doc: "对布尔值取反。" },
  { label: "IS NULL", insert: "IS NULL", doc: "判断值是否为空。" },
  { label: "IS NOT NULL", insert: "IS NOT NULL", doc: "判断值是否非空。" },
  {
    label: "CASE",
    insert: "CASE WHEN  THEN  ELSE  END",
    caretAt: 10,
    doc: "按条件选择值。例如 CASE WHEN revenue > 1000 THEN 'big' ELSE 'small' END。",
  },
];

/** A column kind as the mock-up's type: int, dbl, text, date or bool. */
export const mockType = (kind: string): string => {
  switch (kind) {
    case "integer":
      return "int";
    case "real":
      return "dbl";
    case "boolean":
      return "bool";
    case "date":
    case "timestamp":
    case "datetime":
      return "date";
    default:
      return "text";
  }
};

/** What the text before the caret is: the word being typed, the call it's in … (the mock-up's scanAt). */
export interface CaretContext {
  inString: boolean;
  prefix: string;
  /** Where the word being typed starts and ends. */
  ps: number;
  pe: number;
  /** The documented function call the caret is in, and which argument. */
  call: { name: string; arg: number } | null;
  /** Whether a value would go here (after an operator, a comma, "("…). */
  wants: boolean;
  /** After an arithmetic operator. */
  numOp: boolean;
}

export const scanAt = (src: string, caret: number): CaretContext => {
  const stack: { name: string | null; arg: number }[] = [];
  let inStr = false;
  let inQ = false;
  let word: { s: number; e: number } | null = null;
  let last = "start";
  let lastWord = "";
  let lastOp = "";
  for (let i = 0; i < caret; i++) {
    const ch = src[i];
    if (inStr) {
      if (ch === "'") {
        inStr = false;
      }
      continue;
    }
    if (inQ) {
      if (ch === '"') {
        inQ = false;
        last = "value";
      }
      continue;
    }
    if (ch === "'") {
      inStr = true;
      last = "value";
      word = null;
      continue;
    }
    if (ch === '"') {
      inQ = true;
      word = null;
      continue;
    }
    if (/[A-Za-z0-9_]/.test(ch)) {
      if (!word || word.e !== i) {
        word = { s: i, e: i };
      }
      word.e = i + 1;
      lastWord = src.slice(word.s, word.e);
      last = "word";
      continue;
    }
    if (/\s/.test(ch)) {
      continue;
    }
    if (ch === "(") {
      stack.push({ name: word && last === "word" ? src.slice(word.s, word.e) : null, arg: 0 });
      last = "open";
    } else if (ch === ")") {
      stack.pop();
      last = "value";
    } else if (ch === ",") {
      if (stack.length) {
        stack[stack.length - 1].arg++;
      }
      last = "comma";
    } else {
      last = "op";
      lastOp = ch;
    }
    word = null;
  }
  const m = inStr || inQ ? null : /[A-Za-z_][A-Za-z0-9_]*$/.exec(src.slice(0, caret));
  const prefix = m ? m[0] : "";
  const rest = /^[A-Za-z0-9_]*/.exec(src.slice(caret))![0];
  let call: CaretContext["call"] = null;
  for (let j = stack.length - 1; j >= 0; j--) {
    const nm = stack[j].name;
    if (nm && FNS[nm.toLowerCase()]) {
      call = { name: nm, arg: stack[j].arg };
      break;
    }
  }
  const afterKw =
    last === "word" && !prefix && ["AND", "OR", "NOT", "WHEN", "THEN", "ELSE", "CASE"].includes(lastWord.toUpperCase());
  return {
    inString: inStr || inQ,
    prefix,
    ps: caret - prefix.length,
    pe: caret + rest.length,
    call,
    wants: !prefix && (last === "start" || last === "open" || last === "comma" || last === "op" || afterKw),
    numOp: last === "op" && "+-*/%".includes(lastOp),
  };
};

/** The type the call's argument at the caret takes (the mock-up's argType). */
export const argType = (call: { name: string; arg: number }): string | null => {
  const f = FNS[call.name.toLowerCase()];
  let a = f.args[Math.min(call.arg, f.args.length - 1)];
  if (a === "...") {
    a = f.args[f.args.indexOf("...") - 1];
  }
  return a ? a.replace("?", "") : null;
};
