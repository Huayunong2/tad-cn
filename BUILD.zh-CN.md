# Tad CN 构建与运行

## 环境

- Ubuntu 22.04 LTS
- Node.js 22 和 npm
- 中文界面推荐安装 `fonts-noto-cjk`

```bash
sudo apt install fonts-noto-cjk
npm ci
```

## 编译和启动

在仓库根目录执行：

```bash
npm run build -w reltab -w aggtree -w reltab-duckdb -w reltab-fs -w tadviewer
npm run build-prod -w tad
npm start -w tad
```

可从终端直接打开内置示例或传入本地文件的绝对路径：

```bash
npm start -w tad -- -f examples/movie_metadata.csv
npm start -w tad -- -f "/home/user/数据/销售明细.csv"
```

## 构建 DEB

完成编译后，在仓库根目录运行：

```bash
npm run dist -w tad -- --linux deb --x64
sudo apt install ./packages/tad-app/release/tad-cn_1.3.0_amd64.deb
```

## 运行测试

```bash
npm test
npm run test:e2e -w tad
```

Electron 端到端测试需要图形会话。在无桌面环境的 Ubuntu 上，可以使用 `xvfb-run -a npm run test:e2e -w tad`。
