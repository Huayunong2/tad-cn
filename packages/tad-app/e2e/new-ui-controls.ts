/*
 * ViewControls driver for Tad's UI: the view settings sidebar (the Direct
 * design: doc/direct-plan.md), the column header menu and the filter bar.
 *
 * The column list's boxes show, pivot and sort; a column's settings card
 * (opened from its header menu's "格式…", or its row's chevron) and a type
 * default's card (its chip in the Defaults row) set formats and
 * aggregations. With the DOM grid, aggregations are set through the header
 * menu. Columns are moved by keyboard (Space, arrow keys, Space), which also
 * tests that dragging works from the keyboard.
 *
 * Pivoting by a column hides it as a column (it's in the pivot tree), as the
 * Direct design does.
 *
 * The filter bar has a chip per condition: text columns pick values or match
 * text, number columns keep a range. Each reltab condition the tests ask for
 * becomes the chip that filters the same way, except that the new UI's
 * "all but" (NOT IN, NEQ) and negative text matches keep rows with no value
 * (see doc/ui-todo.md).
 */
import { expect, Locator, Page } from "@playwright/test";
import { aggLabel, type ViewAgg } from "../../tadviewer/src/components/ui/aggs";
import type {
  FilterCondition,
  Match,
  NumberFormat,
  SortDir,
  TextFormat,
  ViewControls,
} from "./view-controls";

const METHOD_LABELS = { auto: "自动", full: "完整", custom: "自定义" };

const MATCH_OPS: Record<string, string> = {
  CONTAINS: "contains",
  NOTCONTAINS: "notcontains",
  BEGINS: "begins",
  NOTBEGINS: "notbegins",
  ENDS: "ends",
  NOTENDS: "notends",
};

/** The sidebar's shelves, by their labels. */
export type ShelfName = "Rows" | "Columns" | "Values" | "Sort";

/** Open a column's header menu, then its New column submenu. */
export const openNewColumn = async (page: Page, column: string): Promise<Locator> => {
  await page.locator(`.tad-grid-header-cell[data-col-id="${column}"]`).click({ button: "right" });
  const trigger = page.getByRole("menuitem", { name: "新建列" });
  const sub = page.locator(".tui-newcol");
  await expect(async () => {
    if (!(await sub.isVisible())) {
      await trigger.hover();
      await page.waitForTimeout(200);
      if (!(await sub.isVisible())) {
        await trigger.press("ArrowRight");
      }
    }
    await expect(sub).toBeVisible({ timeout: 1000 });
  }).toPass();
  return sub;
};

export class NewUIControls implements ViewControls {
  constructor(readonly page: Page) {}

  /** The header menu is the DOM grid's. */
  private readonly headerMenus = true;

  // --- the sidebar ---

  get sidebar(): Locator {
    return this.page.getByRole("complementary", { name: "视图设置" });
  }

  async openViewSettings(): Promise<void> {
    if (!((await this.sidebar.getAttribute("class")) ?? "").includes("sidebar-expanded")) {
      await this.page.getByRole("button", { name: "视图设置" }).click();
    }
    await expect(this.sidebar).toHaveClass(/sidebar-expanded/);
  }

  /** A column's row in the column list. */
  row(column: string): Locator {
    return this.sidebar.locator(`.tui-mrow[data-column="${column}"]`);
  }

  private async toggle(name: string, on: boolean): Promise<void> {
    const button = this.sidebar.getByRole("button", { name, exact: true });
    if ((await button.getAttribute("aria-pressed")) !== String(on)) {
      await button.click();
    }
    await expect(button).toHaveAttribute("aria-pressed", String(on));
  }

  async setShown(column: string, shown: boolean): Promise<void> {
    await this.openViewSettings();
    await this.toggle(`显示 ${column}`, shown);
  }

  async setAllShown(shown: boolean): Promise<void> {
    await this.openViewSettings();
    const all = this.sidebar.getByRole("button", { name: "显示所有列" });
    // Some shown ("mixed"): a click shows them all.
    if ((await all.getAttribute("aria-pressed")) !== "true") {
      await all.click();
      await expect(all).toHaveAttribute("aria-pressed", "true");
    }
    if (!shown) {
      await all.click();
      await expect(all).toHaveAttribute("aria-pressed", "false");
    }
  }

