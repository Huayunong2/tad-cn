import * as updater from "./updater";
import * as appWindow from "./appWindow";
import * as quickStart from "./quickStart";
import electron, {
  MenuItem,
  BaseWindow,
  BrowserWindow,
  KeyboardEvent,
  MenuItemConstructorOptions,
} from "electron";

const Menu = electron.Menu;
const isDarwin = process.platform === "darwin";
let appMenu: electron.Menu | null = null;
// Menu click handlers receive a BaseWindow; all of Tad's windows are
// BrowserWindows:
const asBrowserWindow = (
  win: BaseWindow | undefined
): BrowserWindow | undefined =>
  win instanceof BrowserWindow ? win : undefined;

const separatorMenuItem: MenuItemConstructorOptions = {
  type: "separator",
};

const aboutTadMenuItem = () => {
  return {
    label: "关于 Tad CN",
    role: "about",
  };
};

const checkForUpdateMenuItem = (): MenuItemConstructorOptions => {
  return {
    label: "检查上游更新…",
    click: updater.checkForUpdates as any,
  };
};

/** Check for Updates at Launch: once a day, quietly (updater.ts). */
const checkAtLaunchMenuItem = (): MenuItemConstructorOptions => ({
  label: "启动时检查上游更新",
  type: "checkbox",
  checked: updater.readSettings().checkAtLaunch,
  click: (item: MenuItem) => updater.setCheckAtLaunch(item.checked),
});

const ISSUES_URL = "https://github.com/Huayunong2/tad-cn/issues";

