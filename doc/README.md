# Lab1 Phase 1 — SVG 编辑器（CLI）架构与质量报告

**Git 仓库地址：<https://github.com/NICERTYU/hignsoftwarelab1>**（最终代码在 `main` 分支，最终提交已打 tag `final`）

本项目用 **TypeScript + 面向对象** 实现一个 REPL 式 SVG 矢量图形编辑器。
核心要求：命令全部以图形 `id` 定位、容器与叶子统一操作（Composite）、编辑命令可撤销重做（Command 模式）。

- 运行：`npm install && npm run cli`（Node 24 原生执行 TS；也可 `npm run build && npm start`）
- 测试：`npm test`（自研单进程 harness）；类型检查：`npm run typecheck`
- 设计契约（开发期冻结的接口与消息表）：[`design-contracts.md`](design-contracts.md)
- 模块依赖图（可渲染 SVG）：[`diagrams/module-dependencies.svg`](diagrams/module-dependencies.svg)

```text
svgwork/
├── src/
│   ├── domain/    模型内核（Shape 层次、Document、ShapeFactory、格式化、错误）
│   ├── commands/  Command 模式（EditCommand ×10、CommandHistory）
│   ├── editor/    应用门面 Editor（用例编排、IO 边界、undo 锁）
│   ├── io/        XML/SVG 编解码与文件网关（端口 + 实现）
│   ├── cli/       词法、命令分派、tree/show/help 格式化、REPL
│   └── main.ts    组合根（依赖注入）
├── test/          单元测试 + 全链路 transcript 测试 + 依赖方向审计
├── doc/           本文档、设计契约、PlantUML/SVG 图
└── examples/      示例 SVG（需求文档 §6 的 other.svg）
```

---

## 1. 架构方案

### 1.1 模块划分

按「**变化的三个轴**」切分：**命令/交互**、**图形类型/几何语义**、**持久化与显示**。
因此得到自内向外单向依赖的 6 个模块（domain → commands → editor → cli，io/domain 为两侧适配器）：

| 模块 | 目录 | 职责 | 关键类 / 文件 |
|---|---|---|---|
| **domain（模型内核）** | `src/domain/` | 文档与图形模型：几何、Composite 递归操作、id 唯一索引、`tree`/`show` 所需的文本由多态提供、属性白名单、数值格式；不认识命令、IO、CLI | `Shape`（抽象）、`Container`、`Canvas`、`Document`、`Rect/Circle/Ellipse/Line/TextShape/Group`、`ShapeFactory`、`NumberFormat`、`TextFormat`、`CommandError` |
| **commands（命令层）** | `src/commands/` | Command 模式：每条编辑命令一个类，统一 `execute/undo/redo`；撤销历史栈；失败命令零副作用 | `EditCommand`（抽象）、`CreateCommand`…`SendToBackCommand`（10 个）、`CommandHistory`、`DocumentHost` |
| **editor（应用门面）** | `src/editor/` | CLI 的唯一边界：持有当前文档与来源路径；把每个用例包装成一条命令交给历史栈；文档类命令的 undo 锁；io 错误翻译；对外只暴露 `EditorApi` | `Editor`、`EditorApi`、`EditorDependencies` |
| **io（持久化适配器）** | `src/io/` | XML 极小解析器、SVG ↔ Document 读写、文件系统隔离；以端口接口供 editor 使用 | `XmlParser`、`XmlElement`、`SvgParser`、`SvgWriter`、`FileSystemGateway`、端口 `SvgParserPort/SvgWriterPort/FileGateway` |
| **cli（表现层）** | `src/cli/` | 词法（引号/注释）、19 条命令的名称分派与参数校验、`tree/show/help` 显示、REPL 循环与错误渲染 | `CommandLexer`、`CommandDispatcher`、`TreeFormatter`、`ShowFormatter`、`HelpFormatter`、`Repl` |
| **组合根** | `src/main.ts` | 唯一 new 具体 io 实现并注入 Editor/Repl 的地方 | `main.ts` |

为什么这样切：

1. **变化隔离**：新增图形类型只动 `domain`（+ 序列化已知的 6 类）；新增命令只动 `commands/editor/cli`；换持久化/显示不动模型。
2. **单向依赖 + 端口倒置**：`editor` 只依赖 `io` 的端口接口，具体实现由 `main.ts` 注入；测试可用内存假实现驱动整个应用（不碰真实文件）。
3. **可测试/可并行**：CLI、编辑器、命令、IO 各自可独立单测；开发期用冻结接口（`doc/design-contracts.md`）让四条工作线并行，最后用全链路 transcript 测试对齐。
4. **Composite 语义**：`<g>` 与叶子共享 `Shape` 接口，`move/scale/set/delete` 在命令层完全同构，命令类中不存在按标签类型分支。

**模块依赖图（PlantUML 源文件：[`diagrams/module-dependencies.puml`](diagrams/module-dependencies.puml)）**

