/*
 * A column pivot's header options (doc/direct-plan.md, phase 4), as the
 * mock-up's "Column headers" popover: where the values go (with more than
 * one), the keys' order, how each pivot column's keys read, the values'
 * names, whether the names show how they're combined, and the totals.
 */
import * as React from "react";
import { StateRef } from "oneref";
import { AppState } from "../../AppState";
import * as columnActions from "../../columnActions";
import { Spread } from "../../colPivots";
import { ViewState } from "../../ViewState";
import { aggLabel } from "./aggs";
import { labelChoices } from "./ColumnCard";
import { Switch } from "./FormatEditor";
import { X } from "./icons";

const SegRow: React.FC<{
  label: string;
  options: { label: string; on: boolean; pick: () => void }[];
  wrap?: boolean;
}> = ({ label, options, wrap }) => (
  <div className={"tui-frow" + (wrap ? " tui-frow-top" : "")}>
    <span className="tui-frow-label">{label}</span>
    <div className={"tui-seg" + (wrap ? " tui-wrap tui-cph-wrap" : "")} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.label}
          type="button"
          className="tui-segb"
          aria-pressed={o.on}
          onClick={o.pick}
        >
          {o.label}
        </button>
      ))}
    </div>
  </div>
);

/** A value's name in the headers: saved when it changes (empty for its column's name). */
const NameInput: React.FC<{ column: string; name: string; onName: (s: string) => void }> = ({
  column,
  name,
  onName,
}) => {
  const [text, setText] = React.useState(name);
  React.useEffect(() => setText(name), [name]);
  const save = () => {
    if (text.trim() !== name.trim()) {
      onName(text.trim());
    }
  };
  return (
    <input
      type="text"
      className="tui-nin"
      value={text}
      placeholder={column}
      aria-label={`${column} 在表头中的名称`}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          save();
        }
        e.stopPropagation();
      }}
    />
  );
};

export const ColPivotOptionsPanel: React.FC<{
  viewState: ViewState;
  stateRef: StateRef<AppState>;
  spread: Spread;
  onClose: () => void;
}> = ({ viewState, stateRef, spread, onClose }) => {
  const { viewParams: vp, baseSchema: schema } = viewState;
  const opts = vp.colPivotOptions;
  const set = (patch: Partial<typeof opts>) => columnActions.setColPivotOptions(patch, stateRef);
  const values = spread.values;
  const cp = spread.colPivot;
  const first = schema.columnType(cp[0]).kind;
  const ordered = first === "date" || first === "timestamp" || first === "integer" || first === "real";
  const name = (v: string) => opts.valueNames[v] || schema.displayName(v);
  const a0 = values.length > 0 ? aggLabel(vp.getAggFn(schema, values[0])) : "求和";
  // How each pivot column's keys can read, shown with one of its keys:
  const dims = cp.flatMap((c, i) => {
    const ks = spread.keys.map((k) => k[i]).filter((v) => v !== null);
    const lc = labelChoices(viewState, c, ks.length > 0 ? ks[Math.floor(ks.length / 2)] : undefined);
    return lc !== null && lc.options.length > 1 ? [{ c, lc }] : [];
  });
  return (
    <div className="tui-cph" role="dialog" aria-label="列表头">
      <div className="tui-poph">
        <span className="tui-poph-title">列表头</span>
        <span className="tui-poph-note tui-cph-sub">按以下字段展开列 {cp.map((c) => schema.displayName(c)).join(" › ")}</span>
        <button type="button" className="tui-iconbtn" aria-label="关闭" onClick={onClose}>
          <X size={12} strokeWidth={1.8} />
        </button>
      </div>
      {values.length > 1 ? (
        <>
          <SegRow
            label="值"
            options={[
              { label: "在上方", on: opts.valuesAt === "top", pick: () => set({ valuesAt: "top" }) },
              { label: "在下方", on: opts.valuesAt === "bottom", pick: () => set({ valuesAt: "bottom" }) },
            ]}
          />
          <div className="tui-hint tui-cph-note">
            {opts.valuesAt === "top"
              ? "按值分块，下方排列对应的透视列"
              : "各透视列下方并排显示各值"}
          </div>
        </>
      ) : null}
      <SegRow
        label="顺序"
        options={[
          { label: ordered ? "最早在前" : "A 到 Z", on: !opts.newestFirst, pick: () => set({ newestFirst: false }) },
          { label: ordered ? "最新在前" : "Z 到 A", on: opts.newestFirst, pick: () => set({ newestFirst: true }) },
        ]}
      />
      {dims.map(({ c, lc }) => (
        <SegRow
          key={c}
          label={schema.displayName(c)}
          wrap
          options={lc.options.map((o, i) => ({
            label: o.text,
            on: i === lc.on,
            pick: () => columnActions.setFormats([c], () => o.patch, o.what, stateRef),
          }))}
        />
      ))}
      <div className="tui-psep" />
      <div className="tui-plbl">值的名称</div>
      {values.map((v) => (
        <div key={v} className="tui-frow">
          <span className="tui-dim">{schema.displayName(v)}</span>
          <NameInput
            column={schema.displayName(v)}
            name={opts.valueNames[v] ?? ""}
            onName={(s) => {
              const m = { ...opts.valueNames };
              if (s) {
                m[v] = s;
              } else {
                delete m[v];
              }
              set({ valueNames: m });
            }}
          />
        </div>
      ))}
      <Switch label="显示汇总方式" on={opts.aggInNames} onChange={(on) => set({ aggInNames: on })} />
      <div className="tui-hint tui-cph-note">
        {opts.aggInNames ? `例如 ${name(values[0] ?? "收入")} · ${a0}` : `仅显示 ${name(values[0] ?? "收入")}`}
      </div>
      <div className="tui-psep" />
      <Switch label="合计列" on={opts.totals} onChange={(on) => set({ totals: on })} />
      {cp.length > 1 ? (
        <Switch
          label={`按 ${cp.slice(0, -1).map((c) => schema.displayName(c)).join(" › ")} 显示小计`}
          on={opts.subtotals}
          onChange={(on) => set({ subtotals: on })}
        />
      ) : null}
    </div>
  );
};
