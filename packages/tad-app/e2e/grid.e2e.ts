import * as fs from "fs";
import { expect, test } from "./fixtures";
import { DomGrid } from "./dom-grid";
import { digits } from "./grid-driver";
import {
  COLUMNS,
  COUNTRIES_PER_REGION,
  N_ROWS,
  PARQUET_FILE,
  PIVOT_TAD_FILE,
  REGIONS,
  ROWS_PER_COUNTRY,
  SORTED_TAD_FILE,
  tadFile,
  testFile,
} from "./test-data";

test.describe("flat table", () => {
  test("opens a Parquet file", async ({ openInTad }) => {
    const { grid } = await openInTad(testFile(PARQUET_FILE));
    await grid.expectRowCount(N_ROWS);
    // (Not the record count column, Row count: it's hidden until shown, #9.)
    expect(await grid.columnIds()).toEqual(COLUMNS);
    expect(await grid.headerTitles()).toEqual(COLUMNS);
  });

  test("sorts by clicking a column header", async ({ openInTad }) => {
    const { grid } = await openInTad(testFile(PARQUET_FILE));
    const col = await grid.columnIndex("quantity");

    await grid.clickHeader(col);
    await expect.poll(() => grid.sortDirection(col)).toBe("ascending");
    await grid.expectCellText(col, 0, "1");

    await grid.clickHeader(col);
    await expect.poll(() => grid.sortDirection(col)).toBe("descending");
    await grid.expectCellText(col, 0, "20");
  });

  test("scrolls to the last row", async ({ openInTad }) => {
    const { grid } = await openInTad(testFile(SORTED_TAD_FILE));
    await grid.expectCellText(0, 0, "0");

    await grid.scrollTo(0, N_ROWS - 1);
    await expect
      .poll(async () => digits((await grid.cellText(0, N_ROWS - 1)) ?? ""))
      .toBe(String(N_ROWS - 1));
  });

  test("copies selected cells as tab-separated values", async ({ openInTad }) => {
    const { grid } = await openInTad(testFile(SORTED_TAD_FILE));
    await grid.expectCellText(0, 0, "0");

    await grid.clickCell(0, 0);
    await grid.clickCell(1, 2, ["Shift"]);
    expect(await grid.copySelection()).toBe("0\tNorth\n1\tSouth\n2\tEast");
  });

  test("copies every selected row across grid pages", async ({ openInTad }) => {
    const { app, grid, page } = await openInTad(testFile(SORTED_TAD_FILE));
    await grid.clickCell(0, 0);
    await grid.scrollTo(0, 1999);
    await grid.clickCell(0, 1999, ["Shift"]);
    await app.evaluate(({ clipboard }) => clipboard.clear());
    await page.keyboard.press("ControlOrMeta+c");
    const copied = async () => (await app.evaluate(({ clipboard }) => clipboard.readText())).trim().split(/\r?\n/);
    await expect.poll(async () => (await copied()).length).toBe(2000);
    const rows = await copied();
    expect(rows[0]).toBe("0");
    expect(rows.at(-1)).toBe("1999");
  });

  test("finds Chinese cells across grid pages without filtering the table", async ({ openInTad }, testInfo) => {
    const file = testInfo.outputPath("门店.csv");
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    const rows = Array.from({ length: 2400 }, (_, i) =>
      `${i},${i === 1800 ? "广州分店" : i === 2300 ? "广州仓库" : "上海"}`
    );
    fs.writeFileSync(file, ["编号,门店", ...rows].join("\n"));
    const { grid, page } = await openInTad(file);
    await grid.clickCell(0, 0);
    await page.keyboard.press("ControlOrMeta+f");
    const search = page.getByRole("searchbox", { name: "查找内容" });
    await search.fill("广州");
    await search.press("Enter");
    const match = page.locator(".tad-grid-found");
    await expect(match).toHaveText("广州分店");
    await search.press("Enter");
    await expect(match).toHaveText("广州仓库");
    await search.press("Shift+Enter");
    await expect(match).toHaveText("广州分店");
    await grid.expectRowCount(2400);
  });

  test("resizes and reorders columns", async ({ openInTad }) => {
    const { grid } = await openInTad(testFile(SORTED_TAD_FILE));
    const col = await grid.columnIndex("quantity");

    const before = (await grid.bounds(col, -1)).width;
    await grid.resizeColumn(col, 80);
    await expect
      .poll(async () => (await grid.bounds(col, -1)).width)
      .toBeGreaterThan(before + 60);

    await grid.moveColumn(col, 0);
    await expect.poll(() => grid.columnIds()).toEqual([
      "quantity",
      ...COLUMNS.filter((c) => c !== "quantity"),
    ]);
  });

  test("jumps by Chinese column name while the first column stays pinned", async ({ openInTad }, testInfo) => {
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    const file = testInfo.outputPath("宽表.csv");
    const columns = ["编号", ...Array.from({ length: 40 }, (_, i) => `字段_${i}`), "门店备注"];
    fs.writeFileSync(file, `${columns.join(",")}\n${columns.map(() => "上海").join(",")}\n`);
    const { page, grid } = await openInTad(file, { windowSize: { width: 900, height: 650 } });
    const firstX = (await grid.bounds(0, 0)).x;
    const freeze = page.getByRole("button", { name: "冻结首列" });
    await freeze.click();
    await expect(freeze).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "跳到列" }).click();
    const input = page.getByRole("textbox", { name: "输入列名" });
    await input.fill("门店备注");
    await input.press("Enter");
    const target = (grid as DomGrid).cell(columns.length - 1, 0);
    await expect(target).toBeInViewport();
    await expect(target).toHaveAttribute("aria-selected", "true");
    expect((await grid.bounds(0, 0)).x).toBeCloseTo(firstX, 0);
    await expect(page.getByRole("group", { name: "表格状态" })).toContainText("已选 1 行 × 1 列");

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(page.locator("html")).toHaveClass(/tad-dark/);
    await expect(target).toHaveCSS("background-color", "rgb(39, 63, 96)");
    await page.screenshot({ path: testInfo.outputPath("table-dark.png") });
  });

  test("filters by the exact right-clicked cell value, including NULL and large integers", async ({ openInTad }, testInfo) => {
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    const file = testInfo.outputPath("过滤.csv");
    fs.writeFileSync(file, "编号,门店\n9007199254740993,上海\n9007199254740992,上海\n8,苏州\n9,\n");
    const { page, grid } = await openInTad(file);
    const menu = page.getByRole("menu", { name: "单元格筛选" });
    const cell = (col: number, row: number) => (grid as DomGrid).cell(col, row);
    const clear = page.getByRole("button", { name: "清除全部", exact: true });
    await cell(0, 0).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "仅保留此值" }).click();
    await grid.expectRowCount(1);
    await expect.poll(async () => digits((await grid.cellText(0, 0)) ?? "")).toBe("9007199254740993");
    await expect(page.getByRole("group", { name: "表格状态" })).toContainText("筛选后 1 / 4 行");
    await clear.click();
    await grid.expectRowCount(4);
    await cell(1, 0).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "排除此值" }).click();
    await grid.expectRowCount(2);
    await grid.expectCellText(1, 0, "苏州");
    await cell(1, 1).click();
    await page.keyboard.press("Shift+F10");
    await menu.getByRole("menuitem", { name: "仅保留空值（NULL）" }).click();
    await grid.expectRowCount(1);
    await expect.poll(async () => digits((await grid.cellText(0, 0)) ?? "")).toBe("9");
  });

  test("restores column width and order after reopening a file", async ({ openInTad }, testInfo) => {
    fs.mkdirSync(testInfo.outputDir, { recursive: true });
    const file = testInfo.outputPath("布局.csv");
    fs.writeFileSync(file, "编号,门店,货架\n1,上海,A\n2,苏州,B\n");
    const first = await openInTad(file);
    const { grid } = first;
    const col = await grid.columnIndex("门店");
    const original = (await grid.bounds(col, -1)).width;
    await grid.resizeColumn(col, 80);
    await expect.poll(async () => (await grid.bounds(col, -1)).width).toBeGreaterThan(original + 60);
    const width = (await grid.bounds(col, -1)).width;
    await grid.moveColumn(col, 0);
    await expect.poll(() => grid.columnIds()).toEqual(["门店", "编号", "货架"]);
    await first.app.close();
    const { app, grid: reopened } = await openInTad(file, { userDataDir: first.userDataDir });
    await expect.poll(() => reopened.columnIds()).toEqual(["门店", "编号", "货架"]);
    expect((await reopened.bounds(0, -1)).width).toBeCloseTo(width, 0);

    const otherFile = testInfo.outputPath("另一张表.csv");
    fs.copyFileSync(file, otherFile);
    await app.evaluate(({ BrowserWindow }, path) => {
      BrowserWindow.getAllWindows()[0].webContents.send("open-file", { openParams: { openType: "fspath", path } });
    }, otherFile);
    await expect.poll(() => reopened.columnIds()).toEqual(["编号", "门店", "货架"]);
    expect((await reopened.bounds(1, -1)).width).toBeCloseTo(original, 0);

    const fileContents = tadFile(file, { displayColumns: ["货架", "编号", "门店"] });
    await app.evaluate(({ BrowserWindow }, contents) => {
      BrowserWindow.getAllWindows()[0].webContents.send("open-file", {
        openParams: { openType: "tad", fileBaseName: "已存布局.tad", fileContents: contents },
      });
    }, fileContents);
    await expect.poll(() => reopened.columnIds()).toEqual(["货架", "编号", "门店"]);
    expect((await reopened.bounds(2, -1)).width).toBeCloseTo(width, 0);
  });
});