```plantuml
@startuml
package "src/domain（模型内核）" as domain {
  [Shape / Container / Canvas / Document]
  [ShapeFactory]
  [Rect / Circle / Ellipse / Line / TextShape / Group]
}
package "src/commands（命令层）" as commands {
  [EditCommand + 10 个具体命令]
  [CommandHistory]
}
package "src/io（持久化）" as io {
  [XmlParser / SvgParser / SvgWriter]
  [FileSystemGateway]
}
package "src/editor（应用门面）" as editor {
  [Editor / EditorApi]
}
package "src/cli（表现层）" as cli {
  [CommandLexer / CommandDispatcher]
  [Tree / Show / Help Formatter]
  [Repl]
}
[main.ts 组合根] as main
main --> cli
main --> editor
main --> io
main --> domain
cli --> editor : EditorApi
cli --> domain : 格式化 / 错误类型
editor --> commands
editor --> domain
editor ..> io : 端口接口
commands --> domain
io --> domain
@enduml
```

![模块依赖图](diagrams/module-dependencies.svg)

### 1.2 设计模式的选择

#### （1）Command 模式（必需）

**结构**

```text
命令名（CLI） ──> Editor 用例方法 ──> new XxxCommand(参数) ──> CommandHistory.execute(cmd)
                                                                    │
                                              ┌─────────────────────┴──────────────────────┐
                                              ▼                                            ▼
                                   EditCommand.execute()                     CommandHistory.undo/redo()
                                   ├─ 快照 before = document.clone()          ├─ cmd.undo() → 恢复 before
                                   ├─ apply(document)（子类唯一业务逻辑）      └─ cmd.redo() → 恢复 after
                                   └─ 快照 after = document.clone()
```

- **命令对象**：`EditCommand` 抽象类固定 `execute/undo/redo` 协议；10 个具体命令（create/delete/move/scale/set/group/ungroup/addto/front/back）各一个文件，每条命令只做一件事，参数在构造时传入。
- **Invoker**：`CommandHistory` 维护 undo/redo 两个栈；执行新命令清空 redo 栈；文档类命令后加锁，禁止跨 IO 边界的撤销。
- **Client**：`Editor` 是命令的唯一构造者，CLI 只能调用用例方法，不知道命令类的存在。
- **撤销实现 = Memento**：`execute()` 执行前/后各保存一份整文档快照（`Document.clone()`，深拷贝 + id 索引重建）；`undo/redo` 用 `host.setDocument(snapshot.clone())` 原子替换文档。
  - 选择理由：`group/ungroup/delete` 这类**结构性编辑的逆操作**（恢复父容器、原索引、子树）容易写错；快照保证任意命令的撤销都精确，并且天然满足"失败命令不改变任何状态"（`apply` 抛错时恢复 before 快照再抛出）。
  - 代价：每条命令 O(n) 时间/内存。本阶段文档规模为人类手绘图形，可接受；这是有意识的变化点（见 1.4-3），`EditCommand` 协议不变即可换成逆操作或子树快照。
  - 这仍然是 Command 模式：命令是携带参数的一等对象、统一 undo 协议、调用方不感知具体类型、历史栈可扩展（例如将来的 MacroCommand 可用组合实现）。

#### （2）Composite 模式

- `Shape` → 抽象 `Container` → `Group`（用户容器）/`Canvas`（根容器）；叶子为 5 种图形。
- `translate` / `scaleGeometry` / `clone` 在 `Container` 中递归每个子节点；命令层只调用抽象方法，因此 `move node2 0 100` 与 `move c1 30 0` 对命令类完全同构。
- `delete` 走 `Document.detach(shape)`：容器连同整棵子树一起摘除并反注册 id；`set` 对容器按白名单处理（`<g>` 只有表现属性），叶子处理自身几何/文本。
- `tree`/`show` 的差异也由多态提供：每个形状实现 `treeGeometry()` / `showDetailLines()`，格式化器不含 `switch(tag)`。

#### （3）工厂 + 注册表（第 2 个允许的「类型名 → 类」分派点）

- `ShapeTypeCreator` 是每个图形类的**静态侧契约**：`typeId`、`minimumArgumentCount`、`create(id, args)`；`ShapeFactory` 只维护 `Map<typeId, creator>`。
- `create` 的参数解析、数值校验、可选 `fill/stroke`、`in <containerId>` 子句切分都在工厂/图形类内完成，`Editor` 和 CLI 不感知具体类型。
- 插件化扩展点：`ShapeFactory.register(provider)` 已就绪，插件阶段 `box` 只需注册一个 provider，**内核代码为 0 行**（任务书 §4.4 的下一阶段目标）。

#### （4）Facade + Ports & Adapters（依赖倒置）

