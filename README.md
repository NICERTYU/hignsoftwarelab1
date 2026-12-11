# SVG Editor (CLI) & Plugin Ecosystem — Lab1 Phase 1 & Phase 2

基于 **TypeScript + 面向对象 + 微内核插件架构** 的 SVG 矢量图形编辑器（CLI）、VSCode SVG 扩展以及 DeepSeek Harness (`dsh`) 安全护栏插件。

## Git 仓库与标签

- **GitHub**：<https://github.com/NICERTYU/hignsoftwarelab1>
- **Phase 1 基线**：tag `final`
- **Phase 2 最终交付**：tag `p2`

## 三大部分导航

1. **第一部分：VSCode 插件实践** → [`vscode-svg-extension/`](vscode-svg-extension/)（Explorer `.svg` 文件 `[]` 标记 + 原生 Outline 大纲定位）
2. **第二部分：CLI 插件式重构** → [`src/kernel/`](src/kernel/)（微内核 + 4 扩展点）、[`src/host/`](src/host/)（统一注册回滚 + 双装配加载器）、[`plugins/`](plugins/)（6 个独立插件包：`builtin-shapes`、`builtin-commands`、`command-stats`、`command-dir`、`shape-box`、`tree-star`）
3. **第三部分：DeepSeek Harness 插件** → [`dsh-plugin/`](dsh-plugin/)（`dsh-guard-checkpoint`：Cordis 安全护栏与 Memento 检查点回滚）

## 文档与指标

- Phase 2 完整文档（扩展点清单、双装配、架构对比图、4 条 ADR、A.3 分析、DSH 插件与 AI 协作记录）：[`doc/README.md`](doc/README.md)
- 自动生成代码指标报告（`final` vs `p2`）：[`docs/metrics/metrics-report.md`](docs/metrics/metrics-report.md)
- Phase 1 冻结契约与 QA 报告：[`doc/design-contracts.md`](doc/design-contracts.md)、[`notes/qa-report.md`](notes/qa-report.md)

## 快速运行与验收

```bash
npm install
npm run typecheck                                        # 全量 TypeScript 严格检查
npm test                                                 # 281 条 CLI / 插件 / 双装配 / 审计测试
npm --prefix vscode-svg-extension run build && npm --prefix vscode-svg-extension test
npm --prefix dsh-plugin test
npm run metrics                                          # 从 git 历史重新生成 docs/metrics/

# CLI 启动方式
npm run cli                                              # 方式 A：代码装配
node src/main.ts --config plugins.config.json            # 方式 B：配置动态加载
node src/main.ts --no-plugins                            # 仅内置能力（与 Phase 1 `final` 逐字节兼容）
```
