/*
 * The settings card of the Direct design (doc/direct-plan.md, phase 1): it
 * opens under a column's row in the sidebar's list, for that column or for
 * the selection, or under the Defaults row for a type default. As on the
 * mock-up's Direct-One, Direct-Many and Direct-Default boards.
 *
 * Each row is a setting: Aggregate, Format (Auto, Full, Custom or Sci, then
 * the decimals and the 1,000s separator), Text (Plain or Links) and, for
 * numbers, Colors (a palette, or none), Low → high and Center. For several
 * columns a choice is on when every column has it, and part-on when some do;
 * a select shows Mixed. Blue marks a column's own setting (for a type
 * default: one that differs from Tad's), and ↺ goes back to the default.
 *
 * The footer says where the other settings come from, with a link to the
 * type default's card (and from there, back).
 */
import * as React from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Immutable from "immutable";
import { StateRef } from "oneref";
import { AggFn, aggFns, ColumnKind, defaultAggFn, Schema } from "reltab";
import * as columnActions from "../../columnActions";
import { nCols } from "../../columnActions";
import * as sel from "../../columnSelection";
import { builtinColors, hasOwnDisplay } from "../../columnEdits";
import { canColor, colorable, columnColors, ColorSpec, defaultColorSettings, paletteById } from "../../colorScales";
import { ColorByPicker } from "./ColorByPicker";
import { directionOptions, Swatches, swatchOptions } from "./ColorControls";
import { AppState } from "../../AppState";
import { FormatOptions } from "../../FormatOptions";
import { NumFormatOptions, FormatMethod } from "../../NumFormatOptions";
import { TextFormatOptions } from "../../TextFormatOptions";
import { builtinDefaultFormat, ViewParams } from "../../ViewParams";
import { ViewState } from "../../ViewState";
import {
  aggChoices,
  aggLabel,
  aggTitle,
  aggTitleFor,
  columnAggChoices,
  formulaNote,
  inAggOrder,
  ViewAgg,
} from "./aggs";
import { formatSummary, kindName, loadedRows } from "./FormatEditor";
import { CloseGlyph, MoreGlyph, ResetGlyph } from "./glyphs";
import { ChevronDown } from "./icons";
import * as calcActions from "../../calcActions";
import { calcInfo, hasPartNames, partName, rangeLabel } from "../../calcColumns";
import { DateFormatOptions, formatDateAs, GRAIN_FORMATS } from "../../DateFormatOptions";
import { canCalc, NewColumnSub } from "./NewColumnMenu";
import "./ui.css";
import { getNumberLocale } from "../../numberLocale";

/** A card's columns (`title`: its name, when it's the selection's own card, as "3 selected"), or a type default. */
export type CardTarget = { columns: string[]; title?: string } | { kind: ColumnKind };

/** The kinds of column that have a type default card. */
export const DEFAULT_KINDS: ColumnKind[] = ["integer", "real", "string"];

export const isNumKind = (kind: ColumnKind) => kind === "integer" || kind === "real";

/** "2 Sum, 1 Avg": what the columns have, when they differ (otherwise ""). */
const tally = <T,>(vals: T[], name: (v: T) => string): string => {
  const counts = new Map<string, number>();
  vals.forEach((v) => counts.set(name(v), (counts.get(name(v)) ?? 0) + 1));
  return counts.size > 1
    ? Array.from(counts.entries())
        .map(([k, n]) => `${n} 列${k}`)
        .join(", ")
    : "";
};

/** "a, b or c". */
const orList = (items: string[]) =>
  items.length <= 1 ? items.join("") : `${items.slice(0, -1).join("、")}或${items[items.length - 1]}`;

/** "2 integer, 1 text": how many of each kind. */
export const kindsOf = (schema: Schema, cs: readonly string[]): string =>
  tallyAll(cs.map((c) => kindName(schema.columnType(c).kind).toLowerCase()));

const tallyAll = (names: string[]): string => {
  const counts = new Map<string, number>();
  names.forEach((k) => counts.set(k, (counts.get(k) ?? 0) + 1));
  return Array.from(counts.entries())
    .map(([k, n]) => `${n} 列${k}`)
    .join(", ");
};

// --- The rows ---

interface SegOption<V> {
  v: V;
  label: React.ReactNode;
  title?: string;
}

