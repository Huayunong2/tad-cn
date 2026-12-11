# Tad CN

Tad CN 是面向 Ubuntu 的 Tad 社区衍生项目。在上游基础上增加了中文 CSV 读取、宽表导航、跨页复制和轻量编辑，并重新设计了工具栏、状态栏及表格交互。支持查看 CSV、TSV、Parquet、JSON、XLSX 文件及 DuckDB、SQLite 数据库，以及排序、筛选、数据透视和导出。 [上游 Tad](https://github.com/antonycourtney/tad)

![Tad CN 的数据表格与视图设置](doc/site/images/tad-site-screenshot.png)

## 安装

从 [GitHub Releases](https://github.com/Huayunong2/tad-cn/releases/latest) 下载 Ubuntu 22.04 amd64 的 DEB。在下载目录执行 `sudo apt install ./tad-cn_1.3.0_amd64.deb`，然后从应用菜单启动 Tad CN。

## 使用

- 点击窗口中的「打开文件」或「打开文件夹」，也可以将文件拖入窗口。Linux 下可按 `Ctrl+O` 打开文件。
- 「CSV 读取选项…」可预览文本并指定编码、分隔符和表头。将列按文本读取可以保留编号中的前导零。
- 按 `Ctrl+F` 在当前视图的可见列中查找，按 `Enter` 或 `Shift+Enter` 跳转到下一项或上一项。查找会定位单元格，保留当前筛选结果。
- 浏览宽表时可开启「冻结首列」，并用「跳到列」输入列名。拖动表头调整列顺序，拖动表头右缘调整列宽，重新打开同一文件时会恢复这些设置。
- 右键单元格可选择「仅保留此值」或「排除此值」。底部状态栏显示选区尺寸、可见列数和筛选行数。
- 点击起始单元格，滚动到目标行后按住 `Shift` 点击结束单元格，再按 `Ctrl+C` 复制完整选区。可在「编辑」菜单选择「复制（含表头）」。
- 在「文件」菜单保存 `.tad` 工作区，或将当前视图和筛选结果导出为 CSV、Parquet。

「帮助 → 快速入门」提供操作说明和虚构电影示例 `movie_metadata.csv`。

## 编辑 CSV

- 打开本地 CSV 后点「编辑 CSV」。表格按文件原始行序显示，点击单元格输入文本，按 `Enter` 确认，按 `Shift+Enter` 输入换行。
- 「插入行」会在选中行前插入空行。未选择行时追加到末尾。「新建列」会在表尾新增可填写列，并为无表头文件添加表头。
- 「覆盖源文件」保留原编码和分隔符。发现源文件有外部更改时，可使用「另存为…」保存为 UTF-8 CSV。
- 编辑模式支持 8 MiB、5 万行、256 列和 30 万个单元格以内的本地 CSV。超出上限的文件仍可使用常规查看模式。

## 从源码运行

使用 Node.js 22。在 Ubuntu 22.04 上可安装中文字体。

```bash
sudo apt install fonts-noto-cjk
npm ci
npm run build -w reltab -w aggtree -w reltab-duckdb -w reltab-fs -w tadviewer
npm run build-prod -w tad
npm start -w tad
```

更多用法见[构建与运行](BUILD.zh-CN.md)。问题和建议可提交到 [Tad CN Issues](https://github.com/Huayunong2/tad-cn/issues)。

## 上游与许可

Tad 由 Antony Courtney 开发。本项目基于 [Tad v1.0.0](https://github.com/antonycourtney/tad/tree/v1.0.0)，由社区独立维护，沿用 [MIT 许可证](LICENSE)并保留原始版权声明。
