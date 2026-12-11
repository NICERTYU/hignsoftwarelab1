# Lab1 Phase 2 — 插件实践与插件式重构文档

**Git 仓库地址：<https://github.com/NICERTYU/hignsoftwarelab1>**（Phase 1 基线 tag `final`，Phase 2 最终提交 tag `p2`）

本文档完整记录 Lab1 Phase 2 的三大部分交付内容：
1. **第一部分（VSCode 插件实践）**：[`vscode-svg-extension/`](../vscode-svg-extension/) 的 SVG 文件 `[]` 标记、原生 Outline 大纲视图、职责/模式分析与 Phase 1 代码复用评估；
2. **第二部分（CLI 插件式重构）**：四大扩展点清单、双装配机制与配置契约、`dir` 适配器模式分析、Phase 1 → Phase 2 模块依赖对比图、4 条 ADR 与自动化代码指标；
3. **第三部分（DeepSeek Harness 插件）**：基于 Cordis 微内核的智能体安全护栏与检查点回滚插件 [`dsh-plugin/`](../dsh-plugin/)（`dsh-guard-checkpoint`）。

- 自动化代码指标（由 `scripts/generate-metrics.ts` 从 git 历史与 TS AST 生成）：[`../docs/metrics/metrics-report.md`](../docs/metrics/metrics-report.md)
- Phase 1 架构依赖图（重构前）：[`diagrams/module-dependencies.puml`](diagrams/module-dependencies.puml) / [`diagrams/module-dependencies.svg`](diagrams/module-dependencies.svg)
- Phase 2 架构依赖图（重构后）：[`diagrams/phase2-architecture.puml`](diagrams/phase2-architecture.puml) / [`diagrams/phase2-architecture.svg`](diagrams/phase2-architecture.svg)
- 双装配一致性纯命令脚本：[`transcript/cli-1.txt`](transcript/cli-1.txt)、[`transcript/cli-box.txt`](transcript/cli-box.txt)、[`transcript/cli-plugins.txt`](transcript/cli-plugins.txt)

---

## 1. 扩展点清单（CLI 微内核）

微内核在 `src/kernel/extensions/` 对外开放 4 个核心扩展点，内核仅依赖扩展点接口与注册表抽象，不依赖任何具体插件或宿主装配模块（由 `test/integration/dependencies.test.ts` 自动化审计）。

| 扩展点接口 | 职责 | 内核调用位置（文件名与函数名） | 已有的实现 | 禁用本阶段可选扩展时的行为 | 实现违反契约时框架如何报错 |
|---|---|---|---|---|---|
| `ShapeProvider`<br>(`src/kernel/extensions/ShapeProvider.ts`) | 定义一种图形类型的 CLI 创建、SVG 反序列化及可选 `data-kind` 映射 | `src/kernel/registry/ShapeFactory.ts`：`ShapeFactory.create()`、`ShapeFactory.createShape()`、`ShapeFactory.findForSvg()`<br>`src/kernel/io/SvgParser.ts`：`SvgParser.#parseElement()` | 内置：`@svgframe/builtin-shapes`（`RectProvider`、`CircleProvider`、`EllipseProvider`、`LineProvider`、`TextShapeProvider`、`GroupProvider`）<br>可选：`@svgframe/plugin-shape-box`（`BoxShapeProvider`） | 默认装配仅保留 Phase 1 的 6 种内置图形；执行 `create box ...` 报 `error: unknown shape type: box (is the plugin loaded?)`；读入带 `data-kind="box"` 的 `<g>` 按 `(g, undefined)` 降级为普通 `g` | `ShapeFactory.validateProvider()` 检查非空 `typeId`/`svgTag`、非负整数 `minimumArgumentCount`、可调用 `create`/`deserialize`，不满足抛 `PluginContractError` 并由 `PluginRegistrar` 全量回滚，输出 `error: plugin failed to activate: <name> (<reason>)`；重名或 SVG 映射冲突回滚并输出 `error: duplicate registration: shapes/<typeId>` |
| `Command`<br>(`src/kernel/extensions/Command.ts`) | 定义一条 CLI 命令的名称、语法、帮助文案、是否依赖文档及执行逻辑 | `src/kernel/cli/CommandDispatcher.ts`：`CommandDispatcher.dispatch()`<br>`src/kernel/cli/HelpFormatter.ts`：`HelpFormatter.format()` | 内置：`@svgframe/builtin-commands`（19 条 Phase 1 命令，`BuiltinCommand`）<br>可选：`@svgframe/plugin-command-stats`（`StatsCommand`）、`@svgframe/plugin-command-dir`（`DirCommand`） | 默认装配仅提供 Phase 1 的 19 条命令与原始 `help` 列表；执行 `stats` 或 `dir` 报 `error: unknown command: <name>` | `CommandRegistry.validateCommand()` 检查非空 `name`/`syntax`/`description` 与可调用 `execute`，违规抛 `PluginContractError` 并回滚（`error: plugin failed to activate: <name> (<reason>)`）；重名回滚并输出 `error: duplicate registration: commands/<name>` |
| `TreeDecorator`<br>(`src/kernel/extensions/TreeDecorator.ts`) | 为 `tree` 结构树渲染出的每一行（含根 `svg` 行与子树行）追加行尾标注标签 | `src/kernel/cli/TreeFormatter.ts`：`TreeFormatter.format()` → `TreeFormatter.#decorateLine()` | 可选：`@svgframe/plugin-shape-box`（`BoxTypeLabelDecorator`，输出 `(box)`，priority=10）、`@svgframe/plugin-tree-star`（`ModifiedStarDecorator`，输出 `*`，priority=100） | 注册表为空，不追加任何行尾标签，`tree` 输出与 Phase 1 基线**逐字节一致**（`--no-plugins` 对比 `git tag final` 的 `diff` 为空） | `TreeDecoratorRegistry.validateDecorator()` 检查非空 `name`、有限数 `priority` 与可调用 `decorate`，违规抛 `PluginContractError` 并回滚；重名回滚并输出 `error: duplicate registration: decorators/<name>` |
| `AttributeHandler`<br>(`src/kernel/extensions/AttributeHandler.ts`) | 为特定图形的某个属性定义领域语义（如 `box` 的 `fill` 传播与 `label` 改写） | `src/kernel/registry/AttributeHandlerRegistry.ts`：`AttributeHandlerRegistry.resolve()`<br>`src/kernel/commands/SetAttributeCommand.ts`：`SetAttributeCommand.apply()` | 可选：`@svgframe/plugin-shape-box`（`BoxFillAttributeHandler`、`BoxLabelAttributeHandler`） | `resolve()` 返回 `null`，完全回退至 Phase 1 的 `Shape.setAttribute()` 白名单校验；普通矩形允许 `fill`，未知属性报 `error: unknown attribute: <attr>` | `AttributeHandlerRegistry.validateHandler()` 检查非空 `name`、有限数 `priority`、可调用 `handles`/`apply`（及可选 `read`），违规抛 `PluginContractError` 并回滚；重名报 `error: duplicate registration: attributes/<name>`；运行期同最高优先级多命中报 `error: conflicting attribute handlers for "<attr>" on <label>: ...`；运行期抛错自动回滚整个 Memento 快照且**绝不转入**默认属性处理 |