test.describe("pivot tree", () => {
  test("expands and collapses groups", async ({ openInTad }) => {
    const { grid } = await openInTad(testFile(PIVOT_TAD_FILE));
    const orderIdCol = await grid.columnIndex("order_id");

    // Root row, then one row per region:
    const collapsedRows = 1 + REGIONS.length;
    await grid.expectRowCount(collapsedRows);
    for (const [i, region] of REGIONS.entries()) {
      await grid.expectCellText(0, i + 1, region);
    }

    // Expand South (row 2), then its first country:
    await grid.clickCell(0, 2);
    await grid.expectRowCount(collapsedRows + COUNTRIES_PER_REGION);
    await grid.expectCellText(0, 3, "Country 00");

    await grid.clickCell(0, 3);
    await grid.expectRowCount(collapsedRows + COUNTRIES_PER_REGION + ROWS_PER_COUNTRY);
    // First leaf row: orders in South (i % 5 == 1), Country 00, by order_id:
    await grid.expectCellText(orderIdCol, 4, "1");

    // The pivot cells show each group's count of rows:
    const dom = grid as DomGrid;
    const count = (n: number) => n.toLocaleString("en-US");
    expect(await dom.pivotCount(0)).toBe(count(N_ROWS));
    expect(await dom.pivotCount(2)).toBe(count(N_ROWS / REGIONS.length));
    expect(await dom.pivotCount(3)).toBe(count(ROWS_PER_COUNTRY));
    expect(await dom.pivotCount(4)).toBeNull(); // a leaf row

    // Collapse South:
    await grid.clickCell(0, 2);
    await grid.expectRowCount(collapsedRows);
    await grid.expectCellText(0, 3, "East");
  });
});
