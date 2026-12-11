/*
 * Aggregation functions as the UI names and lists them (the settings card,
 * the header menus, the toasts).
 */
import { AggFn, aggFns, ColumnType, Schema } from "reltab";
import type { ShowAs } from "aggtree";
import type { ViewParams } from "../../ViewParams";

/**
 * How a column is aggregated, as the view has it: an aggregation function,
 * or for a calculated column, "Of the totals" (phase 6): its formula worked
 * out from its inputs' totals (see calcColumns.ts's totalsFormula).
 */
export type ViewAgg = AggFn | "ofTotals";

/** Original labels used for names in exported views. */
export const exportAggLabel = (fn: ViewAgg) =>
  fn === "null"
    ? "None"
    : fn === "countDistinct"
    ? "Distinct"
    : fn === "ofTotals"
    ? "Of the totals"
    : fn.charAt(0).toUpperCase() + fn.slice(1);

const AGG_LABELS: Record<ViewAgg, string> = {
  sum: "求和",
  avg: "平均值",
  median: "中位数",
  min: "最小值",
  max: "最大值",
  p75: "第 75 百分位",
  p95: "第 95 百分位",
  p99: "第 99 百分位",
  count: "计数",
  countDistinct: "去重计数",
  uniq: "唯一值",
  null: "无",
  nullstr: "空文本",
  ofTotals: "按汇总值计算",
};

export const aggLabel = (fn: ViewAgg) => AGG_LABELS[fn];

/** A shorter label for the aggregation tag. */
export const aggShortLabel = (fn: ViewAgg) => fn === "ofTotals" ? "按汇总计算" : aggLabel(fn);

/** What an aggregation function does, for its tooltip. */
export const aggTitle = (fn: ViewAgg): string | undefined =>
  ({
    ofTotals: "使用输入列的汇总值计算公式",
    sum: "总和",
    avg: "平均值",
    median: "中位数，一半的值小于或等于它",
    p75: "75% 的值小于或等于它",
    p95: "95% 的值小于或等于它",
    p99: "99% 的值小于或等于它",
    min: "最小值",
    max: "最大值",
    count: "值的数量",
    countDistinct: "不同值的数量",
    uniq: "所有行的值一致时显示该值",
    null: "透视行中不显示值",
  } as Partial<Record<ViewAgg, string>>)[fn];

export const AGG_ORDER: ViewAgg[] = [
  "sum",
  "avg",
  "ofTotals",
  "median",
  "min",
  "max",
  "p75",
  "p95",
  "p99",
  "count",
  "countDistinct",
  "uniq",
  "null",
];

/** Aggregation functions in the mock-up's order. */
export const inAggOrder = <T extends ViewAgg>(fns: T[]): T[] => [
  ...(AGG_ORDER as T[]).filter((fn) => fns.includes(fn)),
  ...fns.filter((fn) => !AGG_ORDER.includes(fn)),
];

/** A column type's aggregation functions, in the mock-up's order. */
export const aggChoices = (ct: ColumnType): AggFn[] => inAggOrder(aggFns(ct));

/** Column `cid`'s aggregations: its type's, and Of the totals if it's a formula of numbers. */
export const columnAggChoices = (vp: ViewParams, schema: Schema, cid: string): ViewAgg[] =>
  inAggOrder<ViewAgg>([...aggChoices(schema.columnType(cid)), ...(vp.totalsFormula(schema, cid) !== null ? ["ofTotals" as const] : [])]);

/** The aggregations any of `cs` can take. */
export const columnsAggChoices = (vp: ViewParams, schema: Schema, cs: readonly string[]): ViewAgg[] =>
  inAggOrder(Array.from(new Set(cs.flatMap((c) => columnAggChoices(vp, schema, c)))));

/** An aggregation's tooltip for column `cid`: Of the totals gives the formula. */
export const aggTitleFor = (vp: ViewParams, schema: Schema, cid: string, fn: ViewAgg): string | undefined =>
  fn === "ofTotals" ? formulaNote(vp, schema, cid) ?? aggTitle(fn) : aggTitle(fn);

/** Of the totals' formula for `cid`, as the menus show it beside the choice: "= sum(Profit) / sum(Sales)". */
export const formulaNote = (vp: ViewParams, schema: Schema, cid: string): string | null => {
  const f = vp.totalsFormula(schema, cid);
  return f !== null ? "= " + f.display : null;
};

/** How a column pivot's value shows, as its menu and block title say it. */
export const showAsLabel = (how: ShowAs): string =>
  how === "change" ? "变化量" : how === "pctChange" ? "变化率" : "值";

export const SHOW_AS: { how: ShowAs; label: string; title: string }[] = [
  { how: "value", label: "值", title: "各透视项的原值" },
  {
    how: "change",
    label: "与上一项的差值",
    title: "当前项减去上一项。首项留空，合计仍显示总值。",
  },
  {
    how: "pctChange",
    label: "相对上一项的变化率",
    title: "当前项与上一项的差值占上一项的百分比，首项留空。",
  },
];