> **禁用全部可选插件的验证**：通过 `node src/main.ts --no-plugins`（仅注册 `BuiltinAssembly`）运行 `doc/transcript/cli-1.txt`，与 `git archive final` 检出的 Phase 1 最终版逐字节 `diff` 结果完全为空。

---

## 2. 两种装配方式、配置格式与加载契约

### 2.1 共用注册路径（A/B 行为完全一致）

方式 A（代码装配）与方式 B（配置装配）在最外层仅区分「谁实例化插件」与「如何决定装入集合」，二者全部经过同一个 `src/host/PluginRegistrar.ts`（`PluginRegistrar.registerPlugin()`）完成暂存激活、契约校验、重复名拦截、`contributes` 声明核验与原子提交/回滚，确保装入后行为与输出逐字节一致。

- **方式 A（改代码装配）**：位于组合根 [`src/host/CodeAssembly.ts`](../src/host/CodeAssembly.ts)，显式导入插件类并通过 `PluginRegistrar` 激活。启动方式：`npm run cli`（或 `node src/main.ts`）。新增插件仅新增插件包并修改 `CodeAssembly.ts` 一个文件。
- **方式 B（改配置装配）**：位于 [`src/host/PluginLoader.ts`](../src/host/PluginLoader.ts)，不修改既有运行源码，通过 `--config <path>` 读取仓库根的 [`plugins.config.json`](../plugins.config.json) 动态解析并 `import()` 加载。启动方式：`node src/main.ts --config plugins.config.json`。
- **基线兼容模式**：`node src/main.ts --no-plugins` 仅装配 `BuiltinAssembly`（内置 6 图形 + 19 命令），用于对照 `final` 验收兼容性。

### 2.2 `plugins.config.json` 与 `package.json` `contributes` 格式

仓库根 [`plugins.config.json`](../plugins.config.json)：

```json
{
  "plugins": [
    { "module": "./plugins/command-stats" },
    { "module": "./plugins/command-dir" },
    { "module": "@svgframe/plugin-shape-box" },
    { "module": "./plugins/tree-star" }
  ]
}
```

- **解析规则**：按 `plugins` 数组顺序加载；`enabled: false` 完全跳过；以 `./`、`../` 或绝对路径开头的 `module` 以**配置文件所在目录**为基准解析；包名（如 `@svgframe/plugin-shape-box`）通过 Node 标准模块解析（`createRequire(configDir).resolve(...)` + npm workspaces）解析。
- **`options` 传递机制**：配置项中的 `options` 对象校验为普通对象后，由 `PluginLoader` 原样透传至 `PluginRegistrar.registerPlugin(plugin, manifest, entry.options)` → `plugin.activate(context, options)`（例如 `BoxShapePlugin` 读取 `options.fill` 作为默认矩形填充色，`DirCommandPlugin` 支持通过 `options.directoryReader` / `options.cwd` 注入目录读取器）。
- **插件清单（`package.json` `contributes`）**：每个插件在自己的 `package.json` 中使用 `shapes`、`commands`、`decorators`、`attributes` 四个列表声明注册名集合（缺省为空），例如 `plugins/shape-box/package.json`：

```json
{
  "name": "@svgframe/plugin-shape-box",
  "contributes": {
    "shapes": ["box"],
    "attributes": ["box-fill", "box-label"],
    "decorators": ["box-type-label"]
  }
}
```