- `Editor` 是对 CLI 的用例门面：`init/read/save/canvas` + 9 个编辑用例 + `undo/redo` + 两个只读方法；CLI 无法绕过它访问文档。
- `editor` 只依赖 `io` 的端口（`SvgParserPort`、`SvgWriterPort`、`FileGateway`），不 import `SvgParser/SvgWriter/FileSystemGateway` 实现；实现由组合根注入。
- `FileGateway` 让测试用 `InMemoryFileGateway` 跑完整 `read/save` 链路，而生产代码用 `node:fs`。

#### （5）Template Method（骨架复用）

- `Shape.setAttribute` 固定「表现属性 → 子类属性 → `unknown attribute`」流程，子类只实现 `setOwnAttribute/readOwnAttribute`。
- `EditCommand.execute` 固定「快照 → apply → 快照 / 失败回滚」流程，子类只实现 `apply`。
- CLI 的 `CommandDispatcher` 固定「查命令名 → 参数校验/解析 → 调用 Editor」，新增命令只需加一行 handler 注册。

#### （6）没有采用的模式（及原因）

| 模式 | 未采用原因 |
|---|---|
| Visitor | 当前只有 6 种形状、操作少且与几何强相关；引入双分派会让新增一个简单命令也要改所有 Visitor。若将来出现大量跨类型操作（导出、碰撞检测、批处理）再重构。 |
| Builder | `create` 的参数最多 6 个、语义固定，静态 `create(id, args)` 已足够；Builder 只会增加一层无语义的对象。 |
| Singleton | 全局可变状态会破坏并行测试与依赖注入；改为 `main.ts` 组合根单次构造并注入。 |
| 事件总线/观察者 | 单用户 REPL，没有多观察者；显示命令按需即时渲染，不需要通知机制。 |

### 1.3 依赖方向规则

**规则（硬约束）**

| 模块 | 允许依赖 | 理由 |
|---|---|---|
| `src/domain` | 仅本模块内部 + Node 内置类型（实际不用） | 模型必须可独立理解/测试，不泄漏任何 IO/命令/CLI 概念 |
| `src/commands` | `domain` | 命令只操作领域模型 |
| `src/io` | `domain` + Node 内置（`node:fs`/`node:path`） | 适配器构造/读取模型，不反向依赖应用层 |
| `src/editor` | `domain`、`commands`、`io` 的**端口接口** | 门面编排命令与 IO；具体实现由组合根注入 |
| `src/cli` | `domain`（`NumberFormat`/`TextFormat`/`CommandError`/`Document`）与 `editor`（`EditorApi`） | 表现层只做解析/格式化/输出 |
| `src/main.ts` | 以上全部 | 组合根：唯一允许 new 具体实现并注入的地方 |
| `test/**` | 按需（可直接用 domain/io/editor/fake） | 测试是外部观察者，允许穿透；生产代码不受影响 |

- 反向依赖、跨层依赖（如 `io → editor`、`cli → commands`）、循环依赖一律视为待处理项/阻塞项。
- **端口隔离细则**：`editor` 可以 import `io/FileAccessError`、`io/ParsedSvg` 与三个端口文件，**不得** import `SvgParser/SvgWriter/FileSystemGateway`；`cli` 不得 import `io` 实现与 `commands`。
- **按名字分派只允许两处**（架构方案中标注为待重构）：
  1. `src/cli/CommandDispatcher.ts`：命令名 → 处理函数。待重构方向：命令元数据（语法、参数 schema、是否需文档）注册表 + 通用分发，便于 `help` 自动生成、GUI/agent 通道复用。
  2. `src/domain/ShapeFactory.ts`：图形类型名 → 图形类。待重构方向（插件阶段）：`ShapeProvider` 注册表，由插件提供类型名、参数 schema、序列化标记 `data-kind`、`tree` 类型标注；内核从注册表消费，不再认识具体类型。
- **自动校验**：`test/integration/dependencies.test.ts` 扫描 `src/**/*.ts` 的 import 说明符，按上表断言模块边与无环；违反即测试失败（见 §3-2）。

**实际抽查**（与规则一致）：

```text
src/domain/*.ts        → ./X（domain 内部）
src/commands/*.ts      → ../domain/X, ./X（commands 内部）
src/io/*.ts            → ../domain/X, node:fs, node:path
src/editor/Editor.ts   → ../commands/X, ../domain/X, ../io/{SvgParserPort,SvgWriterPort,FileGateway,ParsedSvg,FileAccessError}
src/cli/*.ts           → ../domain/X, ../editor/EditorApi
src/main.ts            → ./cli, ./domain, ./editor, ./io（组合根）
```

### 1.4 变化点假设

