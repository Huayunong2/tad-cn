import { randomUUID } from "crypto";
import { BrowserWindow, dialog, ipcMain, WebContents } from "electron";
import type { BigIntStats } from "fs";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { Readable } from "stream";
import { DuckDBInstance } from "@duckdb/node-api";
import type { CsvReadOptions, DataSourcePath } from "reltab";
import {
  CSV_EDIT_BYTES, CSV_EDIT_CELLS, CSV_EDIT_COLUMNS, CSV_EDIT_ROWS,
  CsvEditData, CsvEditSaved, CsvEditSnapshot, csvEditPath,
} from "../src/csvEditTypes";
import { CsvText, decodeCsvText } from "./csvText";

interface Format {
  delimiter: string;
  newline: string;
  finalNewline: boolean;
}

interface Session {
  file: string;
  target: string;
  original: BigIntStats;
  format: Format;
  encoding: Pick<CsvText, "encoding" | "bom">;
  options?: CsvReadOptions;
  busy: boolean;
  dispose: () => void;
}

const sessions = new Map<number, Session>();
const saving = new Set<string>();
const sizeError = "编辑模式支持 8 MiB、5 万行、256 列和 30 万个单元格以内的 CSV。";
const changedError = "文件在编辑期间已被其他程序修改。请另存为，或重新打开后再编辑。";
const delimiters = new Set([",", ";", "\t", "|"]);

function sameFile(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino && a.size === b.size && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

async function readFileForEdit(file: string) {
  const handle = await fs.open(file, "r");
  try {
    const original = await handle.stat({ bigint: true });
    if (!original.isFile()) throw new Error("请选择本地的普通 CSV 文件。");
    if (Number(original.size) > CSV_EDIT_BYTES) throw new Error(sizeError);
    const bytes = Buffer.alloc(Number(original.size));
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset !== bytes.length || !sameFile(original, await handle.stat({ bigint: true }))) {
      throw new Error("文件正在变化，请重新打开后再编辑。");
    }
    return { bytes, original };
  } finally {
    await handle.close();
  }
}

async function sniff(text: Buffer, requested?: CsvReadOptions) {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "tad-csv-edit-"));
  try {
    const sample = path.join(temp, "data.csv");
    await fs.writeFile(sample, text);
    const db = await DuckDBInstance.create(":memory:");
    try {
      const connection = await db.connect();
      try {
        const settings = ["sample_size=2048"];
        const values = [sample];
        if (requested?.header !== undefined) settings.push(`header=${requested.header === true}`);
        if (requested?.delim) {
          if (!delimiters.has(requested.delim)) throw new Error("当前分隔符不适用于 CSV 编辑模式。");
          settings.push("delim=?");
          values.push(requested.delim);
        }
        const result = await connection.runAndReadAll(`FROM sniff_csv(?, ${settings.join(", ")})`, values);
        const info = result.getRowObjectsJS()[0];
        if (!info || Number(info.SkipRows) !== 0 || (info.Comment && info.Comment !== "(empty)")) {
          throw new Error("编辑模式需要从第一行开始的规则表格，文件中有说明行或注释。");
        }
        const delimiter = String(info.Delimiter);
        if (!delimiters.has(delimiter)) throw new Error("当前分隔符不适用于 CSV 编辑模式。");
        const quote = info.Quote === "(empty)" ? null : String(info.Quote);
        const escape = info.Escape === "(empty)" ? quote ?? '"' : String(info.Escape);
        const newline = info.NewLineDelimiter === "\\r\\n" ? "\r\n" : info.NewLineDelimiter === "\\r" ? "\r" : "\n";
        const names = (info.Columns as { name: string }[]).map((column) => column.name);
        return { delimiter, quote, escape, newline, names, hasHeader: info.HasHeader === true };
      } finally {
        connection.closeSync();
      }
    } finally {
      db.closeSync();
    }
  } finally {
    await fs.rm(temp, { force: true, recursive: true });
  }
}