### 2.3 加载失败处理与零硬编码核验

`PluginLoader` 属于装配处（`src/host/`），严禁硬编码具体插件名、导入路径或 `switch` 分支（已由 `test/integration/dependencies.test.ts` 自动检查）。六类异常输出均以 `error:` 开头并允许主程序继续启动：

| 失败情形 | 输出格式 | 后续行为 |
|---|---|---|
| 配置文件语法/结构非法或不可读 | `error: invalid plugin config` | 以默认内置能力启动 |
| 顶层模块找不到 | `error: plugin not found: <module>` | 跳过当前项继续加载后续插件 |
| 模块缺少默认导出 | `error: plugin has no default export: <module>` | 跳过当前项继续加载后续插件 |
| `contributes` 与实际注册不一致 | `error: plugin manifest mismatch: <name> (declared: …, registered: …)` | 撤销该插件全部暂存注册并继续 |
| `activate` 抛错或模块求值/子依赖失败 | `error: plugin failed to activate: <name> (<reason>)` | 撤销该插件全部暂存注册并继续（绝不误报为顶层模块找不到） |
| 同类注册名重复 | `error: duplicate registration: <category>/<name>` | 撤销当前插件全部暂存注册，保留先前成功插件并继续 |

### 2.4 零侵入 `git diff` 实测证据（过程提交）

| 提交 | 说明 | 零侵入核验命令结果 |
|---|---|---|
| `4356d8e` | `stats` 插件（方式 B） | `git diff 4356d8e^ 4356d8e -- src/kernel src/host plugins ':(exclude)plugins/command-stats'` → **空** |
| `1a1ae49` | `dir` 插件（方式 B） | `git diff 1a1ae49^ 1a1ae49 -- src/kernel src/host plugins ':(exclude)plugins/command-dir'` → **空** |
| `21eaceb` | `stats` + `dir`（方式 A） | 仅改 `src/host/CodeAssembly.ts`（+ 测试）；内核、加载器与插件差异为 **空** |
| `6e129f8` | `box` 插件（方式 B） | `git diff 6e129f8^ 6e129f8 -- src/kernel src/host plugins ':(exclude)plugins/shape-box'` → **空** |
| `b8b48a0` | `box` 插件（方式 A） | 仅改 `src/host/CodeAssembly.ts`（+ 测试）；内核、加载器与插件差异为 **空** |
| `b0e6d34` | `tree-star` 插件（方式 B） | `git diff b0e6d34^ b0e6d34 -- src/kernel src/host plugins ':(exclude)plugins/tree-star'` → **空** |
| `bfdf5c7` | `tree-star` 插件（方式 A） | 仅改 `src/host/CodeAssembly.ts`（+ 测试）；内核（含 `TreeFormatter.ts`）、加载器与插件差异为 **空** |

---

## 3. 重构前后模块依赖对比（Phase 1 → Phase 2）

### 3.1 Phase 1（重构前：`final`）

Phase 1 采用六层单向架构，但具体图形（`Rect`…`Group`）内嵌在 `src/domain/`、`GroupCommand` 直接 `new Group()`、`SvgParser` 硬编码 6 种标签的几何属性表、`CommandDispatcher` 硬编码 19 条命令的 `Map`、`HelpFormatter` 硬编码静态帮助表：

![Phase 1 模块依赖图](diagrams/module-dependencies.svg)

### 3.2 Phase 2（重构后：`p2`）

Phase 2 将系统收敛为「**稳定微内核 (`src/kernel/`) + 装配处 (`src/host/` + `src/main.ts`) + 独立插件层 (`plugins/*`)**」三层结构，引入**依赖倒置（DIP）**：内核仅定义 4 大扩展点接口与领域抽象，全部内置/可选插件向内实现扩展点接口，插件之间零耦合。

- PlantUML 源文件：[`diagrams/phase2-architecture.puml`](diagrams/phase2-architecture.puml)

![Phase 2 模块依赖图](diagrams/phase2-architecture.svg)

### 3.3 代码规模与圈复杂度变化（脚本自动生成摘要）

完整明细由 `npm run metrics`（[`scripts/generate-metrics.ts`](../scripts/generate-metrics.ts)）从 `final` 与当前版本自动统计，见 [`docs/metrics/metrics-report.md`](../docs/metrics/metrics-report.md)：

| CLI 类别 | 文件数（`final` → 当前） | 总行数（增量） | 有效代码行（增量） | 圈复杂度总和（增量） |
|---|---:|---:|---:|---:|
| 内核（Kernel） | 46 → 55 | 3560 → 3164 (**-396**) | 2669 → 2471 (**-198**) | 638 → 615 (**-23**) |
| 装配处（Assembly/Host） | 1 → 7 | 19 → 773 (+754) | 12 → 653 (+641) | 1 → 156 (+155) |
| 插件（Plugins） | 0 → 36 | 0 → 1999 (+1999) | 0 → 1660 (+1660) | 0 → 324 (+324) |
| **CLI 合计** | **47 → 98** | **3579 → 5936 (+2357)** | **2681 → 4784 (+2103)** | **639 → 1095 (+456)** |

