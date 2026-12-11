import path from "path";
import type { CsvReadOptions, DataSourcePath } from "reltab";

export const CSV_EDIT_BYTES = 8 * 1024 * 1024;
export const CSV_EDIT_ROWS = 50_000;
export const CSV_EDIT_COLUMNS = 256;
export const CSV_EDIT_CELLS = 300_000;

export interface CsvEditData {
  columns: string[];
  rows: string[][];
  hasHeader: boolean;
}

export interface CsvEditSnapshot extends CsvEditData {
  name: string;
  encoding: string;
  delimiter: string;
}

export interface CsvEditSaved {
  file: string;
  options: CsvReadOptions;
  replacedSource: boolean;
}

export function csvEditPath(source?: DataSourcePath): string | null {
  if (source?.sourceId.providerName !== "localfs") return null;
  const { resourceId } = source.sourceId;
  if (!path.isAbsolute(resourceId)) return null;
  const file = path.join(resourceId, ...source.path);
  if (/[?*]/.test(file) || path.extname(file).toLowerCase() !== ".csv") return null;
  return file;
}