| # | 变化点 | 假设 | 已留的口子 / 为什么决定不留 |
|---|---|---|---|
| 1 | **新增图形类型**（插件 `box`、`polygon` 等） | 插件化阶段会加入「一条命令创建的复合图形」和第三方图形 provider | 内核 `ShapeFactory.register(provider)` + `ShapeTypeCreator` 静态契约 + 命令层对标签无感知；`box` 的 `data-kind` 序列化/读回还原与插件参数 schema 留给下一阶段（任务书 §4.4 明确本阶段不实现；当前 `create box` 报 `unknown shape type`，未知元素读取报错不静默丢数据）。 |
| 2 | **新增编辑命令**（对齐、批量、宏、事务） | 命令集合会持续增长 | 新增一个命令类 + 一个 Editor 用例方法 + dispatcher 一行注册；`CommandHistory` 栈与失败回滚协议可复用；将来批量命令用 MacroCommand（Composite 命令）组合，无需改调用方。注意命令名分派点会变长，已标注为待重构。 |
| 3 | **撤销策略 / 大文档性能** | 图形数量可能从几十涨到上万，快照 O(n) 不划算；也可能需要命令级逆操作 | 只依赖 `EditCommand` 的 `execute/undo/redo` 协议：换基类实现（逆操作或按子树 memento）不影响 10 个命令类与 Editor。本阶段选整文档快照是**正确性优先**的显式决策，代价已记录。 |
| 4 | **SVG 特性扩展**（`transform`、样式表、`tspan`、`polygon`、属性保真） | 后续需要读写更复杂的 SVG | `io` 是独立适配器：`XmlParser`/`SvgParser`/`SvgWriter` 可各自演进，`domain` 增加值对象即可，命令层接口不变。**本阶段已知限制**：`<g transform="...">` 读入时被忽略、保存时不写回（见 §4 已知限制）；未支持元素报错而不静默丢数据。理由：本阶段命令集合里没有 transform 语义（`move/scale` 与 transform 叠加后的坐标语义未定义），保留会制造"读入成功但语义不完整"的假象；显式列入变更点是更诚实的边界。 |
| 5 | **显示格式 / 交互反馈变化**（人类可读格式、颜色、多语言） | 展示层会调整 | 显示集中在 `TreeFormatter`/`ShowFormatter`/`HelpFormatter`；成功/失败反馈由各命令返回字符串、CLI 单点加 `error: ` 前缀。改格式不动模型与命令语义；若要多语言，把消息抽到消息目录即可（本阶段只有一种输出格式，先不抽象）。 |
| 6 | **新增前端通道**（GUI、HTTP、agent 工具调用） | 后续阶段会出现鼠标/agent 通道 | `EditorApi` 是稳定用例边界，任何新 adapter 只依赖它；`CommandHistory`、命令类、模型均可复用；现有 CLI 只做词法/格式化，不绑定业务。 |
| 7 | **持久化后端变化**（浏览器 File System Access、云端、内存） | 运行环境可能不再是本地 fs | `FileGateway` 端口 + 组合根注入；测试中的 `InMemoryFileGateway` 已验证可替换性。 |
| 8 | **插件加载与兼容性**（第三方 provider、版本、未知 `data-kind`） | 插件阶段会出现内核不认识的类型 | 类型注册表已就绪；未知 `data-kind` 目前按普通 `<g>` 读入（降级不丢数据），插件阶段按注册表还原并补参数 schema/序列化语义。 |

---

## 2. 过程记录

以下按时间顺序记录关键迭代与 AI 协作中的**发现 → 判断 → 修正 → 验证**，均为实际发生在本次开发中的事件。

### 2.1 契约先行：用「冻结接口 + 消息表」驱动 4 条并行工作线

- **做法**：先由 Lead 定稿 `doc/design-contracts.md`（模块边界、冻结签名、逐条成功/undo/错误消息、显示格式、测试规范），并实现 `Shape/Container/Canvas/Document`、`EditorApi`、io 端口与测试 harness；然后按目录拆给 4 个 Agent（domain 图形、io、commands+editor、cli）并行实现，互不写对方文件。
- **发现的问题**：并行开发最大的风险不是代码写错，而是**消息/格式不一致**（撤销提示、错误文案、tree 列宽、`in` 子句解析）。若等集成后再对齐，返工成本高。
- **修正**：把「一条命令的成功/undo/错误消息」逐条写成契约表格，并规定所有显示格式由 domain 多态提供、CLI 只拼接；Lead 只 review 接口与消息，不介入实现细节。
- **验证**：最终用需求文档 §6/§6.1 的完整 transcript 逐行回放（全链路测试），所有成功/错误行与规范一致；四个模块的模块级测试共 203 条，IC 层无需返工消息（另有 QA 独立补充的 48 条全链路/审计测试，最终 251 条）。

### 2.2 需求文档的 `tree` 样例列宽自相矛盾 → 用规则代替照抄