/** Segmented choices: on when every value is this one, part-on when some are. */
function Seg<V>(props: {
  label: string;
  vals: V[];
  options: SegOption<V>[];
  allOwn: boolean;
  apply: (v: V) => void;
  className?: string;
}) {
  const { label, vals, options, allOwn, apply, className } = props;
  return (
    <div className={"tui-seg" + (className ? " " + className : "")} role="group" aria-label={label}>
      {options.map((o) => {
        const n = vals.filter((v) => v === o.v).length;
        const on = vals.length > 0 && n === vals.length;
        const part = n > 0 && !on;
        return (
          <button
            key={String(o.v)}
            type="button"
            className={"tui-segb" + (part ? " tui-part" : "") + (on && allOwn ? " tui-own" : "")}
            aria-pressed={on ? true : part ? "mixed" : false}
            aria-label={typeof o.label === "string" ? undefined : o.title}
            title={o.title}
            onClick={() => apply(o.v)}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

const CardRow: React.FC<{
  label: string;
  tip?: string;
  reset?: { title: string; onReset: () => void } | null;
  note?: string;
  children: React.ReactNode;
}> = ({ label, tip, reset, note, children }) => (
  <>
    <div className="tui-irow">
      <span className="tui-ilbl" title={tip}>
        {label}
      </span>
      <div className="tui-ictl">{children}</div>
      <span className="tui-ist">
        {reset ? (
          <button
            type="button"
            className="tui-rst"
            aria-label={reset.title}
            title={reset.title}
            onClick={reset.onReset}
          >
            <ResetGlyph />
          </button>
        ) : null}
      </span>
    </div>
    {note ? <div className="tui-inote">{note}</div> : null}
  </>
);

/** The aggregation select, with Mixed when the columns differ. */
const AggSelect: React.FC<{
  label: string;
  value: ViewAgg | null;
  choices: ViewAgg[];
  own: boolean;
  onChange: (fn: ViewAgg) => void;
  /** An aggregation's tooltip (Of the totals': the formula). */
  titleOf?: (fn: ViewAgg) => string | undefined;
}> = ({ label, value, choices, own, onChange, titleOf = aggTitle }) => (
  <span className="tui-aggwrap">
    <select
      className={"tui-aggsel tui-cardsel" + (value === null ? " tui-mixed" : own ? " tui-own" : "")}
      value={value ?? ""}
      aria-label={label}
      onChange={(e) => e.target.value && onChange(e.target.value as ViewAgg)}
    >
      <option value="" disabled>
        混合
      </option>
      {choices.map((fn) => (
        <option key={fn} value={fn} title={titleOf(fn)}>
          {aggLabel(fn)}
        </option>
      ))}
    </select>
    <ChevronDown size={12} strokeWidth={1.7} />
  </span>
);

/**
 * How a number column's values show: the mock-up's Auto, Full and Custom,
 * and (beyond the mock-up, which has no scientific notation) Sci: Custom's
 * fixed decimal places in scientific notation.
 */
type Method = FormatMethod | "sci" | "pct";

const methodOf = (f: NumFormatOptions): Method =>
  f.percent ? "pct" : f.formatMethod === "toLocaleString" && f.exponential ? "sci" : f.formatMethod;

/** Custom, Sci and % have a number of decimal places. */
const hasDecimals = (f: NumFormatOptions) => f.formatMethod === "toLocaleString";

const METHODS: SegOption<Method>[] = [
  { v: "auto", label: "自动", title: "最多 12 位有效数字" },
  { v: "toString", label: "完整", title: "按原值显示所有数位" },
  { v: "toLocaleString", label: "自定义", title: "固定小数位数" },
  { v: "sci", label: "科学计数", title: "科学计数法，使用固定小数位数" },
  { v: "pct", label: "%", title: "以固定小数位数显示百分比，例如 0.125 显示为 12.5%" },
];

const METHOD_WHAT: Record<Method, string> = {
  auto: "自动显示数字",
  toString: "完整精度",
  toLocaleString: "自定义小数位数",
  sci: "科学计数法",
  pct: "百分比",
};

/**
 * The format change for choosing method `m`: Custom starts at 0 decimal
 * places for whole numbers and 2 for the rest, Sci at 2 and % at 1; each
 * keeps the decimal places of a format that has them.
 */
const methodPatch = (m: Method, f: NumFormatOptions, kind: string): Record<string, any> => {
  const decimalPlaces = hasDecimals(f)
    ? f.decimalPlaces
    : m === "pct"
    ? 1
    : m === "sci" || kind !== "integer"
    ? 2
    : 0;
  return m === "pct"
    ? { formatMethod: "toLocaleString", exponential: false, percent: true, decimalPlaces }
    : m === "sci"
    ? { formatMethod: "toLocaleString", exponential: true, percent: false, decimalPlaces }
    : m === "toLocaleString"
    ? { formatMethod: m, exponential: false, percent: false, decimalPlaces }
    : { formatMethod: m, exponential: false, percent: false };
};

const methodLabel = (m: Method) => String(METHODS.find((o) => o.v === m)?.label);

/** 1,000s separators, for Auto and Custom. */
const takesCommas = (f: NumFormatOptions) => ["auto", "toLocaleString", "pct"].includes(methodOf(f));

const COMMAS: SegOption<boolean>[] = [
  { v: true, label: "1,234", title: "使用千位分隔符" },
  { v: false, label: "1234", title: "不使用千位分隔符" },
];

const MAX_DECIMALS = 10;

/** The decimals stepper (Custom and Sci), then the 1,000s separators (Auto and Custom). */
const DigitsRow: React.FC<{
  /** The decimal places: the fewest and the most, if they all have them; else null. */
  decimals: [number, number] | null;
  /** With separators or not, for each column that takes them (none: no choice). */
  commas: boolean[];
  allOwn: boolean;
  onStep: (step: number) => void;
  onCommas: (on: boolean) => void;
}> = ({ decimals, commas, allOwn, onStep, onCommas }) => (
  // No reset of its own (Format's covers it), so its controls take that room too.
  <div className="tui-irow tui-digits">
    <span className="tui-ilbl" />
    <div className="tui-ictl">
      {decimals !== null ? (
        <>
          <div className="tui-dstep">
            <button
              type="button"
              aria-label="减少一位小数"
              disabled={decimals[1] <= 0}
              onClick={() => onStep(-1)}
            >
              −
            </button>
            <output aria-label="小数位数">
              {decimals[0] === decimals[1] ? decimals[0] : `${decimals[0]}–${decimals[1]}`}
            </output>
            <button
              type="button"
              aria-label="增加一位小数"
              disabled={decimals[0] >= MAX_DECIMALS}
              onClick={() => onStep(1)}
            >
              +
            </button>
          </div>
          <span className="tui-dim tui-small tui-declbl">位小数</span>
        </>
      ) : null}
      {commas.length > 0 ? (
        <Seg
          label="数位"
          className="tui-pushright"
          vals={commas}
          options={COMMAS}
          allOwn={allOwn}
          apply={onCommas}
        />
      ) : null}
    </div>
  </div>
);

const TEXT_OPTIONS: SegOption<boolean>[] = [
  { v: false, label: "纯文本", title: "纯文本" },
  { v: true, label: "链接", title: "将网址显示为链接" },
];

// --- The card ---

export interface ColumnCardProps {
  target: CardTarget;
  viewState: ViewState;
  stateRef: StateRef<AppState>;
  /** Where the beak points, from the card's left edge (px). */
  beak?: number;
}

/** The ⋯ menu's items: [label, action], an item of its own, or null for a separator. */
type CardAction = [string, () => void] | { node: React.ReactNode } | null;

const CardShell: React.FC<{
  className: string;
  ariaLabel: string;
  title: string;
  sub: string;
  subTitle?: string;
  actions: CardAction[];
  beak?: number;
  onClose: () => void;
  foot: React.ReactNode;
  children: React.ReactNode;
}> = ({ className, ariaLabel, title, sub, subTitle, actions, beak, onClose, foot, children }) => (
  <div
    className={"tui-dcard " + className}
    role="group"
    aria-label={ariaLabel}
    style={beak !== undefined ? ({ "--tui-beak": `${beak}px` } as React.CSSProperties) : undefined}
    onKeyDown={(e) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    }}
  >
    <div className="tui-ihead">
      <div className="tui-ititles">
        <span className="tui-ititle">{title}</span>
        <span className="tui-isub" title={subTitle}>
          {sub}
        </span>
      </div>
      <div className="tui-iacts">
        {actions.length > 0 ? (
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="tui-selact" aria-label={`${title}的更多操作`} title="更多">
                <MoreGlyph />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                className="tad-ui tui-menu tui-cardmenu"
                align="end"
                sideOffset={4}
                collisionPadding={8}
              >
                {actions.map((a, i) =>
                  a === null ? (
                    <DropdownMenu.Separator key={i} className="tui-sep" />
                  ) : "node" in a ? (
                    <React.Fragment key={i}>{a.node}</React.Fragment>
                  ) : (
                    <DropdownMenu.Item key={i} className="tui-mi" onSelect={a[1]}>
                      <span>{a[0]}</span>
                    </DropdownMenu.Item>
                  )
                )}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        ) : null}
        <button
          type="button"
          className="tui-selact"
          aria-label="关闭设置"
          title="关闭（Esc）"
          onClick={onClose}
        >
          <CloseGlyph />
        </button>
      </div>
    </div>
    <div className="tui-irows">{children}</div>
    {foot}
  </div>
);

export const ColumnCard: React.FC<ColumnCardProps> = (props) =>
  "kind" in props.target ? (
    <DefaultCard {...props} kind={props.target.kind} />
  ) : (
    <ColumnsCard {...props} columns={props.target.columns} setTitle={props.target.title} />
  );

/** The largest loaded value of a number column (it shows the most of a format). */
const largestLoaded = (viewState: ViewState, column: string): number | bigint | null => {
  let max: number | bigint | null = null;
  for (const r of loadedRows(viewState)) {
    const v = r?.[column];
    if ((typeof v === "number" || typeof v === "bigint") && (max === null || v > max)) {
      max = v;
    }
  }
  return max;
};

const asNum = (f: FormatOptions | undefined): NumFormatOptions | null =>
  f instanceof NumFormatOptions ? f : null;

/** The calculated column's SQL, if `c` is one. */
const calcSql = (vp: ViewParams, c: string): string | null => vp.calcColumns.find((x) => x.id === c)?.sql ?? null;

/** Whether a number column shows as names (Mar) or ranges (500–1,000), not as numbers. */
const showsAsLabel = (vp: ViewParams, c: string): boolean => {
  const own = asNum(vp.columnFormats.get(c));
  const sql = calcSql(vp, c);
  return (
    !!own?.rangeStep ||
    (sql !== null && hasPartNames(calcInfo(sql).part) && !!own?.names)
  );
};

/** A value from the middle of the loaded ones (as the mock-up's examples are), or null. */
const middleLoaded = (viewState: ViewState, c: string): any => {
  const vs: any[] = [];
  for (const r of loadedRows(viewState)) {
    const v = r?.[c];
    if (v != null) {
      vs.push(v);
    }
  }
  vs.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return vs.length > 0 ? vs[Math.floor(vs.length / 2)] : null;
};

interface LabelChoices {
  /** The row's label: Format for a date, Show as for a number. */
  label: string;
  options: { text: string; patch: Record<string, any>; what: string }[];
  /** The option that's on. */
  on: number;
}

/**
 * The ways a column's values can read, as the mock-up's labelOpts: a date in
 * the formats that suit its grain; a month, weekday or quarter number as a
 * name or the number; a range's start as the range or the number. Each
 * option shows a value from the column that way. Null for other columns.
 */
export const labelChoices = (viewState: ViewState, c: string, example?: any): LabelChoices | null => {
  const { viewParams: vp, baseSchema: schema } = viewState;
  const ct = schema.columnType(c);
  const sql = calcSql(vp, c);
  const info = sql !== null ? calcInfo(sql) : {};
  const own = vp.columnFormats.get(c);
  const sample = example !== undefined ? example : middleLoaded(viewState, c);
  if (ct.kind === "date" || (ct.kind === "timestamp" && info.grain !== undefined)) {
    const ids = GRAIN_FORMATS[info.grain ?? "day"];
    const cur = own instanceof DateFormatOptions && ids.includes(own.dateFormat) ? own.dateFormat : ids[0];
    const text = sample !== null ? ct.stringRender(sample) : new Date().toISOString().slice(0, 10);
    return {
      label: "格式",
      options: ids.map((id) => ({
        text: formatDateAs(text, id),
        patch: { dateFormat: id },
        what: "日期显示为" + formatDateAs(text, id),
      })),
      on: ids.indexOf(cur),
    };
  }
  if (ct.kind !== "integer" && ct.kind !== "real") {
    return null;
  }
  const n = sample === null ? null : Number(sample);
  const num = asNum(own);
  if (hasPartNames(info.part)) {
    const v = n ?? (info.part === "isodow" ? 1 : 3);
    return {
      label: "显示方式",
      options: [
        { text: partName(info.part, v) ?? String(v), patch: { names: true, commas: false }, what: "名称" },
        { text: String(v), patch: { names: false, commas: false }, what: "数字" },
      ],
      on: num?.names ? 0 : 1,
    };
  }
  const step = num?.rangeStep ?? info.range;
  if (step) {
    const v = n ?? step;
    return {
      label: "显示方式",
      options: [
        { text: rangeLabel(v, step, ct.kind === "integer"), patch: { rangeStep: step }, what: "区间" },
        { text: v.toLocaleString(getNumberLocale()), patch: { rangeStep: null }, what: "数字" },
      ],
      on: num?.rangeStep ? 0 : 1,
    };
  }
  return null;
};

const ColumnsCard: React.FC<ColumnCardProps & { columns: string[]; setTitle?: string }> = ({
  columns: SC,
  setTitle,
  viewState,
  stateRef,
  beak,
}) => {
  const { viewParams: vp, baseSchema: schema, colSel } = viewState;
  const kindOf = (c: string) => schema.columnType(c).kind as ColumnKind;
  const one = SC.length === 1 ? SC[0] : null;
  const nums = SC.filter((c) => isNumKind(kindOf(c)));
  const texts = SC.filter((c) => kindOf(c) === "string");
  const both = nums.length > 0 && texts.length > 0;
  const fmtOf = (c: string) => vp.getColumnFormat(schema, c);
  const ownFmt = (c: string) => vp.columnFormats.has(c);
  const close = () => columnActions.clearSelection(stateRef);
  const kn = one ? kindName(kindOf(one)) : "";
  const defaultFormatOf = (c: string) => vp.defaultFormats.get(kindOf(c)) as FormatOptions | undefined;
  const hidden = (c: string) => !vp.displayColumns.includes(c);

  const rows: React.ReactNode[] = [];

  // Aggregate
  const aggV = SC.map((c) => vp.getAggFn(schema, c));
  const aggOwn = SC.map((c) => c in vp.aggMap);
  const sameAgg = aggV.every((a) => a === aggV[0]);
  const choices = inAggOrder(
    Array.from(new Set(SC.flatMap((c): ViewAgg[] => [...aggFns(schema.columnType(c)), ...columnAggChoices(vp, schema, c)])))
  );
  const fxNote = one !== null && sameAgg && aggV[0] === "ofTotals" ? formulaNote(vp, schema, one) : null;
  const textChoices = texts.length > 0 ? aggChoices(schema.columnType(texts[0])).map(aggLabel) : [];
  rows.push(
    <CardRow
      key="agg"
      label="汇总"
      tip="设置透视行和合计行的汇总方式"
      reset={
        aggOwn.some(Boolean)
          ? {
              title: one
                ? `使用${kn}默认设置（${aggLabel(vp.getDefaultAggFn(schema.columnType(one)))}）`
                : "使用各列类型的默认设置",
              onReset: () => columnActions.clearAggs(SC, stateRef),
            }
          : null
      }
      note={
        !sameAgg
          ? tally(aggV, aggLabel)
          : fxNote !== null
          ? fxNote
          : nums.length > 0 && nums.length < SC.length && texts.length > 0
          ? `文本列支持${orList(textChoices)}`
          : vp.vpivots.length === 0
          ? "在行透视时显示"
          : ""
      }
    >
      <AggSelect
        label="汇总"
        value={sameAgg ? aggV[0] : null}
        choices={choices}
        own={aggOwn.every(Boolean)}
        onChange={(fn) => columnActions.setAggs(SC, fn, stateRef)}
        titleOf={(fn) => (one !== null ? aggTitleFor(vp, schema, one, fn) : aggTitle(fn))}
      />
    </CardRow>
  );

  // How a single date, or a number that stands for a name or a range, reads:
  const labels = one ? labelChoices(viewState, one) : null;
  const plainNums = nums.filter((c) => !showsAsLabel(vp, c));

  // Format, for the numbers
  if (plainNums.length > 0) {
    const cs = plainNums;
    const fs = cs.map((c) => asNum(fmtOf(c))!);
    const mV = fs.map(methodOf);
    const fOwn = cs.map(ownFmt);
    let example = "";
    if (one) {
      const v = largestLoaded(viewState, one);
      const s = v !== null ? fmtOf(one).getFormatter(kindOf(one))(v) : null;
      example = s ? `显示为 ${s}` : "";
    }
    const def1 = one ? asNum(defaultFormatOf(one)) : null;
    rows.push(
      <CardRow
        key="fmt"
        label={both ? "数字" : "格式"}
        tip={"数字的显示方式" + (tally(mV, methodLabel) ? "。当前：" + tally(mV, methodLabel) : "")}
        reset={
          fOwn.some(Boolean)
            ? {
                title:
                  one && def1
                    ? `使用${kn}默认设置（${formatSummary(def1)}）`
                    : "使用各列类型的默认设置",
                onReset: () => columnActions.clearFormats(cs, stateRef),
              }
            : null
        }
        note={(cs.length < SC.length && !both ? `用于 ${cs.length} 个数值列` : "") || example}
      >
        <Seg
          label="格式"
          vals={mV}
          options={METHODS}
          allOwn={fOwn.every(Boolean)}
          apply={(m) =>
            columnActions.setFormats(
              cs,
              (f, c) => (f instanceof NumFormatOptions ? methodPatch(m, f, kindOf(c)) : null),
              METHOD_WHAT[m],
              stateRef
            )
          }
        />
      </CardRow>
    );
    const notFull = cs.filter((c) => asNum(fmtOf(c))!.formatMethod !== "toString");
    if (notFull.length > 0) {
      const custom = notFull.filter((c) => hasDecimals(asNum(fmtOf(c))!));
      const dps = custom.map((c) => asNum(fmtOf(c))!.decimalPlaces ?? 0);
      const withCommas = notFull.filter((c) => takesCommas(asNum(fmtOf(c))!));
      rows.push(
        <DigitsRow
          key="digits"
          decimals={
            custom.length > 0 && custom.length === notFull.length
              ? [Math.min(...dps), Math.max(...dps)]
              : null
          }
          commas={withCommas.map((c) => asNum(fmtOf(c))!.commas)}
          allOwn={notFull.every(ownFmt)}
          onStep={(step) =>
            columnActions.setFormats(
              custom,
              (f) =>
                f instanceof NumFormatOptions
                  ? { decimalPlaces: Math.max(0, Math.min(MAX_DECIMALS, (f.decimalPlaces ?? 0) + step)) }
                  : null,
              step < 0 ? "减少一位小数" : "增加一位小数",
              stateRef
            )
          }
          onCommas={(on) =>
            columnActions.setFormats(
              withCommas,
              (f) => (f instanceof NumFormatOptions ? { commas: on } : null),
              on ? "使用千位分隔符" : "不使用千位分隔符",
              stateRef
            )
          }
        />
      );
    }
  }

  if (labels !== null) {
    const own = ownFmt(one!);
    rows.push(
      <CardRow
        key="labels"
        label={labels.label}
        tip="值的显示方式"
        reset={own ? { title: `使用${kn}的默认设置`, onReset: () => columnActions.clearFormats([one!], stateRef) } : null}
      >
        <Seg
          label={labels.label}
          className="tui-wrap"
          vals={[labels.on]}
          options={labels.options.map((o, i) => ({ v: i, label: o.text, title: o.text }))}
          allOwn={own}
          apply={(i) => columnActions.setFormats([one!], () => labels.options[i].patch, labels.options[i].what, stateRef)}
        />
      </CardRow>
    );
  }

  // Text
  if (texts.length > 0) {
    const lV = texts.map((c) => (fmtOf(c) as TextFormatOptions).urlsAsHyperlinks);
    rows.push(
      <CardRow
        key="text"
        label={both ? "文本" : "格式"}
        tip={"文本的显示方式" + (tally(lV, (v) => (v ? "links" : "plain")) ? "。当前：" + tally(lV, (v) => (v ? "links" : "plain")) : "")}
        reset={
          texts.some(ownFmt)
            ? { title: "使用文本列的默认设置", onReset: () => columnActions.clearFormats(texts, stateRef) }
            : null
        }
      >
        <Seg
          label="文本"
          vals={lV}
          options={TEXT_OPTIONS}
          allOwn={texts.every(ownFmt)}
          apply={(v) =>
            columnActions.setFormats(
              texts,
              (f) => (f instanceof TextFormatOptions ? { urlsAsHyperlinks: v } : null),
              v ? "网址显示为链接" : "纯文本",
              stateRef
            )
          }
        />
      </CardRow>
    );
  }

  // Colours by value: a number column's own, or (any column) a number column's.
  const tinted = SC.filter((c) => canColor(schema, c));
  if (tinted.length > 0) {
    rows.push(...colorRows(tinted, SC.length, one, vp, schema, stateRef, viewState));
  }

  // The footer: where the rest comes from.
  const ks = DEFAULT_KINDS.filter((k) => SC.some((c) => kindOf(c) === k));
  const own = SC.some((c) => hasOwnDisplay(vp, c));
  const openDefault = (k: ColumnKind) =>
    columnActions.updateSelection((s) => ({ ...s, cardDef: k }), stateRef);
  const foot =
    ks.length > 0 ? (
      <div className="tui-dfoot">
        <span>
          {(own ? "蓝色项由本列设置，其余使用" : "全部使用") +
            (ks.length === 1 ? "the" : "各列类型的默认设置：")}
        </span>
        {ks.map((k) => {
          const n = schema.columns.filter((c) => kindOf(c) === k).length;
          return (
            <button
              key={k}
              type="button"
              className="tui-link"
              title={`${kindName(k)}列的默认设置（${nCols(n)}）`}
              onClick={() => openDefault(k)}
            >
              {(ks.length === 1 ? `${kindName(k)}默认设置` : kindName(k)) + " ›"}
            </button>
          );
        })}
      </div>
    ) : null;

  const ownD = SC.filter((c) => hasOwnDisplay(vp, c));
  const actions: CardAction[] = [
    [one ? "仅显示此列" : `仅显示这 ${SC.length} 列`, () => columnActions.showOnly(SC, stateRef)],
  ];
  if (one && !hidden(one) && canCalc(viewState) && !(one in viewState.calcErrors)) {
    actions.push({
      node: (
        <NewColumnSub
          column={one}
          viewState={viewState}
          stateRef={stateRef}
          label={`从 ${schema.displayName(one)} 新建列…`}
          icon={false}
        />
      ),
    });
  }
  if (one && vp.calcColumns.some((c) => c.id === one)) {
    actions.push(["编辑计算公式…", () => calcActions.editFormula(one, stateRef)]);
  }
  if (ownD.length > 0) {
    actions.push(null, ["恢复默认显示设置", () => columnActions.resetDisplay(SC, stateRef)]);
  }

  const names = SC.map((c) => schema.displayName(c));
  return (
    <CardShell
      className="tui-cols"
      ariaLabel={"设置：" + (one ? schema.displayName(one) : nCols(SC.length))}
      title={setTitle ?? (one ? schema.displayName(one) : nCols(SC.length))}
      sub={one ? kn + (hidden(one) ? "（已隐藏）" : "") : `${kindsOf(schema, SC)}：${names.join("、")}`}
      subTitle={one ? undefined : names.join(", ")}
      actions={actions}
      beak={beak}
      onClose={close}
      foot={foot}
    >
      {rows}
    </CardShell>
  );
};

// --- Colours by value (the mock-up's Colors, Low → high and Center rows) ---

const CENTERS: SegOption<"zero" | "mean">[] = [
  { v: "zero", label: "零" },
  { v: "mean", label: "平均值" },
];

/** The colour rows of the columns that can be coloured (`nums`: numbers by their own values, or any column by a number column's). */
const colorRows = (
  nums: string[],
  nSelected: number,
  one: string | null,
  vp: ViewParams,
  schema: Schema,
  stateRef: StateRef<AppState>,
  viewState: ViewState
): React.ReactNode[] => {
  const rows: React.ReactNode[] = [];
  const kindOf = (c: string) => schema.columnType(c).kind as ColumnKind;
  const specs = new Map<string, ColorSpec | null>(nums.map((c) => [c, columnColors(vp, schema, c)]));
  const colV = nums.map((c) => specs.get(c)?.palette.id ?? null);
  const nk1 = nums.every((c) => kindOf(c) === kindOf(nums[0])) ? kindOf(nums[0]) : null;
  const def1 = nk1 ? defaultColorSettings(vp, nk1) : null;
  const colOwn = (c: string) => {
    const o = vp.columnColors[c];
    return o != null && (o.on !== undefined || o.palette !== undefined);
  };
  const mix = tally(colV, (v) => (v ? paletteById(v)?.name ?? v : "不着色"));
  const inh = one ? defaultColorSettings(vp, kindOf(one)) : null;
  const allNums = nums.every((c) => colorable(kindOf(c)));
  // A pivoted column's colours colour its labels in the pivot column (the leaf label column's, the leaf rows').
  const labelNote =
    one !== null && vp.vpivots.includes(one)
      ? `为透视列中的 ${schema.displayName(one)} 标签着色`
      : one !== null && vp.pivotLeafColumn === one && vp.vpivots.length > 0
      ? "同时为透视列明细行的标签着色"
      : undefined;
  const note = nums.length < nSelected ? `应用于所选 ${nSelected} 列中的 ${nums.length} 列` : labelNote;
  rows.push(
    <CardRow
      key="colors"
      label="着色"
      tip={
        (allNums
          ? "按值为单元格着色，可用单色渐变或以中点区分的双色渐变"
          : "按数值列着色，默认使用参与排序的数值列") +
        (mix ? "。当前：" + mix : "")
      }
      reset={
        nums.some(colOwn)
          ? {
              title: inh
                ? colorable(kindOf(one!))
                  ? `使用${kindName(kindOf(one!))}默认设置（${inh.on ? paletteById(inh.palette)?.name : "不着色"}）`
                  : "不着色"
                : "使用各列类型的默认设置",
              onReset: () => columnActions.clearColors(nums, stateRef),
            }
          : null
      }
      note={note}
    >
      <Swatches
        label="着色"
        vals={colV}
        options={swatchOptions(
          def1 && nk1 && colorable(nk1) ? (def1.on ? def1.palette : null) : undefined,
          nk1 && colorable(nk1) ? kindName(nk1) : ""
        )}
        allOwn={nums.every(colOwn)}
        apply={(v) => columnActions.setColorPalette(nums, v, stateRef)}
      />
    </CardRow>
  );
  const colored = nums.filter((c) => specs.get(c) != null);
  if (colored.length > 0) {
    const cspecs = colored.map((c) => specs.get(c)!);
    const ownOf = (key: "reversed" | "center") => (c: string) => vp.columnColors[c]?.[key] !== undefined;
    // By: whose values set the colours (the mock-up's By row).
    const byV = cspecs.map((sp) => sp.by ?? "");
    const sameBy = byV.every((b) => b === byV[0]);
    const byOwn = byV.some((b) => b !== "");
    const src = sameBy && byV[0] !== "" ? byV[0] : null;
    // (Only number columns can be coloured by their own values.)
    const ownOK = colored.every((c) => colorable(kindOf(c)));
    const byNotes: string[] = [];
    if (src !== null && !vp.displayColumns.includes(src) && !vp.values.includes(src)) {
      byNotes.push(`仍使用已隐藏的 ${src} 列着色`);
    }
    // (Below zero: in the range of the values that set the colours, at the top level.)
    const top = viewState.queryView?.levelStats?.[1];
    if (src !== null && colored.some((c) => (top?.[c]?.lo ?? 0) < 0) && cspecs.some((sp) => sp.palette.kind !== "div")) {
      byNotes.push(`${src} 含有负值，可用双色渐变区分正负值`);
    }
    const pivoted = vp.vpivots.length > 0 || vp.colPivot.length > 0;
    rows.push(
      <CardRow
        key="by"
        label="依据"
        tip={
          "着色依据：" +
          (ownOK ? "本列或其他数值列" : "某个数值列") +
          "（包括隐藏列）" +
          (sameBy ? "" : "。当前：" + tally(byV, (b) => b || "各列自身的值"))
        }
        reset={
          byOwn && colored.some((c) => colorable(kindOf(c)))
            ? {
                title: `按${colored.length === 1 ? "本列" : "各列"}自身的值着色`,
                onReset: () =>
                  columnActions.setColorBy(
                    colored.filter((c) => colorable(kindOf(c))),
                    "",
                    stateRef
                  ),
              }
            : null
        }
        note={byNotes.length > 0 ? byNotes.join(". ") : undefined}
      >
        <ColorByPicker
          vp={vp}
          schema={schema}
          choices={schema.columns.filter((c) => colorable(schema.columnType(c).kind) && !(one !== null && c === one))}
          value={sameBy ? byV[0] : null}
          own={byOwn}
          ownOK={ownOK}
          agg={src !== null && pivoted ? vp.getAggFn(schema, src) : null}
          onAggChange={(fn) => columnActions.setAggs([src!], fn, stateRef)}
          onChange={(b) => columnActions.setColorBy(colored, b, stateRef)}
        />
      </CardRow>
    );
    rows.push(
      <CardRow
        key="direction"
        label="低 → 高"
        tip="选择高值对应的颜色"
        reset={
          colored.some(ownOf("reversed"))
            ? {
                title: "使用默认方向",
                onReset: () =>
                  columnActions.setColorField(colored, "reversed", undefined, "默认方向", stateRef),
              }
            : null
        }
      >
        <Seg
          label="低 → 高"
          vals={cspecs.map((sp) => sp.reversed)}
          options={directionOptions(cspecs[0].palette)}
          allOwn={colored.every(ownOf("reversed"))}
          apply={(v) => columnActions.setColorField(colored, "reversed", v, "已反转颜色", stateRef)}
        />
      </CardRow>
    );
    if (cspecs.every((sp) => sp.palette.kind === "div")) {
      rows.push(
        <CardRow
          key="center"
          label="中点"
          tip="使用中性色的值"
          reset={
            colored.some(ownOf("center"))
              ? {
                  title: "使用默认中点",
                  onReset: () =>
                    columnActions.setColorField(colored, "center", undefined, "默认中点", stateRef),
                }
              : null
          }
        >
          <Seg
            label="中点"
            vals={cspecs.map((sp) => sp.center)}
            options={CENTERS}
            allOwn={colored.every(ownOf("center"))}
            apply={(v) =>
              columnActions.setColorField(
                colored,
                "center",
                v,
                v === "mean" ? "以平均值为中点" : "以零为中点",
                stateRef
              )
            }
          />
        </CardRow>
      );
    }
  }
  return rows;
};

/** A number type default's colour rows. */
const defaultColorRows = (k: ColumnKind, vp: ViewParams, stateRef: StateRef<AppState>): React.ReactNode[] => {
  const rows: React.ReactNode[] = [];
  const kl = kindName(k).toLowerCase();
  const hd = defaultColorSettings(vp, k);
  const b = builtinColors(k);
  const own = hd.on !== b.on || (hd.on && hd.palette !== b.palette);
  rows.push(
    <CardRow
      key="colors"
      label="着色"
      tip={`设置是否默认按值为所有${kl}列着色`}
      reset={
        own
          ? {
              title: `使用 Tad CN 的默认设置（${b.on ? paletteById(b.palette)?.name : "不着色"}）`,
              onReset: () => columnActions.setDefaultColors(k, { on: b.on, palette: b.palette }, stateRef),
            }
          : null
      }
      note={hd.on ? `${kl}列默认着色，单列设置优先` : `只为单独设置的${kl}列着色`}
    >
      <Swatches
        label="着色"
        vals={[hd.on ? hd.palette : null]}
        options={swatchOptions(undefined, "")}
        allOwn={own}
        apply={(v) =>
          columnActions.setDefaultColors(k, v !== null ? { on: true, palette: v } : { on: false }, stateRef)
        }
      />
    </CardRow>
  );
  const palette = paletteById(hd.palette);
  if (hd.on && palette) {
    const revOwn = hd.reversed !== b.reversed;
    rows.push(
      <CardRow
        key="direction"
        label="低 → 高"
        tip="选择高值对应的颜色"
        reset={
          revOwn
            ? { title: "使用 Tad CN 的默认设置", onReset: () => columnActions.setDefaultColors(k, { reversed: b.reversed }, stateRef) }
            : null
        }
      >
        <Seg
          label="低 → 高"
          vals={[hd.reversed]}
          options={directionOptions(palette)}
          allOwn={revOwn}
          apply={(v) => columnActions.setDefaultColors(k, { reversed: v }, stateRef)}
        />
      </CardRow>
    );
  }
  return rows;
};

const DefaultCard: React.FC<ColumnCardProps & { kind: ColumnKind }> = ({
  kind: k,
  viewState,
  stateRef,
  beak,
}) => {
  const { viewParams: vp, baseSchema: schema, colSel } = viewState;
  const ct = schema.dialect.coreColumnTypes[k as "integer" | "real" | "string"];
  const kl = kindName(k).toLowerCase();
  const ofKind = schema.columns.filter((c) => schema.columnType(c).kind === k);
  const close = () => columnActions.clearSelection(stateRef);
  const rows: React.ReactNode[] = [];

  const agg = vp.getDefaultAggFn(ct);
  const builtinAgg = defaultAggFn(ct);
  rows.push(
    <CardRow
      key="agg"
      label="汇总"
      tip="设置透视行和合计行的汇总方式"
      reset={
        agg !== builtinAgg
          ? {
              title: `使用 Tad CN 的默认设置（${aggLabel(builtinAgg)}）`,
              onReset: () => columnActions.setDefaultAgg(k, null, stateRef),
            }
          : null
      }
    >
      <AggSelect
        label="汇总"
        value={agg}
        choices={aggChoices(ct)}
        own={agg !== builtinAgg}
        onChange={(fn) => columnActions.setDefaultAgg(k, fn as AggFn, stateRef)}
      />
    </CardRow>
  );

  const fd = vp.defaultFormats.get(k) as FormatOptions | undefined;
  const builtin = builtinDefaultFormat(k);
  const fOwn = fd != null && builtin != null && !Immutable.is(fd, builtin);
  const nf = asNum(fd);
  if (nf) {
    rows.push(
      <CardRow
        key="fmt"
        label="格式"
        tip="数字的显示方式"
        reset={
          fOwn
            ? {
                title: `使用 Tad CN 的默认设置（${formatSummary(builtin as NumFormatOptions)}）`,
                onReset: () => columnActions.setDefaultFormat(k, null, stateRef),
              }
            : null
        }
      >
        <Seg
          label="格式"
          vals={[methodOf(nf)]}
          options={METHODS}
          allOwn={fOwn}
          apply={(m) => columnActions.setDefaultFormat(k, methodPatch(m, nf, k), stateRef)}
        />
      </CardRow>
    );
    if (nf.formatMethod !== "toString") {
      const dp = nf.decimalPlaces ?? 0;
      rows.push(
        <DigitsRow
          key="digits"
          decimals={hasDecimals(nf) ? [dp, dp] : null}
          commas={takesCommas(nf) ? [nf.commas] : []}
          allOwn={fOwn}
          onStep={(step) =>
            columnActions.setDefaultFormat(
              k,
              { decimalPlaces: Math.max(0, Math.min(MAX_DECIMALS, dp + step)) },
              stateRef
            )
          }
          onCommas={(on) => columnActions.setDefaultFormat(k, { commas: on }, stateRef)}
        />
      );
    }
    rows.push(...defaultColorRows(k, vp, stateRef));
  } else if (fd instanceof TextFormatOptions) {
    rows.push(
      <CardRow
        key="text"
        label="格式"
        tip="文本的显示方式"
        reset={
          fOwn
            ? {
                title: `使用 Tad CN 的默认设置（${(builtin as TextFormatOptions).urlsAsHyperlinks ? "链接" : "纯文本"}）`,
                onReset: () => columnActions.setDefaultFormat(k, null, stateRef),
              }
            : null
        }
      >
        <Seg
          label="文本"
          vals={[fd.urlsAsHyperlinks]}
          options={TEXT_OPTIONS}
          allOwn={fOwn}
          apply={(v) => columnActions.setDefaultFormat(k, { urlsAsHyperlinks: v }, stateRef)}
        />
      </CardRow>
    );
  }

  const back = sel.cardColumn({ ...colSel, cardDef: null }) ?? (sel.setCardOpen({ ...colSel, cardDef: null }) ? sel.SET_CARD : null);
  const SC = schema.columns.filter((c) => colSel.sel.includes(c));
  const foot = (
    <div className="tui-dfoot">
      <span>蓝色项与 Tad CN 的默认值不同。单列设置优先。</span>
      {back !== null ? (
        <button
          type="button"
          className="tui-link"
          title="返回列设置"
          onClick={() => columnActions.updateSelection((s) => ({ ...s, cardDef: null }), stateRef)}
        >
          ‹ 返回 {SC.length === 1 ? schema.displayName(SC[0]) : nCols(SC.length)}
        </button>
      ) : null}
    </div>
  );

  const actions: CardAction[] = [];
  if (ofKind.length > 0) {
    actions.push([
      `选择这 ${ofKind.length} 个${kl}列`,
      () => {
        const order = vp.orderedColumns(schema.columns);
        columnActions.updateSelection(() => sel.openCard(ofKind, order), stateRef);
      },
    ]);
  }
  actions.push(["恢复 Tad CN 的默认设置", () => columnActions.resetTypeDefault(k, stateRef)]);

  return (
    <CardShell
      className="tui-def"
      ariaLabel={`${kindName(k)}列设置`}
      title={`${kindName(k)}默认设置`}
      sub={
        ofKind.length > 0
          ? `本表的 ${ofKind.length} 个${kl}列默认使用这些设置`
          : "当前表格没有此类型的列，新建列时将使用这些设置"
      }
      actions={actions}
      beak={beak}
      onClose={close}
      foot={foot}
    >
      {rows}
    </CardShell>
  );
};
