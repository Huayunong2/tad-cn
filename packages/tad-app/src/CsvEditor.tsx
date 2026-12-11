import * as React from "react";
import { ipcRenderer } from "electron";
import type { DataSourcePath } from "reltab";
import {
  CSV_EDIT_CELLS, CSV_EDIT_COLUMNS, CSV_EDIT_ROWS,
  CsvEditData, CsvEditSaved, CsvEditSnapshot,
} from "./csvEditTypes";
import "./csvEditor.css";

interface HostProps {
  children: (open: (source: DataSourcePath) => void) => React.ReactNode;
  onSaved: (origin: DataSourcePath, saved: CsvEditSaved) => void;
}

export function CsvEditorHost({ children, onSaved }: HostProps) {
  const [source, setSource] = React.useState<DataSourcePath | null>(null);
  return <>
    {children(setSource)}
    {source ? <CsvEditor source={source}
      onClose={() => setSource(null)}
      onSaved={(saved) => { setSource(null); onSaved(source, saved); }} /> : null}
  </>;
}

interface Cell { row: number; col: number }
interface Draft extends Cell { text: string }

const errorMessage = (error: unknown) => String(error instanceof Error ? error.message : error)
  .replace(/^Error invoking remote method '[^']+': (?:Error: )?/, "");

function pageSize(width: number) {
  return Math.max(1, Math.min(60, Math.floor(2400 / width)));
}