- **现象**：需求 §5.1/§6 的树样例中，根层 `rect#bg` 后是 8 个空格（第 15 列），嵌套层 `circle#c1` 后是 2 个空格（第 11 列），同一文档中并不存在一种统一列宽能同时复现两处。
- **判断**：样例是手写排版，不应当作逐字节 oracle；但"内联几何属性"和"层级连接符/缩进"是真实要求。
- **修正**：定下可解释规则「同一父容器的兄弟 label 对齐到 **最长 label + 2**；几何为空不补空格」；在契约 §5.4/§6 明确说明样例的手写不一致，全链路测试按规则断言。
- **验证**：`tree` 在 §6/§6.1/嵌套 3 层场景下人工核对；QA reviewer 独立确认规则一致（并在报告里记录与样例空格的差异）。

### 2.3 测试执行器受环境限制：放弃 `node --test`，改为自研单进程 harness

- **现象**：最初计划用 Node 内置 `node --test` 跑 TS 测试，但本机沙箱下 test runner 需要为每个测试文件 spawn 子进程，报 `Error: spawn EPERM`。
- **判断**：测试必须能在受限环境（以及普通开发机）稳定运行，不能依赖子进程/第三方测试框架。
- **修正**：实现 `test/harness.ts` + `test/run-tests.ts`：自动收集 `test/**/*.test.ts`、单进程顺序执行、`assertEquals/assertThrows` 等断言、失败时输出堆栈并以非 0 退出；CI 与本地同一命令 `npm test`。
- **验证**：30 个测试文件、203 条用例全部在单进程内跑通；`npm run typecheck` 同时纳入测试代码。

### 2.4 `read` 文本空白：初版"原样保留"在 pretty-print 文件上产生换行载荷

- **现象**：io 初版决定 `<text>` 子文本逐字保留（含缩进/换行），保证 save→read 字节稳定；但对照常见外部文件时发现多行缩进的 `<text>` 读回载荷是 `"\n    imported\n  "`，`tree` 输出会把换行带进引号，视觉与 SVG 默认空白处理（xml:space 默认去除首尾空白）都不符。
- **判断**：CLI 自己生成的文本永远单行内联（无首尾空白），因此首尾修剪不会破坏字节稳定性；对外部文件的常见排版应贴合 SVG 语义。
- **修正**：`SvgParser` 对拼接后的文本载荷 `trim()`（内部空白原样保留，纯空白 → 空串）；新增 2 条回归测试（多行 pretty-print 读成 `imported`、save 回单行内联）。
- **验证**：`demo.svg`/`other.svg` 的字节级 round-trip 用例仍通过；`<text>开始</text>` 不变。

### 2.5 undo 跨 IO 边界的漏洞：`canvas` resize 曾被旧快照"偷偷还原"

- **现象**：命令用整文档快照实现 undo；`canvas` 改尺寸后仅加锁，但下一次编辑会解锁，此时继续 undo 到 resize **之前**的命令，会把画布尺寸一起还原（旧命令的 before 快照含旧尺寸）。
- **判断**：这违背需求 §4.3「文档类命令后 undo/redo 禁止」的意图（边界不可跨越），即使字面上"下一次编辑后解禁"已满足。
- **修正**：`canvas` **改尺寸**成功后调用 `history.clear()`（清空并加锁），与 `init/read` 一致；`save` 只加锁（文档未变，旧历史可继续安全撤销）；`canvas` 显示不加锁/不清空。
- **验证**：新增测试——resize 后裸 `undo` 报 `error: undo not allowed after io command`；再次编辑后第一次 undo 只撤销该编辑、第二次报 `nothing to undo` 且画布尺寸保持新值。

### 2.6 反馈文案的两次收紧

- `set` 撤销：属性原本不存在时旧实现打印 `updated: fill=""`，会让人误以为 fill 被设成空串；改为 `updated: fill removed`（快照本身正确恢复"未设置"状态）。
- `ungroup` 单子节点：初版恒定输出 `1 children`；改为与 `group` 一致的单复数规则（`1 child promoted`）。

### 2.7 `in` 子句歧义：`create text t 1 2 "in"` 不能被误判为挂载子句

- **现象**：`in <containerId>` 是可选尾缀，而 text 的第三个参数本身就是任意字符串，理论上可以被引号包裹成 `"in"`。
- **修正**：工厂用图形类的 `minimumArgumentCount` 判定——仅当 `args.length >= min + 2` 且倒数第二项恰为 `in` 时才切分；text 的 `min=3`，`create text t 1 2 "in"` 长度为 3，不会被误判。补了该用例的单元测试。
- **验证**：`test/domain/factory.test.ts` 覆盖 `in` 子句、误判、缺容器 id 三种情况。

### 2.8 自动补 id 与文件中显式 id 冲突的预先规避