async function parseRows(bytes: Buffer, dialect: Awaited<ReturnType<typeof sniff>>): Promise<string[][]> {
  const { parse } = await import("fast-csv");
  const rows: string[][] = [];
  const width = dialect.names.length;
  if (width === 0 || width > CSV_EDIT_COLUMNS) throw new Error(sizeError);
  const chunks = function* () {
    for (let i = 0; i < bytes.length; i += 16_384) yield bytes.subarray(i, i + 16_384);
  };
  const input = Readable.from(chunks());
  const parser = parse<string[], string[]>({ delimiter: dialect.delimiter, quote: dialect.quote, escape: dialect.escape });
  try {
    for await (const row of input.pipe(parser)) {
      if (row.length !== width) throw new Error(`第 ${rows.length + 1} 行的字段数与其他行不同。`);
      rows.push(row);
      if (rows.length > CSV_EDIT_ROWS + Number(dialect.hasHeader) || rows.length * width > CSV_EDIT_CELLS) {
        throw new Error(sizeError);
      }
    }
    return rows;
  } finally {
    input.destroy();
    parser.destroy();
  }
}

async function startEdit(sender: WebContents, source: DataSourcePath): Promise<CsvEditSnapshot> {
  const file = csvEditPath(source);
  if (!file) throw new Error("编辑模式适用于单个本地 CSV 文件。");
  const target = await fs.realpath(file);
  const { bytes, original } = await readFileForEdit(target);
  const { text, ...encoding } = decodeCsvText(bytes, source.csv?.encoding);
  const utf8 = Buffer.from(text);
  const dialect = await sniff(utf8, source.csv);
  const rows = await parseRows(utf8, dialect);
  const columns = dialect.hasHeader ? rows.shift() : dialect.names;
  if (!columns || sender.isDestroyed()) throw new Error("无法打开 CSV 编辑模式。");

  const id = sender.id;
  const guard = (event: Electron.Event) => {
    if (sessions.get(id)?.busy) return;
    const win = BrowserWindow.fromWebContents(sender);
    if (win && dialog.showMessageBoxSync(win, {
      type: "warning", title: "CSV 有未保存的修改", message: "要放弃未保存的修改并关闭吗？",
      buttons: ["继续编辑", "放弃修改"], defaultId: 0, cancelId: 0,
    }) === 1) event.preventDefault();
  };
  const dispose = () => {
    sessions.delete(id);
    sender.removeListener("will-prevent-unload", guard);
    sender.removeListener("destroyed", dispose);
  };
  sessions.get(id)?.dispose();
  sender.on("will-prevent-unload", guard);
  sender.once("destroyed", dispose);
  const format = { delimiter: dialect.delimiter, newline: dialect.newline, finalNewline: /[\r\n]$/.test(text) };
  sessions.set(id, { file, target, original, format, encoding, options: source.csv, busy: false, dispose });
  return { name: path.basename(file), columns, rows, encoding: encoding.encoding, delimiter: format.delimiter, hasHeader: dialect.hasHeader };
}

