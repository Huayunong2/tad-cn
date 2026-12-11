/*
 * The formula bar's errors (doc/direct-plan.md, phase 3): what's unfinished,
 * found without the database, and DuckDB's errors in plain words, with fixes.
 * The DuckDB messages are as DuckDB 1.4 gives them.
 */
import { applyFix, friendlyError, nearest, precheck, typeWord } from "../src/formulaErrors";

const columns = ["region", "quantity", "unit price", "unit_price", "order_date"];
const functions = ["round", "length", "upper", "lower", "date_trunc", "sum"];
const explain = (raw: string, sql: string) => friendlyError(raw, sql, columns, functions);
const fixed = (sql: string, raw?: string) => {
  const e = raw === undefined ? precheck(sql) : explain(raw, sql);
  return e?.fix ? applyFix(sql, e.fix) : null;
};

describe("precheck: what's unfinished", () => {
  test("a finished expression passes", () => {
    for (const sql of ["", "revenue / quantity", "CASE WHEN x > 1 THEN 'a' ELSE 'b' END", "round(x, 2)", "x::INTEGER"]) {
      expect({ sql, e: precheck(sql) }).toEqual({ sql, e: null });
    }
  });

  test("unclosed quotes and comments, with the closing mark as the fix", () => {
    expect(precheck("region || ' x")?.msg).toBe("文本值缺少结束引号。");
    expect(fixed("region || ' x")).toBe("region || ' x'");
    expect(fixed('"unit price')).toBe('"unit price"');
    expect(fixed("x /* note")).toBe("x /* note */");
  });

  test("parentheses", () => {
    expect(precheck("round(revenue / quantity")).toEqual({
      msg: "round 后的左括号“(”缺少结束括号。",
      incomplete: true,
      fix: { label: "添加 )", s: 24, e: 24, text: ")" },
    });
    expect(precheck("x + 1)")?.msg).toBe("右括号“)”缺少对应的左括号“(”。");
    expect(fixed("x + 1)")).toBe("x + 1");
  });

  test("an expression that ends too soon", () => {
    expect(precheck("revenue /")?.msg).toBe("表达式尚未结束，“/”后还需要内容。");
    expect(precheck("round(x,")?.msg).toBe("表达式尚未结束，“,”后还需要内容。");
    expect(precheck("a > 1 and")?.msg).toBe("表达式尚未结束，“AND”后还需要内容。");
    expect(precheck("revenue /")?.incomplete).toBe(true);
  });

  test("a CASE without its END", () => {
    expect(precheck("CASE WHEN x > 1 THEN 'a'")?.msg).toBe("CASE 需要 WHEN … THEN … 和 END。");
    expect(fixed("CASE WHEN x > 1 THEN 'a'")).toBe("CASE WHEN x > 1 THEN 'a' END");
  });
});

describe("DuckDB's errors in plain words", () => {
  test("a misspelled column, with the nearest as the fix", () => {
    const raw =
      'Binder Error: Referenced column "quantty" not found in FROM clause!\nCandidate bindings: "quantity", "unit price"\n\nLINE 1: ...';
    expect(explain(raw, "revenue / quantty").msg).toBe("没有名为“quantty”的列。");
    expect(fixed("revenue / quantty", raw)).toBe("revenue / quantity");
  });

  test("a word that isn't a column may be text", () => {
    const raw = 'Binder Error: Referenced column "West" not found in FROM clause!';
    expect(explain(raw, "region = West").msg).toBe("没有名为“West”的列。如果这是文本，请加单引号。");
    expect(fixed("region = West", raw)).toBe("region = 'West'");
    const quoted = 'Binder Error: Referenced column "West" not found in FROM clause!';
    expect(explain(quoted, 'region = "West"').msg).toBe("没有名为“West”的列。文本值需用单引号括起。");
    expect(fixed('region = "West"', quoted)).toBe("region = 'West'");
  });

  test("a name with a space takes double quotes", () => {
    const raw = 'Parser Error: syntax error at or near "price"\n\nLINE 1: ...';
    expect(explain(raw, "unit price * 2").msg).toBe(
      "没有名为“unit”的列。含空格的列名需用双引号括起。"
    );
    expect(fixed("unit price * 2", raw)).toBe('"unit price" * 2');
  });

  test("other syntax errors", () => {
    expect(explain('Parser Error: syntax error at or near "quantity"', "revenue quantity").msg).toBe(
      "此处不应出现“quantity”。请检查前面是否缺少运算符或逗号。"
    );
    expect(explain("Parser Error: syntax error at end of input", "x +").msg).toBe("表达式不完整。");
  });

  test("Tad's refusals, with fixes", () => {
    const lenght = explain("There’s no function called “lenght”.", "lenght(region)");
    expect(lenght.msg).toBe("没有名为“lenght”的函数。");
    expect(fixed("lenght(region)", "There’s no function called “lenght”.")).toBe("length(region)");
    const sum =
      "sum() combines many rows into one, but a calculated column has a value for each row. To see totals by group, pivot the rows.";
    expect(explain(sum, "sum(quantity) * 2").msg).toBe("sum() 汇总多行，而计算列需要为每一行生成值。可使用行透视按组汇总。");
    expect(fixed("sum(quantity) * 2", sum)).toBe("quantity * 2");
  });

  test("values of the wrong type", () => {
    const plus =
      "Binder Error: No function matches the given name and argument types '+(VARCHAR, INTEGER_LITERAL)'. You might need to add explicit type casts.\n\tCandidate functions:\n\t\"+\"(x TINYINT, /) -> TINYINT\n";
    expect(explain(plus, "region + 1").msg).toBe("“+”用于数值相加。拼接文本请使用 ||。");
    expect(fixed("region + 1", plus)).toBe("region || 1");
    const times = "Binder Error: No function matches the given name and argument types '*(VARCHAR, INTEGER_LITERAL)'.";
    expect(explain(times, "region * 2").msg).toBe("“*”无法组合文本和整数。");
    const round =
      "Binder Error: No function matches the given name and argument types 'round(VARCHAR, INTEGER_LITERAL)'. You might need to add explicit type casts.\n\tCandidate functions:\n\tround(x TINYINT) -> TINYINT\n\tround(x TINYINT, \"precision\" INTEGER) -> TINYINT\n\tround(x SMALLINT) -> SMALLINT\n";
    expect(explain(round, "round(region, 1)").msg).toBe("round() 不接受文本和整数。");
  });

  test("values that can't be converted", () => {
    expect(explain("Conversion Error: Could not convert string 'abc' to INT32", "x::INTEGER").msg).toBe(
      "'abc' 无法转换为整数。"
    );
  });

  test("anything else: its first line, without the kind of error", () => {
    expect(explain("Binder Error: Something new\nLINE 1: ...", "x").msg).toBe("Something new.");
  });
});

test("nearest names and type words", () => {
  expect(nearest("quantty", columns)).toBe("quantity");
  expect(nearest("zzz", columns)).toBeNull();
  expect(typeWord("VARCHAR")).toBe("文本");
  expect(typeWord("BIGINT")).toBe("整数");
  expect(typeWord("DECIMAL(18,3)")).toBe("数值");
  expect(typeWord("TIMESTAMP WITH TIME ZONE")).toBe("时间戳");
});
