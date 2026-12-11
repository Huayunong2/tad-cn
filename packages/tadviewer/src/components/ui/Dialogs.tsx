/*
 * The new UI's dialogs (export, export progress, and opening a table over
 * a changed view) and the loading overlay.
 */
import * as React from "react";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { StateRef } from "oneref";
import * as actions from "../../actions";
import {
  AppState,
  defaultParquetExportOptions,
  ExportFormat,
  ParquetExportOptions,
} from "../../AppState";
import { FolderOpen, X } from "./icons";
import "./ui.css";
import { getNumberLocale } from "../../numberLocale";
import type { ExportWhat } from "../../viewExport";

const TadDialog: React.FC<{
  open: boolean;
  title: string;
  onClose?: () => void;
  /** The element to focus when it opens (by default, the first that can be). */
  initialFocus?: React.RefObject<HTMLElement>;
  children: React.ReactNode;
  footer: React.ReactNode;
}> = ({ open, title, onClose, initialFocus, children, footer }) => (
  <Dialog.Root open={open} onOpenChange={(o) => !o && onClose?.()}>
    <Dialog.Portal>
      <Dialog.Overlay className="tui-overlay" />
      <Dialog.Content
        className="tad-ui tui-dialog"
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => {
          if (initialFocus?.current) {
            e.preventDefault();
            initialFocus.current.focus();
          }
        }}
        onEscapeKeyDown={(e) => !onClose && e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <div className="tui-dialog-head">
          <Dialog.Title className="tui-dialog-title">{title}</Dialog.Title>
          {onClose ? (
            <Dialog.Close asChild>
              <button type="button" className="tui-iconbtn" aria-label="关闭">
                <X size={14} strokeWidth={1.8} />
              </button>
            </Dialog.Close>
          ) : null}
        </div>
        <div className="tui-dialog-body">{children}</div>
        <div className="tui-dialog-foot">{footer}</div>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>
);

/** The number of rows to export, as text: those the filter keeps, or the grid's (#144). */
const exportRows = (appState: AppState): string => {
  const qv = appState.viewState?.queryView;
  const n = appState.exportWhat === "view" ? qv?.rowCount : qv?.filterRowCount;
  return n == null ? "" : n.toLocaleString(getNumberLocale(), { useGrouping: true });
};

const WHATS: [ExportWhat, string, string][] = [
  ["rows", "筛选结果", "导出符合筛选条件的行及其所有列。"],
  [
    "view",
    "当前视图",
    "按表格当前顺序导出所显示的行和列，保留透视行的展开状态。",
  ],
];

const FORMATS: [ExportFormat, string][] = [
  ["parquet", "Parquet"],
  ["csv", "CSV"],
];

const COMPRESSIONS = ["uncompressed", "snappy", "gzip", "zstd"];