  /** The column list's order (shown and hidden columns). */
  listOrder(): Promise<string[]> {
    return this.sidebar
      .getByRole("list", { name: "列" })
      .locator(".tui-mrow[data-column]")
      .evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.column!));
  }

  /** Pick up a sortable item by keyboard, move it `steps` (negative: up/left), drop it. */
  private async keyboardMove(handle: Locator, steps: number, vertical: boolean): Promise<void> {
    await handle.focus();
    await this.page.keyboard.press("Space");
    await this.page.waitForTimeout(100);
    const key = vertical ? (steps < 0 ? "ArrowUp" : "ArrowDown") : steps < 0 ? "ArrowLeft" : "ArrowRight";
    for (let i = 0; i < Math.abs(steps); i++) {
      await this.page.keyboard.press(key);
      await this.page.waitForTimeout(100);
    }
    await this.page.keyboard.press("Space");
  }

  async moveColumnBefore(column: string, before: string): Promise<void> {
    await this.openViewSettings();
    // The list has the hidden columns too, in their places:
    const order = await this.listOrder();
    const from = order.indexOf(column);
    const target = order.indexOf(before);
    const to = from < target ? target - 1 : target;
    await this.keyboardMove(this.row(column).locator(".tui-grip"), to - from, true);
    await expect.poll(() => this.listOrder()).toEqual(
      (() => {
        const next = order.filter((c) => c !== column);
        next.splice(next.indexOf(before), 0, column);
        return next;
      })()
    );
  }

  shelf(name: ShelfName): Locator {
    const labels: Record<ShelfName, string> = { Rows: "行", Columns: "列", Values: "值", Sort: "排序" };
    return this.sidebar.getByRole("group", { name: labels[name], exact: true });
  }

  private shelfChips(name: ShelfName): Locator {
    return this.shelf(name).locator(".tui-shelfchip");
  }

  shelfOrder(name: ShelfName): Promise<(string | undefined)[]> {
    return this.shelfChips(name).evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.column));
  }

  private async clearShelf(name: ShelfName): Promise<void> {
    const chips = this.shelfChips(name);
    for (let n = await chips.count(); n > 0; n--) {
      await chips.first().getByRole("button", { name: /^从.*移除 / }).click();
      await expect(chips).toHaveCount(n - 1);
    }
  }

  async setPivot(columns: string[]): Promise<void> {
    await this.openViewSettings();
    await this.clearShelf("Rows");
    for (const c of columns) {
      await this.toggle(`按 ${c} 透视`, true);
    }
    await expect.poll(() => this.shelfOrder("Rows")).toEqual(columns);
  }

  async setSort(keys: [string, SortDir][]): Promise<void> {
    await this.openViewSettings();
    await this.clearShelf("Sort");
    for (const [c, dir] of keys) {
      // Ascending, then descending:
      const button = this.sidebar.getByRole("button", { name: `按 ${c} 排序`, exact: true });
      await button.click();
      await expect(button).toHaveAttribute("aria-pressed", "true");
      if (dir === "desc") {
        await button.click();
        await expect(this.shelfChips("Sort").last().getByRole("button", { name: `按 ${c} 升序排序` })).toBeVisible();
      }
    }
    await expect(this.shelfChips("Sort")).toHaveCount(keys.length);
  }

  async setLeafColumn(column: string | null): Promise<void> {
    await this.openViewSettings();
    // (The column list, as the filter bar's: the column's item, or Nothing.)
    await this.sidebar.getByRole("button", { name: "明细行标签", exact: true }).click();
    const list = this.page.getByRole("dialog", { name: "明细行标签" });
    await list.getByRole("menuitemradio", { name: column ?? "无", exact: true }).click();
    await expect(list).toHaveCount(0);
  }

  async setShowHistograms(on: boolean): Promise<void> {
    await this.openViewSettings();
    await this.setSwitch(this.sidebar, "列直方图", on);
  }

  async setShowTotalsRow(on: boolean): Promise<void> {
    await this.openViewSettings();
    await this.setSwitch(this.sidebar, "合计行置顶", on);
  }

  // --- the settings cards: formats and aggregations ---

  /** The open settings card (a column's, the selection's, or a type default's). */
  get card(): Locator {
    return this.sidebar.locator(".tui-dcard");
  }

  /**
   * Open the settings card for a column (from its header menu's "格式…",
   * or its row's chevron), or for a type default (its chip).
   */
  async openCard(target: { column: string } | { kind: string }, via: "menu" | "row" = "menu"): Promise<Locator> {
    if ("column" in target) {
      if (via === "menu" && this.headerMenus) {
        await this.openHeaderMenu(target.column);
        await this.page.getByRole("menuitem", { name: "格式…" }).click();
      } else {
        await this.openViewSettings();
        const chev = this.row(target.column).locator(".tui-chev");
        if ((await chev.getAttribute("aria-expanded")) !== "true") {
          await chev.click();
        }
      }
      await expect(this.card).toHaveAttribute("aria-label", `设置：${target.column}`);
    } else {
      await this.openViewSettings();
      const chip = this.sidebar.locator(`.tui-defchip[data-kind="${target.kind}"]`);
      if ((await chip.getAttribute("aria-pressed")) !== "true") {
        await chip.click();
      }
      await expect(this.card).toBeVisible();
    }
    return this.card;
  }

  async closeCard(): Promise<void> {
    await this.card.getByRole("button", { name: "关闭设置" }).click();
    await expect(this.card).toHaveCount(0);
  }

  private async setSwitch(within: Locator, name: string, on: boolean): Promise<void> {
    const sw = within.getByRole("switch", { name });
    if ((await sw.getAttribute("aria-checked")) !== String(on)) {
      await sw.click();
    }
    await expect(sw).toHaveAttribute("aria-checked", String(on));
  }

  /** Press a segmented button in the card (if it isn't already). */
  private async press(card: Locator, label: string): Promise<void> {
    const button = card.getByRole("button", { name: label, exact: true });
    if ((await button.getAttribute("aria-pressed")) !== "true") {
      await button.click();
    }
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }

  private async editNumberFormat(card: Locator, format: NumberFormat): Promise<void> {
    if (format.exponential) {
      await this.press(card, "科学计数");
    } else if (format.method) {
      await this.press(card, METHOD_LABELS[format.method]);
    } else if (format.exponential === false && (await card.getByRole("button", { name: "科学计数", exact: true }).getAttribute("aria-pressed")) === "true") {
      await this.press(card, "自定义");
    }
    if (format.decimals !== undefined) {
      const output = card.locator('output[aria-label="小数位数"]');
      for (let i = 0; i < 25; i++) {
        const now = Number(await output.textContent());
        if (now === format.decimals) {
          break;
        }
        await card
          .getByRole("button", { name: now < format.decimals ? "增加一位小数" : "减少一位小数" })
          .click();
        await expect(output).not.toHaveText(String(now));
      }
      await expect(output).toHaveText(String(format.decimals));
    }
    if (format.commas !== undefined) {
      await this.press(card, format.commas ? "1,234" : "1234");
    }
    await this.closeCard();
  }

  private async editTextFormat(card: Locator, format: TextFormat): Promise<void> {
    if (format.urlsAsLinks !== undefined) {
      await this.press(card, format.urlsAsLinks ? "链接" : "纯文本");
    }
    await this.closeCard();
  }

  async setDefaultNumberFormat(kind: "integer" | "real", format: NumberFormat): Promise<void> {
    await this.editNumberFormat(await this.openCard({ kind }), format);
  }

  async setColumnNumberFormat(column: string, format: NumberFormat): Promise<void> {
    await this.editNumberFormat(await this.openCard({ column }), format);
  }

  async setDefaultTextFormat(format: TextFormat): Promise<void> {
    await this.editTextFormat(await this.openCard({ kind: "string" }), format);
  }

  async setColumnTextFormat(column: string, format: TextFormat): Promise<void> {
    await this.editTextFormat(await this.openCard({ column }), format);
  }

  async setAggregation(column: string, agg: string): Promise<void> {
    const label = aggLabel(agg as ViewAgg);
    if (this.headerMenus) {
      // The menu's "In pivot rows, show" buttons, which leave the menu open:
      await this.openHeaderMenu(column);
      const item = this.page.getByRole("menuitemradio", { name: label, exact: true });
      await item.click();
      await expect(item).toHaveAttribute("aria-checked", "true");
      await this.page.keyboard.press("Escape");
      await expect(this.page.getByRole("menu")).toHaveCount(0);
    } else {
      const card = await this.openCard({ column }, "row");
      const select = card.getByRole("combobox", { name: "汇总" });
      await select.selectOption(agg);
      await expect(select).toHaveValue(agg);
      await this.closeCard();
    }
  }

  // --- the column header menu ---

  private async openHeaderMenu(column: string): Promise<void> {
    const header = this.page.locator(`.tad-grid-header-cell[data-col-id="${column}"]`);
    await header.scrollIntoViewIfNeeded();
    await header.click({ button: "right" });
    await expect(this.page.getByRole("menu")).toBeVisible();
  }

  // --- the filter bar ---

  private get filterBar(): Locator {
    return this.page.locator(".tui-filterbar");
  }

  /** The open chip's popover (not the "+ Filter" column list). */
  private get chipPopover(): Locator {
    return this.page.locator(".tui-pop:not(.tui-narrow)");
  }

  private async addChip(column: string): Promise<void> {
    await this.filterBar.locator(".tui-addbtn").click();
    await this.page.locator(`.tui-narrow .tui-mi[data-column="${column}"]`).click();
    await expect(this.chipPopover).toBeVisible();
  }

  private async openChip(column: string): Promise<void> {
    await this.filterBar.locator(`.tui-chip[data-column="${column}"] .tui-chipmain`).click();
    await expect(this.chipPopover).toBeVisible();
  }

  private async closeChip(): Promise<void> {
    await this.chipPopover.getByRole("button", { name: "关闭" }).click();
    await expect(this.chipPopover).toBeHidden();
  }

  private async isRangeChip(): Promise<boolean> {
    const pop = this.chipPopover;
    const condition = pop.locator('select[aria-label="条件"]');
    await expect(condition.or(pop.getByRole("group", { name: "筛选方式" }))).toBeVisible();
    return (await condition.count()) > 0;
  }

  /** Set up the open chip to filter as `c` does. */
  private async configure(c: FilterCondition): Promise<void> {
    if (await this.isRangeChip()) {
      await this.configureRange(c);
    } else {
      await this.configureText(c);
    }
  }

  private async configureRange(c: FilterCondition): Promise<void> {
    const pop = this.chipPopover;
    const v = c.value === undefined ? "" : String(c.value);
    const set = async (op: string, min?: string, max?: string, keepNull?: boolean) => {
      await pop.locator('select[aria-label="条件"]').selectOption(op);
      if (min !== undefined) {
        await pop.locator('input[aria-label="最小值"]').fill(min);
      }
      if (max !== undefined) {
        await pop.locator('input[aria-label="最大值"]').fill(max);
      }
      if (keepNull !== undefined) {
        // Once the histogram is in, the NULL row is there if there are NULLs:
        await expect(pop.locator(".tui-haxis")).toBeVisible();
        const nullRow = pop.getByRole("button", { name: /同时保留值为空/ });
        if ((await nullRow.count()) > 0 && (await this.isPressed(nullRow)) !== keepNull) {
          await nullRow.click();
        }
      }
    };
    switch (c.op) {
      case "EQ":
        return set("between", v, v);
      case "NEQ":
        return set("outside", v, v);
      case "GE":
        return set("between", v, "");
      case "LE":
        return set("between", "", v);
      // Open-ended ranges to leave out, without the NULLs that "outside"
      // keeps by default:
      case "GT":
        return set("outside", "", v, false);
      case "LT":
        return set("outside", v, "", false);
      case "ISNULL":
        return set("null");
      case "NOTNULL":
        return set("notnull");
      default:
        throw new Error(`the new UI has no ${c.op} for number columns`);
    }
  }

  private async configureText(c: FilterCondition): Promise<void> {
    const pop = this.chipPopover;
    const values = Array.isArray(c.value) ? c.value : [c.value as string];
    switch (c.op) {
      case "IN":
      case "EQ":
        return this.pickValues(values, true);
      case "NOTIN":
      case "NEQ":
        return this.pickValues(values, false);
      case "ISNULL":
        return this.pickValues([null], true);
      case "NOTNULL":
        return this.pickValues([null], false);
    }
    const matchOp = MATCH_OPS[c.op];
    if (!matchOp) {
      throw new Error(`the new UI has no ${c.op} for text columns`);
    }
    await pop.getByRole("button", { name: "匹配文本" }).click();
    await pop.locator('select[aria-label="匹配方式"]').selectOption(matchOp);
    await pop.locator('input[aria-label="要匹配的文本"]').fill(String(c.value));
  }

  /** Keep only `values` (include), or all but them. null: rows with no value. */
  private async pickValues(values: (string | null)[], include: boolean): Promise<void> {
    const pop = this.chipPopover;
    const master = pop.locator(".tui-master");
    // Wait for the values, so that "All values" has something to (un)tick:
    await expect(pop.locator(".tui-vlist .tui-vrow").first()).toBeVisible();
    if (include) {
      await expect(master).toHaveAttribute("aria-pressed", "true");
      await master.click();
      await expect(master).toHaveAttribute("aria-pressed", "false");
    }
    const search = pop.locator('input[aria-label="搜索值"]');
    for (const v of values) {
      await search.fill(v ?? "");
      const row =
        v === null
          ? pop.locator(".tui-vlist .tui-vrow[data-null]")
          : pop.locator(`.tui-vlist .tui-vrow[data-value="${v}"]`);
      await expect(row).toHaveAttribute("aria-pressed", include ? "false" : "true");
      await row.click();
      await expect(row).toHaveAttribute("aria-pressed", include ? "true" : "false");
    }
    await search.fill("");
  }

  private async isPressed(button: Locator): Promise<boolean> {
    return (await button.getAttribute("aria-pressed")) === "true";
  }

  private async setMatch(match: Match): Promise<void> {
    const button = this.filterBar
      .getByRole("group", { name: "匹配方式" })
      .getByRole("button", { name: match === "all" ? "全部" : "任一" });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }

  async setFilter(match: Match, conditions: FilterCondition[]): Promise<void> {
    await this.clearFilter();
    for (const c of conditions) {
      await this.addChip(c.column);
      await this.configure(c);
      await this.closeChip();
    }
    if (conditions.length > 1) {
      await this.setMatch(match);
    }
  }

  async clearFilter(): Promise<void> {
    const clearAll = this.filterBar.getByRole("button", { name: "清除全部" });
    if (await clearAll.isVisible()) {
      await clearAll.click();
    }
    await expect(this.filterBar.locator(".tui-chip")).toHaveCount(0);
  }

  /**
   * Edit the chip for the condition's column (adding one if there isn't one),
   * leaving its popover open. The new UI edits one chip at a time.
   */
  async previewFilter(match: Match, conditions: FilterCondition[]): Promise<void> {
    if (conditions.length !== 1) {
      throw new Error("previewFilter: the new UI edits one condition at a time");
    }
    const [c] = conditions;
    if ((await this.filterBar.locator(`.tui-chip[data-column="${c.column}"]`).count()) > 0) {
      await this.openChip(c.column);
    } else {
      await this.addChip(c.column);
    }
    await this.configure(c);
  }

  /** Esc: the filter goes back to how it was when the popover opened. */
  async cancelFilterEdit(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(this.chipPopover).toBeHidden();
  }
}