> 关键观察：内核有效代码行减少 **198 行**、圈复杂度下降 **23**，却同时支撑了 4 个开放扩展点；所有新增业务复杂度被隔离在各自独立的插件包与装配处中。VSCode 扩展（6 文件 / 455 行 / CC 95）与 DSH 插件（5 文件 / 573 行 / CC 90）独立列出，不混入 CLI 增量。

---

## 4. `dir` 命令与适配器模式（Adapter Pattern）

`plugins/command-dir/` 严格采用**对象适配器模式**隔离命令行业务逻辑与操作系统文件系统接口：

| 适配器模式角色 | 对应接口 / 类 | 文件路径 | 职责 |
|---|---|---|---|
| **Target（目标接口）** | `DirectoryReader` | `plugins/command-dir/src/DirectoryReader.ts` | 定义命令所需的纯领域接口：`getWorkingDirectory(): string` 与 `listEntries(dirPath: string): readonly DirectoryEntry[]`（返回归一化的 `dir` / `file` / `symlink` / `other` 项） |
| **Adaptee（被适配者）** | Node.js `node:fs` (`readdirSync` / `Dirent`) 与 `process.cwd()` | Node 运行时内置模块 | 底层 OS 文件系统 API，直接暴露 `fs.Dirent` 方法与系统级 `ErrnoException` |
| **Adapter（适配器）** | `NodeFsDirectoryAdapter` | `plugins/command-dir/src/NodeFsDirectoryAdapter.ts` | 实现 `DirectoryReader`，调用 `readdirSync(dirPath, { withFileTypes: true })` 将 `Dirent` 转为 `DirectoryEntry[]`，并将任意 FS 异常翻译为领域错误 `DirectoryReadError(path)` |
| **Client（客户端）** | `DirCommand` | `plugins/command-dir/src/DirCommand.ts` | 实现 `Command` 扩展点，仅依赖 `DirectoryReader` 接口；负责过滤 `.`/`..`、分组稳定排序、格式化输出与无文档执行 |

- **特殊条目（符号链接等）约定**：`NodeFsDirectoryAdapter` 使用 `readdirSync(..., { withFileTypes: true })` 识别条目本身类型而不递归或跟随符号链接目标；符号链接输出 `[LINK]  <name>`，其余特殊设备/管道等输出 `[OTHER]  <name>`，分组顺序固定为 `[DIR]` → `[FILE]` → `[LINK]` → `[OTHER]`，每组内按确定性 UTF-16 码点升序排列，确保跨平台与跨 locale 输出稳定。
- **格式对齐说明**：严格遵循任务书 §2.2 正文规定「目录和普通文件分别使用 `[DIR]`、`[FILE]` 标记，标记后用两个空格连接名称」（输出 `[DIR]  docs` 与 `[FILE]  demo.svg`；注：任务书 §2.2 示意代码块中 `[FILE] demo.svg` 为手工按列对齐而少敲 1 个空格，实现以正文规范为准并在测试中显式锁定）。

---

## 5. 架构决策记录（ADR）

### ADR-001：属性扩展点 `AttributeHandler` 契约、多命中冲突规则与事务回滚

- **背景**：任务书初始 `AttributeHandler` 接口仅包含 `handles(shapeId, attr)` 与 `apply(shapeId, attr, value)`，未明确处理器如何通过公开 API 访问/修改目标图形及其子部件、多处理器冲突如何裁决，以及多子部件修改如何保证原子 undo/redo 与失败回滚。
- **决策**：
  1. **完善接口签名**（`src/kernel/extensions/AttributeHandler.ts`）：要求每个处理器提供稳定注册名 `name` 与可选数值权重 `priority`（默认 `0`）；方法签名扩展为 `handles(shape: Shape, attr: string, document: Document): boolean`（纯谓词，禁止修改文档）、`apply(shape: Shape, attr: string, value: string, document: Document): AttributeApplyResult | void` 与可选纯读取 `read?(shape, attr, document)`。处理器通过领域对象公开方法（如 `BoxShape.setBoxFill()` / `setBoxLabel()`）修改子部件，保持内部字段私有封装。
  2. **多命中冲突规则**：`AttributeHandlerRegistry.resolve()` 筛选全部返回 `true` 的处理器；0 个命中返回 `null` 回退 Phase 1 默认属性白名单；1 个命中直接执行；多个命中时选择**唯一最高 `priority`** 的处理器执行，若存在多个处理器并列最高优先级则**明确报错拒绝**（`error: conflicting attribute handlers for "<attr>" on <label>: ...`），杜绝隐式覆盖。
  3. **单次 `set` 原子 undo 与部分修改回滚**：`SetAttributeCommand` 继承自 `EditCommand`（Memento 整文档快照）。`execute()` 在进入 `apply()` 前克隆 `before` 快照；一旦有 `AttributeHandler` 命中，`SetAttributeCommand` 只执行该处理器并直接返回，**绝不落入**默认 `shape.setAttribute` 分支。若处理器在修改部分子部件后抛错，`EditCommand.execute()` 的 `catch` 立即执行 `host.setDocument(before)` 恢复文档，并将错误向上抛出，阻止 `CommandHistory` 入栈、清空 redo 或解锁，保证文档与 undo/redo 历史零污染。
- **代价与取舍**：整文档快照在万级元素文档下有 O(n) 克隆开销，但换取了任意插件多子部件修改的绝对原子性与回滚正确性，且 `EditCommand` 协议支持未来平滑替换为子树 Memento。
- **验证**：`test/plugins/extension-points.test.ts`、`test/plugins/shape-box.test.ts`。