export const ExportDialog: React.FC<{
  appState: AppState;
  stateRef: StateRef<AppState>;
  onBrowseExportPath?: (exportFormat: ExportFormat) => void;
  onExportFile?: (
    exportFormat: ExportFormat,
    exportPath: string,
    parquetExportOptions: ParquetExportOptions,
    what: ExportWhat
  ) => void;
}> = ({ appState, stateRef, onBrowseExportPath, onExportFile }) => {
  const { exportBeginDialogOpen, exportPath, exportFormat, exportWhat } = appState;
  const [parquetOptions, setParquetOptions] = useState(defaultParquetExportOptions);
  const browseRef = React.useRef<HTMLButtonElement>(null);
  const exportRef = React.useRef<HTMLButtonElement>(null);
  const hasPath = exportPath != null && exportPath.length > 0;
  // After Choose… sets the path, Export is the next step:
  const choosing = React.useRef(false);
  React.useEffect(() => {
    if (choosing.current && hasPath) {
      choosing.current = false;
      exportRef.current?.focus();
    }
  }, [exportPath, hasPath]);
  const close = () => actions.setExportBeginDialogOpen(false, stateRef);
  const doExport = () => {
    if (hasPath) {
      close();
      onExportFile?.(exportFormat, exportPath, parquetOptions, exportWhat);
    }
  };
  return (
    <TadDialog
      open={exportBeginDialogOpen}
      title={`导出 ${exportRows(appState)} 行`}
      onClose={close}
      initialFocus={hasPath ? exportRef : browseRef}
      footer={
        <>
          <button type="button" className="tui-btn" onClick={close}>
            取消
          </button>
          <button
            ref={exportRef}
            type="button"
            className="tui-btn tui-primary"
            disabled={!hasPath}
            onClick={doExport}
          >
            导出
          </button>
        </>
      }
    >
      <div className="tui-field">
        <span className="tui-field-label" id="tui-export-what">
          导出
        </span>
        <div className="tui-seg" role="group" aria-labelledby="tui-export-what">
          {WHATS.map(([w, label, tip]) => (
            <button
              key={w}
              type="button"
              className="tui-segb"
              aria-pressed={exportWhat === w}
              title={tip}
              onClick={() => actions.setExportWhat(w, stateRef)}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="tui-hint">{WHATS.find(([w]) => w === exportWhat)?.[2]}</span>
      </div>
      <div className="tui-field">
        <span className="tui-field-label" id="tui-export-format">
          文件格式
        </span>
        <div className="tui-seg" role="group" aria-labelledby="tui-export-format">
          {FORMATS.map(([f, label]) => (
            <button
              key={f}
              type="button"
              className="tui-segb"
              aria-pressed={exportFormat === f}
              onClick={() => actions.setExportFormat(f, stateRef)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <label className="tui-field">
        <span className="tui-field-label">导出到文件</span>
        <span className="tui-row tui-flush">
          <input
            className="tui-input"
            type="text"
            value={exportPath ?? ""}
            spellCheck={false}
            onChange={(e) => actions.setExportPath(e.target.value, stateRef)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                doExport();
              }
            }}
          />
          <button
            ref={browseRef}
            type="button"
            className={"tui-btn" + (hasPath ? "" : " tui-primary")}
            onClick={() => {
              choosing.current = true;
              onBrowseExportPath?.(exportFormat);
            }}
          >
            <FolderOpen size={13} strokeWidth={1.8} /> 选择…
          </button>
        </span>
      </label>
      {exportFormat === "parquet" ? (
        <label className="tui-field">
          <span className="tui-field-label">压缩方式</span>
          <select
            className="tui-select"
            value={parquetOptions.compression}
            onChange={(e) => setParquetOptions({ compression: e.target.value as any })}
          >
            {COMPRESSIONS.map((c) => (
              <option key={c} value={c}>
                {c === "uncompressed" ? "不压缩" : c}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </TadDialog>
  );
};

export const ExportProgressDialog: React.FC<{
  appState: AppState;
  stateRef: StateRef<AppState>;
}> = ({ appState, stateRef }) => {
  const { exportPercent, exportPathBaseName } = appState;
  const busy = exportPercent < 1;
  const okRef = React.useRef<HTMLButtonElement>(null);
  const close = () => actions.setExportProgressDialogOpen(false, "", stateRef);
  React.useEffect(() => {
    if (!busy) {
      okRef.current?.focus();
    }
  }, [busy]);
  return (
    <TadDialog
      open={appState.exportProgressDialogOpen}
      title="导出"
      onClose={busy ? undefined : close}
      footer={
        <button
          ref={okRef}
          type="button"
          className="tui-btn tui-primary"
          disabled={busy}
          onClick={close}
        >
          确定
        </button>
      }
    >
      <p className="tui-dialog-text" role="status">
        {busy ? "正在导出" : "已导出"} {exportRows(appState)} 行至{" "}
        <b>{exportPathBaseName}</b>
        {busy ? "…" : "."}
      </p>
      <div
        className={"tui-progress" + (busy ? " tui-busy" : "")}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(exportPercent * 100)}
      >
        <span style={{ width: `${Math.max(4, exportPercent * 100)}%` }} />
      </div>
    </TadDialog>
  );
};

/** Asked when opening a table would replace a view that has changed. */
export const OpenTableDialog: React.FC<{
  open: boolean;
  onReplace: () => void;
  onNewWindow: () => void;
  onCancel: () => void;
}> = ({ open, onReplace, onNewWindow, onCancel }) => {
  const cancelRef = React.useRef<HTMLButtonElement>(null);
  return (
    <TadDialog
      open={open}
      title="打开表"
      onClose={onCancel}
      initialFocus={cancelRef}
      footer={
        <>
          <button type="button" className="tui-btn" onClick={onReplace}>
            替换当前视图
          </button>
          <button type="button" className="tui-btn" onClick={onNewWindow}>
            在新窗口中打开
          </button>
          <button
            ref={cancelRef}
            type="button"
            className="tui-btn tui-primary"
            onClick={onCancel}
          >
            取消
          </button>
        </>
      }
    >
      <p className="tui-dialog-text">
        当前视图有未保存的更改，替换后这些更改将丢失。
      </p>
    </TadDialog>
  );
};

/** Why something didn't work (such as opening a table, #265), with OK. */
export const ErrorDialog: React.FC<{
  error: { title: string; message: string } | null;
  onClose: () => void;
}> = ({ error, onClose }) => {
  const okRef = React.useRef<HTMLButtonElement>(null);
  return (
    <TadDialog
      open={error !== null}
      title={error?.title ?? ""}
      onClose={onClose}
      initialFocus={okRef}
      footer={
        <button ref={okRef} type="button" className="tui-btn tui-primary" onClick={onClose}>
          确定
        </button>
      }
    >
      <p className="tui-dialog-text tui-dialog-error">{error?.message}</p>
    </TadDialog>
  );
};

/** Covers the grid while a query takes a while. */
export const LoadingOverlay: React.FC<{ embedded: boolean }> = ({ embedded }) => (
  <div className="tad-ui tui-loading" role="status" aria-label="正在加载">
    {embedded ? null : <span className="tui-spinner" />}
  </div>
);
