import type { DataRow, PagedDataView } from "../PagedDataView";
import type { Cell } from "./SelectionChangeData";

/** Search the ordered view, fetching one bounded page at a time. */
export async function findCell(
  view: PagedDataView,
  columnCount: number,
  after: Cell | null,
  direction: 1 | -1,
  matches: (row: DataRow, column: number) => boolean,
  current: () => boolean
): Promise<Cell | null> {
  const total = view.getLength() * columnCount;
  if (total === 0) return null;

  let index = after
    ? after.row * columnCount + after.column + direction
    : direction === 1 ? 0 : total - 1;
  let page = view;
  const pageSize = Math.max(32, Math.min(4096, Math.floor(100_000 / view.schema.columns.length)));
  for (let scanned = 0; scanned < total;) {
    index = (index + total) % total;
    let row = Math.floor(index / columnCount);
    if (!page.getItem(row)) {
      if (!view.readRows || !current()) return null;
      const offset = direction === 1 ? row : Math.max(0, row - pageSize + 1);
      const limit = direction === 1 ? Math.min(pageSize, view.getLength() - offset) : row + 1 - offset;
      page = await view.readRows(offset, limit);
      if (!current()) return null;
      if (page.rawData.length !== limit) throw new Error("视图数据已变化，请重新查找。");
    }
    while (index >= 0 && index < total && scanned < total) {
      const item = page.getItem(row);
      if (!item) break;
      const column = index % columnCount;
      if (matches(item, column)) return { row, column };
      index += direction;
      scanned++;
      row = Math.floor(index / columnCount);
    }
  }
  return null;
}