### ADR-002：`box` 复合图形的读回降级策略与不变量保护

- **背景**：`box` 序列化为 `<g id="n1" data-kind="box">`，包含 `<id>-rect` 与 `<id>-label` 两个必需子部件。需确定未装插件读回、已装插件但文件残缺/类型错读回，以及普通编辑命令破坏内部子部件时的处理策略。
- **决策**：
  1. **未装插件读回降级**：`ShapeFactory.findForSvg(svgTag, dataKind)` 先精确匹配 `(svgTag, dataKind)`，未命中时自动回退匹配 `(svgTag, undefined)`。因此未加载 `@svgframe/plugin-shape-box` 时，`<g data-kind="box">` 自动由 `GroupProvider` 读回为普通 `g`（保留全部子元素不丢数据）。
  2. **已装插件但 `box` 结构不完整 → 严格拒绝整个读入**：`BoxShapeProvider.deserialize()` 校验子元素中必须存在 `<id>-rect`（且 `typeName === 'rect'`）与 `<id>-label`（且 `typeName === 'text'`）；缺失或类型不符时抛出 `CommandError('invalid svg: invalid box "<id>": ...')`，拒绝整个 `read` 并保留原文档与原历史，**绝不生成残缺 `BoxShape`**。重复 ID 由 `SvgParser.collectExplicitIds()` 预扫描阶段直接拒绝。选择严格拒绝而非警告降级，与 Phase 1 严格读取（不静默篡改语义）的原则一致。
  3. **不变量保护（多态钩子）**：内核 `Container` 提供两个通用钩子（零 `box` 感知）：`canUngroup()`（`BoxShape` 覆写为 `false`，使 `UngroupCommand` 报 `cannot ungroup composite shape: <id>`）与 `validateChildRemoval(child)`（`BoxShape` 拒绝将 `<id>-rect` / `<id>-label` 从其父容器摘除）。`Document.detach()` 在摘除前调用 `parent.validateChildRemoval(shape)`，自动拦截 `delete`、跨容器 `addto` 和 `group` 拆走必要子部件；而 `front`/`back` 与同容器 `addto` 走 `Document.reorder()` 仅调整同级次序，不受误伤；删除或移动整个 `box` 容器照常允许。
- **验证**：`test/plugins/shape-box.test.ts`。

### ADR-003：`modified-star` 的 dirty 语义、祖先传播策略与多标签拼接顺序

- **背景**：任务书 §5 要求在 ADR 中明确三项取舍：dirty 判定语义、祖先传播策略以及多个 `TreeDecorator` 在同一行的拼接顺序，同时禁止使用模块级可变状态。
- **决策**：
  1. **dirty 判定语义 → 内容基线对比（`undo` 回到保存点后 `*` 自动消失）**：`ModifiedStarDecorator` 在实例私有字段 `#baseline` 中记录最近一次 `read`/`save`（以及 `init` 空画布）时的画布尺寸与每个节点的内容指纹（父标签、类型/kind、额外 SVG 属性、几何/表现属性、文本与直接子节点 ID 序列）。新建节点因不在基线中**立即标记 `*`**；`save` 刷新基线并清空所有 `*`；`edit`/`undo`/`redo`/`canvas` 触发与基线的重新比对，因此 `undo` 回到保存点状态时 `*` 自动消失，`redo` 时再次出现。
  2. **祖先传播策略 → 仅传播至根 `svg` 行，中间未改容器不标冗余 `*`**：只要画布或任意节点相对基线有增删改，根行 `svg (WxH)` 标记 `*` 以提示文档有未保存改动；中间容器（如 `g#flowchart`、`g#n1`）仅在自身属性或直接子节点列表变动时才标 `*`，修改内部叶子属性（如 `set n1 fill #f5a623`）不会给 `g#flowchart` 和 `g#n1` 叠加多余 `*`，精准聚焦真正发生变化的节点，并与任务书 §5 树形示例完全一致。
  3. **多标签拼接顺序 → `priority` 升序 + 注册顺序打破平局**：`TreeDecoratorRegistry.list()` 按 `priority`（默认 `50`）升序排列，同优先级按注册顺序排列；`TreeFormatter.#decorateLine()` 收集非空标签以单个空格拼接在行尾。结构类型标注 `(box)` 设 `priority = 10`，瞬态状态标注 `modified-star` 设 `priority = 100`，从而无论插件加载顺序如何，同一行始终稳定输出 `g#n1 (box) *`。
- **验证**：`test/plugins/tree-star.test.ts`（覆盖状态机全分支、双实例状态隔离、与 `(box)` 双向加载顺序并存）。

### ADR-004：配置清单 `contributes` 校验时机与事务化加载回滚