- **现象**：需求要求缺 id 时按「标签名+序号」自动分配并警告；若文件前面有无 id 的 `<rect>`、后面有显式 `<rect id="rect1">`，边读边分配会撞 id 并报错。
- **修正**：`SvgParser` 先扫描文件中的显式 id，再按标签递增跳过已占用编号（无 id 的 rect 先拿到 `rect2` 而不是冲突），逐条产出 `assigned id … to unnamed <…>` 警告；`Editor` 统一加 `warning: ` 前缀后与 `read <file> (<n> elements)` 一起输出。
- **验证**：`test/io/svg-parser.test.ts` 含「无 id 在前、显式 id 在后」用例；`read examples/other.svg` 输出与需求 §6 一致（1 条 warning + 7 elements）。

### 2.9 无文档/参数错误的优先级对齐需求 §4.2

- **决定**：除 `init/read/help` 外所有命令先检查文档（`no document. use 'init' or 'read' first`）再做参数校验；`undo/redo` 先检查文档、再检查 IO 锁、最后检查空栈。这样无文档时的反馈稳定且与需求错误表一致。
- **验证**：`test/cli/dispatcher.test.ts` 覆盖「无文档 + 错误参数」组合；全链路测试覆盖 lock → empty 的顺序。

### 2.10 需求未定义处的显式决策（写入契约，避免"隐形行为"）

- `group` 新容器追加到**画布根**（需求未指明落点）；
- `save <file>` 不改变文档的记录路径（需求规定"无参数时保存到**读入时**的路径"，故 `read a.svg` → `save b.svg` → 裸 `save` 仍写 `a.svg`）；
- `save` 无路径时报 `no file path: use 'save <file.svg>'`；
- `scale/move` 对容器/叶子的成功文案、`front/back`、`ungroup` 文案需求未给样例，按契约统一（见 §5.1/§5.2 of 契约文档）；
- 非正数画布尺寸、非法数字等未在需求错误表列出的情况，统一走 `invalid number: …` / `invalid canvas size` 扩展错误。

---

## 3. 一致性自查

### 3.1 模块划分：实际目录 vs 架构方案

对照 §1.1 的模块表逐项核对：

| 方案模块 | 实际目录 | 是否一致 | 说明 |
|---|---|---|---|
| domain | `src/domain/` | ✅ | 14 个文件：Shape/Container/Canvas/Document/6 具体图形/ShapeFactory/NumberFormat/TextFormat/CommandError |
| commands | `src/commands/` | ✅ | EditCommand + 10 个命令类 + CommandHistory + DocumentHost |
| editor | `src/editor/` | ✅ | Editor + 冻结给外部使用的 EditorApi + EditorDependencies |
| io | `src/io/` | ✅ | XmlElement/XmlParser/SvgParser/SvgWriter/FileSystemGateway + 5 个端口/错误文件 |
| cli | `src/cli/` | ✅ | CommandLexer/CommandDispatcher/3 个 Formatter/Repl |
| 组合根 | `src/main.ts` | ✅ | 仅此文件 import io 实现 |

**不一致/偏差点（均已记入修订记录，无功能性偏差）**：

1. `src/editor/EditorApi.ts`、`EditorDependencies.ts` 是为了冻结跨模块契约而从 `Editor` 中拆出的接口文件（方案中"editor 模块"职责不变，属于实现细化）。
2. `src/domain/ShapeFactory.ts` 同时包含 `ShapeTypeCreator`/`ParsedShape` 两个接口与工厂类；"一类一文件"针对类，接口与主题类同文件（契约 §8 允许），未拆散。
3. 测试基建 `test/support/`、`test/cli/support/` 不是产品模块，属于共享测试夹具（内存 FileGateway、假 Editor、样例文档）。
4. 额外目录 `doc/diagrams/`（图源与 SVG）、`notes/`（QA 报告）、`examples/`（示例 SVG），均为交付/工程辅助，不属于运行时模块。

**修订记录（契约/实现同步）**：开发过程中对冻结契约做过以下有记录的修订：文本载荷首尾 trim（§5.4 read）、`canvas` 改尺寸清空历史（§4.5）、`set` 撤销未设置属性的文案（§5.2）、`ungroup` 单复数（§5.1）。修订均先更新 `doc/design-contracts.md` 再改实现与测试，git 历史中可见对应 fix 提交。

### 3.2 依赖方向：规则有没有被违反？