async function fileStat(file: string): Promise<BigIntStats | null> {
  try {
    return await fs.lstat(file, { bigint: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

async function writeAtomically(file: string, data: Buffer, expected: BigIntStats | null) {
  if (saving.has(file)) throw new Error("此文件正在保存，请稍后重试。");
  saving.add(file);
  const temp = path.join(path.dirname(file), `.tad-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temp, "wx", expected ? Number(expected.mode) & 0o777 : 0o666);
    try {
      if (expected) await handle.chmod(Number(expected.mode) & 0o777);
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if (expected) {
      const now = await fileStat(file);
      if (!now || !sameFile(now, expected)) throw new Error(changedError);
      await fs.rename(temp, file);
    } else {
      // Link creates a new destination atomically and fails if it appeared while saving.
      await fs.link(temp, file);
    }
  } finally {
    saving.delete(file);
    await fs.rm(temp, { force: true });
  }
}

async function encodeEdited(data: CsvEditData, format: Format, encoding: Session["encoding"]) {
  const [{ writeToString }, { default: iconv }] = await Promise.all([import("fast-csv"), import("iconv-lite")]);
  if (!Array.isArray(data.columns) || !Array.isArray(data.rows) || typeof data.hasHeader !== "boolean") {
    throw new Error("无法保存当前编辑内容。");
  }
  const width = data.columns.length;
  if (width === 0 || width > CSV_EDIT_COLUMNS || data.rows.length > CSV_EDIT_ROWS ||
    (data.rows.length + Number(data.hasHeader)) * width > CSV_EDIT_CELLS) throw new Error(sizeError);
  const rows = data.hasHeader ? [data.columns, ...data.rows] : data.rows;
  let chars = 0;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== width || row.some((cell) => typeof cell !== "string")) {
      throw new Error("无法保存字段数不一致的表格。");
    }
    for (const cell of row) chars += cell.length + 1;
    if (chars > CSV_EDIT_BYTES) throw new Error(sizeError);
  }
  const csv = await writeToString(rows, {
    delimiter: format.delimiter, rowDelimiter: format.newline, includeEndRowDelimiter: format.finalNewline,
    quoteColumns: width === 1,
  });
  const bytes = iconv.encode(csv, encoding.encoding);
  if (iconv.decode(bytes, encoding.encoding, { stripBOM: false }) !== csv) {
    throw new Error("原编码无法保存这次输入的字符，请另存为 UTF-8 CSV。");
  }
  if (bytes.length + encoding.bom.length > CSV_EDIT_BYTES) throw new Error(sizeError);
  return Buffer.concat([encoding.bom, bytes]);
}

async function saveEdit(sender: WebContents, data: CsvEditData, replace: boolean): Promise<CsvEditSaved | null> {
  const session = sessions.get(sender.id);
  const win = BrowserWindow.fromWebContents(sender);
  if (!session || !win || session.busy) throw new Error("当前没有可保存的 CSV 编辑会话。");
  session.busy = true;
  try {
    const encoding = replace ? session.encoding : { encoding: "utf-8" as const, bom: Buffer.alloc(0) };
    const bytes = await encodeEdited(data, session.format, encoding);
    let file = session.file;
    if (replace) {
      const result = await dialog.showMessageBox(win, {
        type: "warning", title: "覆盖源 CSV", message: `将修改写回 ${path.basename(file)}？`,
        buttons: ["继续编辑", "覆盖源文件"], defaultId: 0, cancelId: 0,
      });
      if (result.response !== 1) return null;
      const target = await fs.realpath(file).catch(() => null);
      if (target !== session.target) throw new Error(changedError);
      await writeAtomically(target, bytes, session.original);
    } else {
      const result = await dialog.showSaveDialog(win, {
        title: "另存为 CSV", defaultPath: path.join(path.dirname(file), `${path.parse(file).name}-编辑.csv`),
        filters: [{ name: "CSV 文件", extensions: ["csv"] }], properties: ["showOverwriteConfirmation"],
      });
      if (result.canceled || !result.filePath) return null;
      const chosen = result.filePath;
      if (path.extname(chosen).toLowerCase() !== ".csv") throw new Error("保存文件名应以 .csv 结尾。");
      file = path.join(await fs.realpath(path.dirname(chosen)), path.basename(chosen));
      const expected = await fileStat(file);
      if (file === session.target || (expected && expected.dev === session.original.dev && expected.ino === session.original.ino)) {
        throw new Error("请为另存文件选择不同的路径。要写回源文件，请使用「覆盖源文件」。");
      }
      if (expected && !expected.isFile()) throw new Error("请选择普通文件作为保存目标。");
      await writeAtomically(file, bytes, expected);
    }

    const options: CsvReadOptions = {
      ...session.options, delim: session.format.delimiter, header: data.hasHeader,
      encoding: encoding.encoding === "utf-16le" || encoding.encoding === "utf-16be" ? "utf-16" : encoding.encoding,
    };
    return { file, options, replacedSource: replace };
  } finally {
    session.busy = false;
  }
}

export function registerCsvEditor() {
  ipcMain.handle("csv-edit-start", ({ sender }, source: DataSourcePath) => startEdit(sender, source));
  ipcMain.handle("csv-edit-save", ({ sender }, data: CsvEditData, replace: boolean) => saveEdit(sender, data, replace === true));
  ipcMain.on("csv-edit-close", ({ sender }) => sessions.get(sender.id)?.dispose());
}