- **背景**：A/B 两种装配方式必须共用同一套注册校验路径，且重复注册、`contributes` 不一致或 `activate()` 中途抛错都不能留下半注册脏状态。
- **决策**：
  1. **暂存事务提交（Staged Activation）**：`PluginRegistrar.registerPlugin()` 为每个插件创建独立的暂存缓冲区与暂存 `PluginContext`；插件 `activate()` 期间所有注册调用仅写入暂存区，同时实时校验扩展契约与跨插件/插件内重名（`duplicate registration`）。
  2. **激活后全量比对 `contributes`**：`activate()` 正常返回后，将 `package.json` 声明的 4 类（`shapes`/`commands`/`decorators`/`attributes`）集合与暂存区实际注册集合逐类比对；任何差异均直接丢弃整个暂存区并输出 `error: plugin manifest mismatch: <name> (declared: …, registered: …)`。仅当激活、契约、重名、清单全部通过时才原子写入 `KernelRegistries` 并订阅 `DocumentEventBus`。
  3. **模块不存在 vs 模块求值/子依赖失败区分**：`PluginLoader` 将「顶层路径/包解析存在性检查」与「`await import(fileUrl)` 动态求值」分为两阶段。仅当第一阶段确认顶层模块文件不存在时输出 `error: plugin not found: <module>`；文件存在但在第二阶段因语法错、顶层抛错或内部缺失子依赖导致 `import()` 失败时，统一输出 `error: plugin failed to activate: <name> (<reason>)`，避免误报。
- **验证**：`test/plugins/plugin-loader.test.ts`。

---

## 6. 第一部分（A.3）：VSCode 扩展分析、复用评估与运行说明

扩展源码位于 [`vscode-svg-extension/`](../vscode-svg-extension/)，示例工作区位于 [`vscode-svg-extension/examples/`](../vscode-svg-extension/examples/)（含嵌套分组与无 `id` 元素的 `flowchart.svg`、普通文本 `notes.txt`、以及同名目录 `folder.svg/inner.svg`）。

### 6.1 VSCode 与插件的职责及注册/调用流程

```text
VSCode Host (控制反转宿主)                          svg-outline-badge 插件
────────────────────────────                       ──────────────────────────
1. 读取 package.json (activationEvents)
2. 触发 onStartupFinished / onLanguage:xml  ──▶    3. activate(context)
                                                      ├─ new SvgFileDecorationProvider()
                                                      ├─ new SvgDocumentSymbolProvider()
                                                      └─ register* 并加入 context.subscriptions
4. Explorer 渲染文件节点时按需回调           ──▶    5. provideFileDecoration(uri)
   ◀── 返回 FileDecoration('[]') / undefined          └─ fs.stat 排除目录 + SvgBadgeMatcher
6. 打开/编辑 *.svg 文件时自动回调            ──▶    7. provideDocumentSymbols(document)
   ◀── 返回 DocumentSymbol[] (Range + 层级)           └─ SvgOutlineParser.parseSafe(text)
8. 扩展停用/关闭窗口时自动回收               ──▶    9. 遍历 context.subscriptions 执行 dispose()
```

- **VSCode 职责**：扩展生命周期管理（延迟激活与卸载回收）、Explorer 树视图渲染、Outline 树视图渲染/排序/点击跳转、编辑器文本变更防抖与重新拉取符号。
- **插件职责**：通过 `activate(context)` 向宿主注册点声明能力实现；按需响应 `provideFileDecoration`（只返回只读装饰元数据，绝不改写文件名与内容）与 `provideDocumentSymbols`（解析文本返回带源码偏移的符号树，并在 XML 不完整时安全降级为 `[]`）。

### 6.2 文件装饰与经典 Decorator / Adapter 模式的对应关系和差异

- **与经典 GoF Decorator 模式的对比**：
  - *相似点*：二者都在不修改被装饰对象本身（文件名与文件内容不变）的前提下，动态为其附加额外表现职责（Explorer 右侧的 `[]` 标记）。
  - *关键差异*：经典 GoF Decorator 要求装饰者与被装饰者实现**同一个抽象接口**并通过对象组合层层包裹（`Decorator implements Component` 持有 `Component` 引用）；而 VSCode 的 `FileDecorationProvider` **并不包裹**文件树节点对象，也不与树节点共享接口。它采用的是**宿主拉取式扩展点 / 策略提供者（Provider / Pull-based Metadata Decorator）**：VSCode 渲染管线将 `vscode.Uri` 传入各已注册的 Provider，取回轻量不可变值对象 `FileDecoration(badge, tooltip)`，再由宿主统一合成到 Explorer UI。这样多个插件可以同时装饰同一文件而无需彼此嵌套耦合。
- **与经典 GoF Adapter 模式的对应**：
  - `SvgDocumentSymbolProvider` 是典型的**对象适配器**：目标接口（Target）为 `vscode.DocumentSymbolProvider`（要求返回 `vscode.DocumentSymbol` 与 `vscode.Range`）；被适配者（Adaptee）为与 VSCode 完全解耦的纯 TypeScript `SvgOutlineParser`（返回 UTF-16 字符偏移的 `SvgOutlineNode` 树）。通过适配器隔离 VSCode 运行时，核心解析逻辑得以在无 VSCode 宿主的纯 Node 环境下独立单测。
  - `SvgFileDecorationProvider` 同样将 `vscode.workspace.fs.stat` 与 `vscode.FileDecoration` 适配到纯判定类 `SvgBadgeMatcher.shouldDecorate(path, isRegularFile)`。

### 6.3 Phase 1 解析、模型与遍历代码的复用性评估

