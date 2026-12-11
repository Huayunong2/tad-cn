# Tad CN

Tad CN 是 [Tad](https://github.com/antonycourtney/tad) 的简体中文社区分支，面向 Ubuntu 桌面用户。它可以打开 CSV、TSV、Parquet、JSON、XLSX 文件及 DuckDB、SQLite 数据库，支持排序、筛选、数据透视和导出。

![Tad CN 的数据表格与视图设置](doc/site/images/tad-site-screenshot.png)

## 使用

- 点击窗口中的「打开文件」或「打开文件夹」，也可以将文件拖入窗口。Linux 下可按 `Ctrl+O` 打开文件。
- 「CSV 读取选项…」可预览文本并指定编码、分隔符和表头。将列按文本读取可以保留编号中的前导零。
- 按 `Ctrl+F` 在当前视图的可见列中查找，按 `Enter` 或 `Shift+Enter` 跳转到下一项或上一项。查找会定位单元格，保留当前筛选结果。
- 浏览宽表时可开启「冻结首列」，并用「跳到列」输入列名。拖动表头调整列顺序，拖动表头右缘调整列宽，重新打开同一文件时会恢复这些设置。
- 右键单元格可选择「仅保留此值」或「排除此值」。底部状态栏显示选区尺寸、可见列数和筛选行数。
- 点击起始单元格，滚动到目标行后按住 `Shift` 点击结束单元格，再按 `Ctrl+C` 复制完整选区。可在「编辑」菜单选择「复制（含表头）」。
- 在「文件」菜单保存 `.tad` 工作区，或将当前视图和筛选结果导出为 CSV、Parquet。

「帮助 → 快速入门」提供操作说明和虚构电影示例 `movie_metadata.csv`。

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
