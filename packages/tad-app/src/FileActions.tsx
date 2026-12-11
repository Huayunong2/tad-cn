import * as React from "react";
import { ipcRenderer } from "electron";
import type { CsvReadOptions } from "reltab";

interface Props {
  onOpen: (directory: boolean) => void;
  onCsvOpen: (path: string, options: CsvReadOptions) => void;
  onEditCsv?: () => void;
  onError: (error: unknown) => void;
}

export function FileActions({ onOpen, onCsvOpen, onEditCsv, onError }: Props) {
  const [path, setPath] = React.useState<string | null>(null);
  const choose = async () => {
    try {
      const file = await ipcRenderer.invoke("choose-csv") as string | undefined;
      if (file) setPath(file);
    } catch (error) {
      onError(error);
    }
  };
  return (
    <>
      <button type="button" className="tui-btn tui-primary" onClick={() => onOpen(false)}>打开文件</button>
      <button type="button" className="tui-btn" onClick={() => onOpen(true)}>打开文件夹</button>
      <button type="button" className="tui-btn" onClick={() => void choose()}>CSV 读取选项…</button>
      {onEditCsv ? <button type="button" className="tui-btn" onClick={onEditCsv}>编辑 CSV</button> : null}
      {path ? (
        <CsvOptions
          file={path}
          onClose={() => setPath(null)}
          onOpen={(options) => { setPath(null); onCsvOpen(path, options); }}
        />
      ) : null}
    </>
  );
}

function CsvOptions({ file, onClose, onOpen }: {
  file: string;
  onClose: () => void;
  onOpen: (options: CsvReadOptions) => void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [encoding, setEncoding] = React.useState<CsvReadOptions["encoding"]>();
  const [delim, setDelim] = React.useState("");
  const [header, setHeader] = React.useState("auto");
  const [allVarchar, setAllVarchar] = React.useState(false);
  const [preview, setPreview] = React.useState("");
  const [error, setError] = React.useState("");
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    dialog.current?.showModal();
  }, []);

  React.useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    ipcRenderer.invoke("preview-csv", file, encoding).then(
      (text: string) => {
        if (active) setPreview(text.split(/\r?\n/).slice(0, 12).join("\n"));
      },
      () => {
        if (active) setError("无法使用所选编码读取文件。请选择其他编码。");
      }
    ).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [file, encoding]);

  return (
    <dialog ref={dialog} className="tad-ui tui-csv-options" aria-labelledby="csv-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!error && !loading) onOpen({
          encoding,
          delim: delim || undefined,
          header: header === "auto" ? undefined : header === "yes",
          allVarchar: allVarchar || undefined,
        });
      }}>
        <h2 id="csv-title">CSV 读取选项</h2>
        <p className="tui-csv-file">{file.split(/[\\/]/).pop()}</p>
        <div className="tui-csv-fields">
          <label>编码
            <select className="tui-select" value={encoding ?? ""}
              onChange={(e) => setEncoding((e.target.value || undefined) as CsvReadOptions["encoding"])}>
              <option value="">自动识别</option>
              <option value="utf-8">UTF-8</option>
              <option value="gb18030">GB18030（兼容 GBK）</option>
              <option value="utf-16">UTF-16</option>
              <option value="latin-1">Latin-1</option>
            </select>
          </label>
          <label>分隔符
            <select className="tui-select" value={delim} onChange={(e) => setDelim(e.target.value)}>
              <option value="">自动识别</option>
              <option value=",">逗号</option>
              <option value=";">分号</option>
              <option value={"\t"}>制表符</option>
              <option value="|">竖线</option>
            </select>
          </label>
          <label>首行为表头
            <select className="tui-select" value={header} onChange={(e) => setHeader(e.target.value)}>
              <option value="auto">自动识别</option>
              <option value="yes">是</option>
              <option value="no">否</option>
            </select>
          </label>
        </div>
        <label className="tui-csv-text-option">
          <input type="checkbox" checked={allVarchar} onChange={(e) => setAllVarchar(e.target.checked)} />
          所有列按文本读取
        </label>
        <pre aria-label="文件内容预览">{loading ? "正在读取…" : error || preview}</pre>
        <div className="tui-file-toolbar">
          <button type="button" className="tui-btn" onClick={onClose}>取消</button>
          <button type="submit" className="tui-btn tui-primary" disabled={loading || !!error}>按此设置打开</button>
        </div>
      </form>
    </dialog>
  );
}