| Phase 1 模块 | 复用性结论 | 具体原因分析 |
|---|---|---|
| `XmlParser` / `XmlElement` | **思路可复用，源码无法原样直接复用** | Phase 1 的递归下降 XML 状态机（跳过 PI/注释/DOCTYPE/CDATA、属性引号与标签匹配校验）结构清晰，但存在三处阻碍直接复用：① `XmlElement` 未记录源码 UTF-16 偏移范围（`startOffset`/`endOffset`/`selectionStartOffset`/`selectionEndOffset`），无法构造 VSCode 点击定位所需的 `vscode.Range`；② Phase 1 在入口直接 `xml.slice(1)` 切掉 UTF-8 BOM，会导致全部源码偏移错位 1 字符（`SvgOutlineParser` 改为跳过游标而不切片）；③ Phase 1 `XmlParser` 依赖 CLI 的 `CommandError`。因此扩展中提炼了带精确偏移追踪与 `parseSafe()` 容错包装的 `SvgOutlineParser`。 |
| `SvgParser` / `Document` / `Shape` 层次 | **不可复用** | ① `SvgParser` 面向受限 CLI 编辑器，只接受注册表内的图形并拒绝标准 SVG 常见元素（如 `<path>`、`<defs>`、`<polygon>`、`<style>`），而 IDE 大纲必须无损展示任意合法 SVG 标签；② `SvgParser` 会为无 `id` 元素自动分配伪 `id`（如 `rect1`），违背 A.2「无 `id` 仅显示标签名」的要求；③ `Document`/`Shape` 面向几何变换，不包含源码位置信息。 |
| `TreeFormatter` 遍历逻辑 | **DFS 骨架思路同构，代码不直接复用** | 两者均为前序深度优先遍历构建层级结构，但输出载体完全不同（CLI 输出带缩进对齐的文本行，VSCode 输出带嵌套 `children` 与 `Range` 的 `vscode.DocumentSymbol[]` 对象树）。 |

### 6.4 安装、编译、测试与实机运行演示

完整的第一部分独立报告见 [`../docs/part1-vscode-extension.md`](../docs/part1-vscode-extension.md)，扩展启动说明见 [`vscode-svg-extension/README.md`](../vscode-svg-extension/README.md)。

```bash
cd vscode-svg-extension
npm install
npm run typecheck && npm run build && npm test   # 6/6 单元测试通过（嵌套分组、无id、编辑更新、不完整XML、BOM、目录排除）
npx @vscode/vsce package --allow-missing-repository --no-dependencies
code --install-extension svg-outline-badge-0.1.0.vsix --force
code ../example
```

**实机运行截图（已安装 `lab1-phase2.svg-outline-badge` 并打开 [`example/`](../example/) 验证）**：

![A.1 Explorer 中 .svg 文件显示 [] 标记](../docs/images/vscode-svg-badge.png)

*图 6.1（A.1 文件标记）：`flowchart.svg`、`simple.svg`、`dir-named.svg/inside.svg` 右侧显示 `[]`；普通文本 `notes.txt` 与同名目录 `dir-named.svg` 不加标记。*

![A.2 SVG 原生大纲与点击定位源码](../docs/images/vscode-svg-outline.png)

*图 6.2（A.2 大纲与源码定位）：`simple.svg` 在大纲视图呈现嵌套层级 `svg` → `rect#bg`、`g#card`（`rect#frame`、`text`）；选中无 `id` 的 `text` 节点后右侧精准高亮定位到第 5 行源码。*

![A.2 编辑实时更新：删除 id 刷新为 ellipse](../docs/images/vscode-svg-outline-edit-before.png)

