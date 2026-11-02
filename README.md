# SVG Editor (CLI) — Lab1 Phase 1

一个用 **TypeScript + 面向对象** 实现的 SVG 矢量图形编辑器命令行工具（REPL）。
核心设计：**Command 模式**（编辑命令 + 撤销/重做栈）与 **Composite 模式**（容器 `<g>` 与叶子图形统一操作）。

## Git 仓库地址

**<https://github.com/NICERTYU/hignsoftwarelab1>**

- 代码托管：GitHub（`main` 分支为最终代码）
- 最终版本：已打 tag `final`（`git clone --branch final <仓库地址>` 或 `git checkout final`）
- 架构方案、过程记录、一致性自查与质量保证文档：见 [`doc/README.md`](doc/README.md)

```bash
git clone https://github.com/NICERTYU/hignsoftwarelab1.git
cd hignsoftwarelab1
npm install && npm run cli
```

## 文档导航

- 架构方案、过程记录、一致性自查与质量保证：见 [`doc/README.md`](doc/README.md)
- 设计契约（模块边界 / 冻结接口 / 消息格式）：见 [`doc/design-contracts.md`](doc/design-contracts.md)
- 独立 QA 复核报告（需求符合性 PASS/FAIL 清单与证据）：见 [`notes/qa-report.md`](notes/qa-report.md)

## 运行

要求 Node.js 24（原生执行 TypeScript；Node 22.18+ 也可用 `npm run build && npm start`）。

```bash
npm install          # 仅开发依赖：typescript + @types/node
npm run cli          # 启动 REPL（无需编译）
```

也可以编译为 JavaScript 后运行（适用于更老的 Node）：

```bash
npm run build
npm start
```

## 测试

```bash
npm run typecheck    # tsc --noEmit
npm test             # 251 条测试（单元 + 需求 transcript 全链路 + 依赖/范式审计）
```

## 快速体验

```text
$ npm run cli
svg-editor 0.1 — type 'help' for commands

svg> init 400 200
canvas 400x200 created
svg> create g flow
g#flow created
svg> create rect start 30 70 120 60 #4a90d9 in flow
rect#start created in g#flow
svg> tree
...
```

生成的 `.svg` 文件可直接拖进浏览器预览。
