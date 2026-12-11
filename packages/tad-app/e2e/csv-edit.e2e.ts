import fs from "fs";
import iconv from "iconv-lite";
import type { ElectronApplication, Locator } from "@playwright/test";
import { expect, test } from "./fixtures";

async function setCell(editor: Locator, row: number, col: number, value: string) {
  const name = new RegExp(`^第 ${row} 行，第 ${col} 列`);
  await editor.getByRole("button", { name }).click();
  const input = editor.getByRole("textbox", { name });
  await input.fill(value);
  await input.press("Enter");
}

const setSavePath = (app: ElectronApplication, file: string) => app.evaluate(({ dialog }, path) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
}, file);

const confirmReplace = (app: ElectronApplication) => app.evaluate(({ dialog }) => {
  dialog.showMessageBox = async () => ({ response: 1, checkboxChecked: false });
});

test("edits values, inserts a row and adds an ordinary column before saving a copy", async ({ openInTad }, testInfo) => {
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  const file = testInfo.outputPath("原表.csv");
  const copy = testInfo.outputPath("另存.csv");
  const original = '编号,门店\r\n001,"广州,一店"\r\n002,"松江""新店\r\n二楼"\r\n';
  fs.writeFileSync(file, original);
  const { app, page } = await openInTad(file);
  await setSavePath(app, copy);
  await page.getByRole("button", { name: "编辑 CSV", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "编辑 CSV" });
  await setCell(editor, 1, 2, "上海,总店");
  await editor.getByRole("button", { name: "选择第 2 行" }).click();
  await editor.getByRole("button", { name: "插入行", exact: true }).click();
  const inserted = editor.getByRole("textbox", { name: /^第 2 行，第 1 列/ });
  await inserted.fill("003");
  await inserted.press("Enter");
  await setCell(editor, 2, 2, "杭州");
  await editor.getByRole("button", { name: "新建列", exact: true }).click();
  await editor.getByRole("textbox", { name: "新列名称" }).fill("备注");
  await editor.getByRole("button", { name: "添加列", exact: true }).click();
  const note = editor.getByRole("textbox", { name: /^第 2 行，第 3 列/ });
  await note.fill('已复核\r\n可查询"原件"');
  await editor.getByRole("button", { name: "另存为…" }).click();
  await expect(editor).toHaveCount(0);
  expect(fs.readFileSync(file, "utf8")).toBe(original);
  expect(fs.readFileSync(copy, "utf8")).toBe('编号,门店,备注\r\n001,"上海,总店",\r\n003,杭州,"已复核\n可查询""原件"""\r\n002,"松江""新店\r\n二楼",\r\n');
  await expect.poll(() => app.windows().length).toBeGreaterThan(1);
});

test("overwrites in the original Chinese encoding and refreshes the viewer", async ({ openInTad }, testInfo) => {
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  const file = testInfo.outputPath("门店.csv");
  fs.writeFileSync(file, iconv.encode("编号,门店\r\n001,广州\r\n002,深圳\r\n", "gb18030"));
  const { app, page, grid } = await openInTad(file);
  await grid.expectCellText(1, 0, "广州");
  await confirmReplace(app);
  await page.getByRole("button", { name: "编辑 CSV", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "编辑 CSV" });
  await setCell(editor, 1, 2, "佛山");
  await editor.getByRole("button", { name: "新建列", exact: true }).click();
  await editor.getByRole("textbox", { name: "新列名称" }).fill("复核");
  await editor.getByRole("button", { name: "添加列", exact: true }).click();
  const note = editor.getByRole("textbox", { name: /^第 1 行，第 3 列/ });
  await note.fill("通过");
  await editor.getByRole("button", { name: "覆盖源文件" }).click();
  await expect(editor).toHaveCount(0);
  expect(iconv.decode(fs.readFileSync(file), "gb18030")).toBe("编号,门店,复核\r\n001,佛山,通过\r\n002,深圳,\r\n");
  await grid.expectCellText(1, 0, "佛山");
  await expect.poll(() => grid.columnIds()).toEqual(["编号", "门店", "复核"]);
  await grid.expectCellText(2, 0, "通过");
});

test("refuses to overwrite a CSV changed externally and keeps the draft", async ({ openInTad }, testInfo) => {
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  const file = testInfo.outputPath("外部修改.csv");
  fs.writeFileSync(file, "编号,门店\n1,广州\n2,深圳\n");
  const { app, page } = await openInTad(file);
  await confirmReplace(app);
  await page.getByRole("button", { name: "编辑 CSV", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "编辑 CSV" });
  await setCell(editor, 1, 2, "草稿");
  const external = "编号,门店\n1,外部修改\n2,深圳\n";
  fs.writeFileSync(file, external);
  await editor.getByRole("button", { name: "覆盖源文件" }).click();
  await expect(editor.getByRole("alert")).toContainText("已被其他程序修改");
  expect(fs.readFileSync(file, "utf8")).toBe(external);
  expect(fs.readdirSync(testInfo.outputDir)).toEqual(["外部修改.csv"]);
  await expect(editor.getByRole("button", { name: /^第 1 行，第 2 列/ })).toHaveText("草稿");
  await editor.getByRole("button", { name: "返回查看" }).click();
  await editor.getByRole("button", { name: "放弃修改" }).click();
  await expect(editor).toHaveCount(0);
});

test("preserves a UTF-8 BOM and adds a header for a new named column", async ({ openInTad }, testInfo) => {
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  const file = testInfo.outputPath("无表头.csv");
  fs.writeFileSync(file, "\uFEFF001;10\r\n002;20");
  const { app, page, grid } = await openInTad(file);
  await grid.expectRowCount(2);
  await confirmReplace(app);
  await page.getByRole("button", { name: "编辑 CSV", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "编辑 CSV" });
  await editor.getByRole("button", { name: "新建列", exact: true }).click();
  await expect(editor.getByText("新建列时将添加表头")).toBeVisible();
  await editor.getByRole("textbox", { name: "新列名称" }).fill("备注");
  await editor.getByRole("button", { name: "添加列", exact: true }).click();
  await editor.getByRole("textbox", { name: /^第 1 行，第 3 列/ }).fill("保留");
  await editor.getByRole("button", { name: "覆盖源文件" }).click();
  await expect(editor).toHaveCount(0);
  expect(fs.readFileSync(file, "utf8")).toBe("\uFEFFcolumn0;column1;备注\r\n001;10;保留\r\n002;20;");
  await grid.expectRowCount(2);
  await expect.poll(() => grid.columnIds()).toEqual(["column0", "column1", "备注"]);
});

test("continues viewing a CSV larger than the editor limit", async ({ openInTad }, testInfo) => {
  fs.mkdirSync(testInfo.outputDir, { recursive: true });
  const file = testInfo.outputPath("大表.csv");
  const rows = 70_000;
  fs.writeFileSync(file, `编号,文本\n${`1,${"a".repeat(128)}\n`.repeat(rows)}`);
  const { page, grid } = await openInTad(file);
  await grid.expectRowCount(rows);
  await page.getByRole("button", { name: "编辑 CSV", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "编辑 CSV" });
  await expect(editor.getByRole("alert")).toContainText("8 MiB");
  await editor.getByRole("button", { name: "返回查看" }).click();
  await expect(editor).toHaveCount(0);
  await grid.expectRowCount(rows);
});