function CsvEditor({ source, onClose, onSaved }: {
  source: DataSourcePath;
  onClose: () => void;
  onSaved: (saved: CsvEditSaved) => void;
}) {
  const modal = React.useRef<HTMLDialogElement>(null);
  const [data, setData] = React.useState<CsvEditSnapshot | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [changed, setChanged] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [columnName, setColumnName] = React.useState<string | null>(null);
  const [discard, setDiscard] = React.useState(false);
  const [selected, setSelected] = React.useState<number | null>(null);
  const [page, setPage] = React.useState(0);
  const id = React.useId();
  const dirty = changed || (draft !== null && data?.rows[draft.row][draft.col] !== draft.text);

  React.useEffect(() => {
    modal.current?.showModal();
    let active = true;
    ipcRenderer.invoke("csv-edit-start", source).then(
      (snapshot: CsvEditSnapshot) => { if (active) setData(snapshot); },
      (err) => { if (active) setError(errorMessage(err)); }
    );
    return () => { active = false; ipcRenderer.send("csv-edit-close"); };
  }, [source]);

  React.useEffect(() => {
    if (!dirty && !busy) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty, busy]);

  const close = () => {
    if (busy || (!data && !error)) return;
    if (dirty) setDiscard(true);
    else onClose();
  };

  const applyDraft = (snapshot: CsvEditSnapshot, pending: Draft | null): CsvEditSnapshot => {
    if (!pending || snapshot.rows[pending.row][pending.col] === pending.text) return snapshot;
    const rows = snapshot.rows.slice();
    const row = rows[pending.row].slice();
    row[pending.col] = pending.text;
    rows[pending.row] = row;
    return { ...snapshot, rows };
  };

  const finishCell = (restoreFocus = false, cancel = false) => {
    if (!draft || !data) return;
    const next = cancel ? data : applyDraft(data, draft);
    if (next !== data) { setData(next); setChanged(true); }
    setDraft(null);
    if (restoreFocus) requestAnimationFrame(() => document.getElementById(`${id}-${draft.row}-${draft.col}`)?.focus());
  };

  const insertRow = () => {
    if (!data) return;
    const position = selected ?? data.rows.length;
    if (data.rows.length >= CSV_EDIT_ROWS || (data.rows.length + 1 + Number(data.hasHeader)) * data.columns.length > CSV_EDIT_CELLS) {
      setError("插入后会超过编辑模式的行数或单元格上限。");
      return;
    }
    const rows = applyDraft(data, draft).rows.slice();
    rows.splice(position, 0, Array(data.columns.length).fill(""));
    setData({ ...data, rows });
    setChanged(true);
    setSelected(position);
    setPage(Math.floor(position / pageSize(data.columns.length)));
    setDraft({ row: position, col: 0, text: "" });
    setError("");
  };

  const addColumn = () => {
    if (!data || columnName === null) return;
    const name = columnName.trim();
    if (!name || /[\r\n]/.test(name) || data.columns.some((old) => old.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setError("请输入一个未使用的列名。");
      return;
    }
    const columns = [...data.columns, name];
    if (columns.length > CSV_EDIT_COLUMNS || (data.rows.length + 1) * columns.length > CSV_EDIT_CELLS) {
      setError("新建后会超过编辑模式的列数或单元格上限。");
      return;
    }
    const rows = applyDraft(data, draft).rows.map((row) => [...row, ""]);
    const row = Math.min(selected ?? page * pageSize(data.columns.length), rows.length - 1);
    setData({ ...data, columns, rows, hasHeader: true });
    setChanged(true);
    setColumnName(null);
    if (row >= 0) {
      setSelected(row);
      setPage(Math.floor(row / pageSize(columns.length)));
      setDraft({ row, col: columns.length - 1, text: "" });
    }
    setError("");
  };

  const save = async (replace: boolean) => {
    if (!data || !dirty || busy) return;
    const { columns, rows, hasHeader } = applyDraft(data, draft);
    const document: CsvEditData = { columns, rows, hasHeader };
    setBusy(true);
    setError("");
    try {
      const saved = await ipcRenderer.invoke("csv-edit-save", document, replace) as CsvEditSaved | null;
      if (saved) onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const size = data ? pageSize(data.columns.length) : 1;
  const from = page * size;
  const until = data ? Math.min(data.rows.length, from + size) : 0;
  const paging = data && data.rows.length > size;
  const fmt = (n: number) => n.toLocaleString();

  return (
    <dialog ref={modal} className="tad-ui tui-csv-editor" aria-labelledby="csv-edit-title"
      onCancel={(event) => { event.preventDefault(); close(); }}>
      <div className="tui-csv-editor-head">
        <div className="tui-csv-editor-title">
          <h2 id="csv-edit-title">编辑 CSV</h2>
          {data ? <span title={data.name}>{data.name}</span> : null}
        </div>
        <button type="button" className="tui-btn" disabled={busy || (!data && !error)} onClick={close}>返回查看</button>
      </div>
      {data ? <>
        <div className="tui-csv-editor-tools" role="group" aria-label="编辑操作">
          <button type="button" className="tui-btn" disabled={busy} onClick={insertRow}
            title={selected === null ? "在末尾追加" : `插入到第 ${selected + 1} 行前`}>插入行</button>
          <button type="button" className="tui-btn" disabled={busy} onClick={() => setColumnName("")}>新建列</button>
          {columnName !== null ? (
            <form className="tui-csv-editor-name" onSubmit={(e) => { e.preventDefault(); addColumn(); }}>
              <input type="text" className="tui-input" autoFocus aria-label="新列名称" placeholder="输入新列名称"
                value={columnName} disabled={busy} onChange={(e) => setColumnName(e.target.value)} />
              <button type="submit" className="tui-btn" disabled={busy}>添加列</button>
              <button type="button" className="tui-btn" disabled={busy} onClick={() => setColumnName(null)}>取消</button>
              {!data.hasHeader ? <span>新建列时将添加表头</span> : null}
            </form>
          ) : null}
        </div>
        <div className="tui-csv-editor-grid">
          <table aria-label="可编辑的 CSV 数据">
            <thead><tr><th scope="col">行</th>{data.columns.map((name, col) =>
              <th key={col} scope="col" title={name}>{name || `列 ${col + 1}`}</th>
            )}</tr></thead>
            <tbody>
              {data.rows.slice(from, until).map((values, index) => {
                const row = from + index;
                return <tr key={row} data-selected={row === selected || undefined}>
                  <th scope="row"><button type="button" disabled={busy} aria-label={`选择第 ${row + 1} 行`} aria-pressed={row === selected}
                    onClick={() => setSelected(row)}>{fmt(row + 1)}</button></th>
                  {values.map((value, col) => {
                    const label = `第 ${row + 1} 行，第 ${col + 1} 列 ${data.columns[col]}`;
                    return <td key={col}>{draft?.row === row && draft.col === col ? (
                      <textarea className="tui-csv-editor-cell" aria-label={label} value={draft.text} autoFocus readOnly={busy}
                        onChange={(e) => setDraft({ row, col, text: e.target.value })} onBlur={() => finishCell()}
                        onKeyDown={(e) => {
                          if (e.nativeEvent.isComposing) return;
                          if ((e.key === "Enter" && !e.shiftKey) || e.key === "Escape") {
                            e.preventDefault();
                            e.stopPropagation();
                            finishCell(true, e.key === "Escape");
                          }
                        }} />
                    ) : (
                      <button type="button" id={`${id}-${row}-${col}`} title={value} aria-label={label}
                        disabled={busy} onClick={() => { setSelected(row); setDraft({ row, col, text: value }); }}>{value}</button>
                    )}</td>;
                  })}
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <div className="tui-csv-editor-foot">
          <span>{data.rows.length ? `${fmt(from + 1)}–${fmt(until)} / ` : ""}{fmt(data.rows.length)} 行 · {fmt(data.columns.length)} 列</span>
          {paging ? <div className="tui-csv-editor-paging" role="group" aria-label="翻页">
            <button type="button" className="tui-btn" disabled={busy || page === 0} onClick={() => { setSelected(null); setPage(page - 1); }}>上一页</button>
            <button type="button" className="tui-btn" disabled={busy || until >= data.rows.length} onClick={() => { setSelected(null); setPage(page + 1); }}>下一页</button>
          </div> : null}
          <div className="tui-csv-editor-save">
            {dirty ? <span role="status">{busy ? "正在保存…" : "有未保存的修改"}</span> : null}
            <button type="button" className="tui-btn" disabled={busy || !dirty} onClick={() => void save(true)}>覆盖源文件</button>
            <button type="button" className="tui-btn tui-primary" disabled={busy || !dirty} onClick={() => void save(false)}>另存为…</button>
          </div>
        </div>
      </> : !error ? <p className="tui-csv-editor-message" role="status">正在读取 CSV…</p> : null}
      {error ? <p className="tui-csv-editor-message" role="alert">{error}</p> : null}
      {discard ? <div className="tui-csv-editor-discard" role="group" aria-label="放弃修改">
        <span>放弃未保存的修改？</span>
        <button type="button" className="tui-btn" onClick={() => setDiscard(false)}>继续编辑</button>
        <button type="button" className="tui-btn" onClick={onClose}>放弃修改</button>
      </div> : null}
    </dialog>
  );
}