- **自动审计**：`test/integration/dependencies.test.ts` 扫描全部 `src/**/*.ts`（47 个文件、168 条 import），断言：domain 只依赖自身；commands 只依赖 domain；io 只依赖 domain 与 node 内置；editor 只依赖 domain/commands/io 端口（且 io 只允许 5 个端口/错误文件）；cli 只依赖 domain 与 `editor/EditorApi.ts`；仅 main.ts 可达全部模块；检查 `.ts` 后缀、无第三方依赖、无悬空 import、无循环依赖（层间与运行时文件间各查一次）。**结果：0 违规、0 悬空、0 环，测试通过。** 另由 `test/integration/conventions.test.ts` 审计范式红线（一类一文件、无自由函数、无 `any`/`@ts-ignore`/`console`、src 全部可从 `main.ts` 到达）。
- **抽查证据**（与 §1.3 表一致）：
  - `src/domain/Document.ts` → `./Canvas.ts`、`./CommandError.ts`（无外部模块）
  - `src/commands/GroupCommand.ts` → `../domain/*`、`./EditCommand.ts`
  - `src/editor/Editor.ts` → `../commands/*`、`../domain/*`、`../io/{FileAccessError,ParsedSvg,SvgParserPort,SvgWriterPort,FileGateway}`
  - `src/cli/CommandDispatcher.ts` → `../domain/{CommandError,Document,NumberFormat}`、`../editor/EditorApi`、`./*Formatter`
  - `src/main.ts` → `./cli/Repl`、`./domain/ShapeFactory`、`./editor/Editor`、`./io/*`
- **按名字分派**：全仓库仅 `src/cli/CommandDispatcher.ts`（命令名 → handler）与 `src/domain/ShapeFactory.ts`（类型名 → 图形类）两处，均已在 §1.1/§1.3 标注为待重构项（插件阶段/命令元数据阶段）。
- 结论：**方案中的依赖规则没有被违反**；发现并修复的 `canvas` 历史边界问题属于行为语义，不属于依赖方向。

---

## 4. 质量保证手段

### 4.1 静态质量

- `tsc --noEmit` 严格模式：`strict`、`noUncheckedIndexedAccess`、`noImplicitOverride`、`noFallthroughCasesInSwitch`、`verbatimModuleSyntax`、`isolatedModules`；源码与测试都在检查范围内。
- 仅开发依赖 `typescript` + `@types/node`，**运行时零第三方依赖**（只用 Node 内置 `node:readline`/`node:fs`/`node:path`）。
- 一类一文件（文件名 = 类名）；领域逻辑全部为方法（多态/封装），无贫血模型与游离函数；命令层/格式化层无按标签 `switch`。

### 4.2 自动化测试（`npm test`）

| 类别 | 位置 | 覆盖内容 |
|---|---|---|
| 领域单元测试 | `test/domain/` | 6 种图形的几何/位移/缩放/属性白名单/克隆；工厂参数校验、`in` 子句、插件注册 |
| 命令单元测试 | `test/commands/` | 10 条命令的成功/错误/undo/redo 文案；结构恢复（原父容器、原索引）；失败零副作用 |
| Editor 测试 | `test/editor/` | IO 命令、undo 锁/清空、read 警告输出、save 路径规则、文件错误翻译（内存 fake） |
| IO 测试 | `test/io/` | XML 解析（实体/注释/DTD/CDATA/非法输入）；SVG 读取（自动 id、未知元素、缺属性、viewBox）；写出字节级快照；round-trip；fs 网关 |
| CLI 测试 | `test/cli/` | 词法（引号/转义/注释/未闭合）、19 条命令分派与参数错误、tree/show/help 快照、REPL transcript（注入流） |
| 全链路测试 | `test/integration/` | 9 个文件 / 48 条：需求 §6/§6.1 transcript 逐行回放、§4.2 错误矩阵（每条恰好一次）、undo/redo 语义与 IO 锁、失败命令零副作用、save→read→save 字节稳定、`other.svg` 自动补 id、tree 子树、help 覆盖、依赖方向审计、范式红线审计（`conventions.test.ts`） |

运行结果（最终状态，由 QA 在源码冻结后复跑）：**`npm run typecheck` 0 错误；`npm test` 251/251 通过（36 个测试文件）**。

### 4.3 人工验收（按需求逐条走查）

1. **需求 §6 典型会话**：在真实 `npm run cli` 中逐条回放 `init/create/group/tree/move/undo/redo/set/delete/save/undo/read/tree`，成功/错误消息与文档一致（tree 列宽按 §1.1 的规则解释）。
2. **需求 §6.1 流程图**：`in` 子句自顶向下建树、`move node2` 容器位移（文字随行）、`undo`、`set text`、`save flowchart.svg (8 elements)` 全部一致；保存的 SVG 可被浏览器直接渲染。
3. **需求 §0.1 最小示例**：`init 400 200` + 四类图形 + `save` 的输出与文档示例**逐字节一致**（含根元素属性顺序、2 空格缩进、结尾换行）。
4. **外部文件读取**：`read examples/other.svg` → 1 条自动 id 警告 + `read examples/other.svg (7 elements)`；`save` 后再读回结构与属性一致；缺 id 元素的编号/警告、`viewBox` 回退画布尺寸均符合预期。
5. **错误路径**：逐个复现 §4.2 所有错误消息（id 冲突/不存在、容器错误、未知类型、非法缩放、文件读写失败、未初始化文档），并确认失败命令后 `tree`/`save` 状态未变。
6. **边界**：空文档 tree、空容器、中文/带空格/引号文本、空文本、浮点缩放（`0.1+0.2` 噪声收敛到 `0.3`）、嵌套 3 层容器、`front/back` 重排后 undo 恢复原序。