export const createMenu = () => {
  const fileSubmenu: MenuItemConstructorOptions[] = [
    {
      label: "新建窗口",
      accelerator: "CmdOrCtrl+N",
      click: (item: MenuItem, focusedWindow: BaseWindow | undefined) => {
        appWindow.newWindow(asBrowserWindow(focusedWindow));
      },
    },

    {
      label: "打开文件…",
      accelerator: "CmdOrCtrl+O",
      click: (item: MenuItem, focusedWindow: BaseWindow | undefined) => {
        appWindow.openDialog("openFile", asBrowserWindow(focusedWindow));
      },
    },
    {
      label: "打开文件夹…",
      accelerator: "CmdOrCtrl+Shift+O",
      click: (item: MenuItem, focusedWindow: BaseWindow | undefined) => {
        appWindow.openDialog("openDirectory", asBrowserWindow(focusedWindow));
      },
    },

    separatorMenuItem,
    {
      label: "另存为…",
      accelerator: "Shift+CmdOrCtrl+S",
      click: (
        item: MenuItem,
        focusedWindow: BaseWindow | undefined,
        event: KeyboardEvent
      ) => {
        appWindow.saveAsDialog();
      },
    },
    {
      label: "导出…",
      click: (
        item: MenuItem,
        focusedWindow: BaseWindow | undefined,
        event: KeyboardEvent
      ) => {
        const win = asBrowserWindow(focusedWindow);
        if (win) {
          appWindow.beginExport(win);
        }
      },
    },

    /*
    {
      label: "Export Filtered CSV...",
      click: (
        item: MenuItem,
        focusedWindow: BaseWindow | undefined,
        event: KeyboardEvent
      ) => {
        if (focusedWindow) {
          appWindow.exportFiltered(focusedWindow);
        }
      },
    },
*/
  ];

  if (!isDarwin) {
    fileSubmenu.push(separatorMenuItem);
    fileSubmenu.push({
      label: "退出", role: "quit",
    });
  }

  // Undo and Redo go to the window, which undoes a change to the view, or
  // in a text field, the field's last edit:
  const sendToWindow = (channel: string) => (
    item: MenuItem,
    focusedWindow: BaseWindow | undefined
  ) => {
    asBrowserWindow(focusedWindow)?.webContents.send(channel);
  };
  const editSubmenu: MenuItemConstructorOptions[] = [
    { label: "撤销", accelerator: "CmdOrCtrl+Z", click: sendToWindow("edit-undo") },
    { label: "重做", accelerator: "Shift+CmdOrCtrl+Z", click: sendToWindow("edit-redo") },
    { type: "separator" },
    { label: "剪切", accelerator: "CmdOrCtrl+X", role: "cut" },
    { label: "复制", accelerator: "CmdOrCtrl+C", role: "copy" },
    // The grid's selection with its columns' titles (#232):
    { label: "复制（含表头）", accelerator: "Shift+CmdOrCtrl+C", click: sendToWindow("edit-copy-with-headers") },
    { label: "粘贴", accelerator: "CmdOrCtrl+V", role: "paste" },
    { type: "separator" },
    { label: "查找…", accelerator: "CmdOrCtrl+F", click: sendToWindow("find-in-table") },
  ];
  const viewSubmenu: MenuItemConstructorOptions[] = [
    // Read the file again, keeping the view (#212):
    { label: "重新加载", accelerator: "CmdOrCtrl+R", click: sendToWindow("reload-table") },
    { type: "separator" },
    { label: "重置缩放", accelerator: "CmdOrCtrl+0", role: "resetZoom" },
    { label: "放大", accelerator: "CmdOrCtrl+Plus", role: "zoomIn" },
    { label: "缩小", accelerator: "CmdOrCtrl+-", role: "zoomOut" },
  ];
  const debugSubmenu: MenuItemConstructorOptions[] = [
    {
      label: "切换开发者工具", role: "toggleDevTools",
    },
    {
      label: "显示隐藏列",
      type: "checkbox",
      click: (
        item: MenuItem,
        focusedWindow: BaseWindow | undefined,
        event: KeyboardEvent
      ) => {
        console.log("show hidden...: ", item);
        asBrowserWindow(focusedWindow)?.webContents.send(
          "set-show-hidden-cols",
          item.checked
        );
      },
    },
  ];
  let helpSubmenu: MenuItemConstructorOptions[] = [
    {
      label: "快速入门",
      click: (
        item: MenuItem,
        focusedWindow: BaseWindow | undefined,
        event: KeyboardEvent
      ) => {
        quickStart.showQuickStart();
      },
    },
    {
      // An issue on GitHub, not email (#63):
      label: "报告问题或提出建议…",
      click: () => {
        electron.shell.openExternal(ISSUES_URL);
      },
    },
  ];
  if (!isDarwin) {
    // On macOS these are in the Tad menu (#72, #258):
    helpSubmenu.push(
      separatorMenuItem,
      checkForUpdateMenuItem(),
      checkAtLaunchMenuItem(),
      aboutTadMenuItem() as MenuItemConstructorOptions
    );
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: "文件",
      submenu: fileSubmenu,
    },
    {
      label: "编辑",
      submenu: editSubmenu,
    },
    {
      label: "视图",
      submenu: viewSubmenu,
    },
  ];

  if (process.env.NODE_ENV === "development") {
    template.push({
      label: "调试",
      submenu: debugSubmenu as any,
    });
  }

  template.push({
    label: "帮助",
    submenu: helpSubmenu,
  });

  if (isDarwin) {
    template.unshift({
      label: "Tad CN",
      // ignored on Mac OS; comes from plist
      submenu: [
        aboutTadMenuItem(),
        checkForUpdateMenuItem(),
        checkAtLaunchMenuItem(),
        separatorMenuItem,
        { label: "服务", role: "services" },
        separatorMenuItem,
        // ⌘H and the rest (#122):
        { label: "隐藏 Tad CN", role: "hide" },
        { label: "隐藏其他应用", role: "hideOthers" },
        { label: "显示全部", role: "unhide" },
        separatorMenuItem,
        {
          label: "退出", role: "quit",
        },
      ] as any,
    });
  }

  let oldMenu = appMenu;
  appMenu = Menu.buildFromTemplate(template as any);
  Menu.setApplicationMenu(appMenu);
};