![A.2 编辑实时更新：添加 id 刷新为 ellipse#badge-dot](../docs/images/vscode-svg-outline-edit-after.png)

*图 6.3–6.4（A.2 编辑实时更新）：在 `inside.svg` 中删除/补回第 3 行 `<ellipse>` 的 `id="badge-dot"` 属性时，大纲节点在 `ellipse` 与 `ellipse#badge-dot` 之间即时刷新。*

> **实机调试经验记录**：若本机已安装接管 `.svg` 的自定义 Webview 预览插件（如 `cweijan.vscode-office` 的 Office Viewer），VSCode 会将 `.svg` 作为 Webview 而非 `TextDocument` 打开，导致原生大纲不调用 `DocumentSymbolProvider`。在 [`example/.vscode/settings.json`](../example/.vscode/settings.json) 配置 `"workbench.editorAssociations": { "*.svg": "default" }` 后即可默认以原生文本编辑器打开并正常呈现大纲。

---

## 7. 第三部分：DeepSeek Harness (`dsh`) 插件 — `dsh-guard-checkpoint`

针对 DeepSeek Harness（基于 **Cordis** 微内核的「一切皆插件」Agent 平台），结合日常使用自主编程智能体的痛点，设计并实现了独立开源结构的插件 [`dsh-plugin/`](../dsh-plugin/)（`dsh-guard-checkpoint`）：

- **解决痛点**：① 自主 Agent 执行 Shell 命令或写文件时可能触发不可逆破坏（`rm -rf /`、`git push --force`、误改 `.env`/私钥）；② 多轮连续改代码走偏后难以像编辑器一样一键回到前几步。
- **对 DSH Cordis 微内核能力的完整运用**：
  - `apply(ctx, config)` + `ctx.effect(...)`：全部注册纳入可逆副作用，热卸载/停用插件时自动清理，零状态泄漏；
  - `ctx.tools.guard(...)`（`GuardPolicyEngine`）：前置策略拦截危险命令与敏感路径写入，支持 `allow` / `confirm` / `deny` 三态决策与审计记录；
  - `ctx.on('tools/pre-execute', ...)` + `CheckpointStore`（Memento 模式）：文件变更工具执行前自动捕获旧内容（含“原本不存在”标记）；
  - `ctx.tools.register(...)`：向智能体暴露 `checkpoint_create`、`checkpoint_list`、`checkpoint_diff`、`checkpoint_rollback` 四个工具，支持任意回退并自动清理检查点之后新建的文件；
  - 遵循 DSH 插件打包规范（`package.json` 含 `dsh.bundle.patch`、`cordis.patch.yml` 与 `dsh-plugin` 关键词），可直接发布至 GitHub `dsh-plugin` 生态。
- **验证**：`npm --prefix dsh-plugin test`（4/4 通过，覆盖策略拦截/放行/确认、自动快照与多步原子回滚、Cordis `ctx.effect` 卸载清理）。

---

## 8. AI 协作检查与修正记录

以下记录开发过程中对 AI 初始方案的实际核查、发现的边界问题及修正验证：

1. **`Document.detach` 保护子部件与 `front`/`back` 重排冲突**：
   - *初版隐患*：最初考虑在 `Document.detach()` 中校验 `parent.validateChildRemoval(child)` 来保护 `box` 的必要子部件；核查 `BringToFrontCommand` / `SendToBackCommand` / 同容器 `AddToCommand` 源码后发现它们内部原本是先 `detach` 再 `attach`，会误伤合法的同级 z-order 重排。
   - *修正*：在 `Container` 新增 `moveChildToIndex()`、`Document` 新增 `reorder()`，让 `front`/`back` 与同父容器 `addto` 走 `reorder()`，而跨容器/删除操作走 `detach()` 触发 `validateChildRemoval()`。测试覆盖 `delete`/`addto`/`group` 拆子部件拦截及 `front`/`back` 正常重排。
2. **`SvgOutlineParser` 的 UTF-8 BOM 源码偏移错位**：
   - *初版隐患*：若沿用 Phase 1 `XmlParser` 的 `xml.slice(1)` 去 BOM 做法，带 BOM 文件传给 VSCode `document.positionAt(offset)` 时全部位置都会左偏 1 字符。
   - *修正*：改为初始化解析游标 `index = xml.charCodeAt(0) === 0xfeff ? 1 : 0` 而不切片原字符串，单元测试用 `\uFEFF` 样本断言 `xml.slice(selectionStartOffset, selectionEndOffset) === 'svg:svg'` 通过。
3. **`dir` 真实磁盘双装配对比时 `save` 污染工作目录**：
   - *实测发现*：执行真实 CLI 子进程对比 `cli-plugins.txt` 时，方式 A 先在工作目录里执行 `save flow-plugins.svg` 写入了新文件，导致紧接着运行的方式 B 首次 `dir` 多出 `[FILE]  flow-plugins.svg` 而触发 `diff` 差异。
   - *修正*：按任务书 §6「验证 `dir` 时保持工作目录内容不变，输出写到目录之外」将 `cli-plugins.txt` 的保存目标改为 `../out/flow-plugins.svg`，随后三条 transcript 在真实 CLI 子进程下双装配 `diff` 全部为空。
4. **`PluginLoader` 区分“顶层模块缺失”与“模块存在但子依赖/求值失败”**：
   - *初版隐患*：若直接 `await import(specifier)` 并在 `catch` 中根据 `ERR_MODULE_NOT_FOUND` 统一判为 `plugin not found`，当插件文件存在但其内部 `import './missing-sub.ts'` 失败时会被误报。
   - *修正*：拆分两阶段——先同步解析并验证顶层入口文件在磁盘存在（不存在才报 `plugin not found`），再 `import(pathToFileURL(entryPath).href)`，使后续任意求值/子依赖失败准确报为 `plugin failed to activate`，并编写专门回归测试 `test/plugins/plugin-loader.test.ts` 验证。

---

## 9. 复现与全量验收命令

```bash
# 1. 全量类型检查与构建
npm run typecheck
npm run build

# 2. 运行全部 CLI 单元/插件/双装配/依赖与范式审计测试（281/281）
npm test

# 3. 运行 VSCode 扩展编译与测试（6/6）
npm --prefix vscode-svg-extension run typecheck
npm --prefix vscode-svg-extension run build
npm --prefix vscode-svg-extension test

# 4. 运行 DeepSeek Harness 插件测试（4/4）
npm --prefix dsh-plugin test

# 5. 重新生成代码指标报告（final vs 当前）
npm run metrics

# 6. 验证方式 A 与方式 B 双装配逐字节一致（以 cli-plugins.txt 为例）
mkdir -p test/.tmp/demo/workdir/docs test/.tmp/demo/workdir/plugins test/.tmp/demo/out test/.tmp/demo/logs
(cd test/.tmp/demo/workdir && node ../../../../src/main.ts < ../../../../doc/transcript/cli-plugins.txt > ../logs/a.out)
(cd test/.tmp/demo/workdir && node ../../../../src/main.ts --config ../../../../plugins.config.json < ../../../../doc/transcript/cli-plugins.txt > ../logs/b.out)
diff -u test/.tmp/demo/logs/a.out test/.tmp/demo/logs/b.out
```