### 4.4 独立 QA 复核

开发完成后由独立 QA Agent（不参与实现）执行：按需求文档逐条建立 PASS/FAIL 检查表、独立编写 `test/integration/` 全链路测试与依赖审计、检查消息字符串/元素计数/错误优先级，并产出 [`notes/qa-report.md`](../notes/qa-report.md)（含证据与复现步骤）。

- **复核结论：PASS**。19 条命令、display 格式、§4.2 全部可达错误消息（各恰好一次）、undo/redo/IO 锁、IO round-trip/元素计数、依赖方向与范式红线全部通过；**未发现需要修改 `src/` 的功能性缺陷**。
- 11 条 Info 级观察（详见 QA 报告）：D1–D4 是**需求文档样例本身**的问题——§6/§6.1 的 tree 样例空格与契约 §5.4 的 max-label+2 规则不符（§6 根 `rect#bg` 样例 8 空格 vs 规则 5；§6.1 `rect#start` 样例 7 vs 规则 8；`line#arrow1` 样例 10 vs 规则 2），且 §6.1 样例漏写 `stroke=black`；实现按规则输出并有测试逐字断言。D5 是 `cannot ungroup composite shape` 在 Phase 1 不可达（`box` 属插件阶段）。D6–D11 是契约扩展/实现决策（redo 锁文案、canvas resize 清空历史、`help` 无需文档、group 落根、声明式几何 schema、addto 自身复用 descendant 文案），均已登记在本文/契约中。
- QA 的 48 条集成测试与实现方测试并行运行、不共享断言代码；此前 Lead 复核发现并由实现方修复的语义问题（`canvas` 历史边界、文本空白、`set` 撤销文案、`ungroup` 单复数）均已回归到 `test/integration/` 的覆盖中。

### 4.5 已知限制与阶段边界（诚实清单）

| 限制 | 原因 / 影响 | 处理 |
|---|---|---|
| `create box` 未实现 | 任务书 §4.4 明示属插件化阶段；本阶段内核不需要认识复合图形 | 报 `unknown shape type: box (is the plugin loaded?)`；插件阶段按 §1.4-1 扩展 |
| 读入/保存不保留 `transform` 属性 | 本阶段命令集合没有 transform 语义；`move/scale` 与 transform 叠加的坐标语义未定义，保留会造成"语义不完整"的假象 | 读取时忽略并在本文档显式声明；将来在 io 增加属性保真 + domain 值对象，命令接口不变 |
| 不支持 `<tspan>`、CSS 样式表、`polygon/path` 等元素 | 阶段边界只要求 6 种内核图形；未知元素报错（不静默丢数据） | 报 `unknown shape type: … (is the plugin loaded?)`；按 §1.4-4 扩展 |
| 几何尺寸不做正数校验（`width/r` 可为负） | 需求只要求 scale 因子正数；SVG 允许负坐标，命令未定义尺寸为负时的错误 | 保持未定义行为不额外发明错误；文档标注 |
| 整文档快照 undo 的 O(n) 成本 | 正确性优先的显式取舍（§1.2） | 变化点 §1.4-3，接口可平滑替换 |
| 自动补 id 的编号依赖文件内显式 id | 需求只规定"标签名+序号"；为避免冲突采用预扫描 | 警告逐条输出，编号可预期；测试覆盖 |
| `save` 不更新来源路径、`group` 新容器落根 | 需求未规定/按"读入时的路径"字面实现 | 契约中显式记录（§2.10） |
| `help` 在未 `init/read` 时也可用 | 需求 §4.2 的"未 read/init 就执行其他命令"主要约束依赖文档的命令；帮助不依赖文档状态 | 契约 §4.6 将 `help` 与 `init/read` 一起豁免；其余 16 条命令严格报 `no document.` |
| `redo` 的 IO 锁文案 `redo not allowed after io command` | 需求 §4.3 只举了 undo 的错误文案 | 契约扩展并统一对称处理（`undo/redo not allowed after io command`） |

### 4.6 如何复现验证

```bash
npm install            # 仅 typescript + @types/node（开发期）
npm run typecheck      # 全量类型检查
npm test               # 36 个测试文件 / 251 条（单元 + 全链路 + 依赖/范式审计）
npm run cli            # 交互式 REPL；对照需求 §6 逐条输入
npm run build && npm start   # 非 Node-24 环境的等价运行方式
```

复现需求 §6 会话（也可直接粘贴到 REPL）：

```text
init 800 600
create rect bg 0 0 800 600 #ffffff
create text title 20 40 "My Diagram"
create circle c1 100 100 20 red
create rect box 200 80 60 60 #3366ff
group markers c1 box
tree
move c1 30 0
undo
redo
save demo.svg
undo
read examples/other.svg
tree
```
