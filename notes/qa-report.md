# QA 报告 — Lab1 Phase 1：SVG 编辑器（CLI）

- 验证对象：`C:\Users\郭威\Downloads\svgwork`（`src/` 47 个 `.ts` 文件，构建于 2026-11-02 22:40 前后的最终状态）
- 权威规格：`C:\Users\郭威\Downloads\phase_cli_1.md`（需求原文，以下简称“需求”）
- 冻结契约：`doc/design-contracts.md`（以下简称“契约”；§5.4 明确：tree 样例的空格以规则为准，样例本身存在手工书写的不一致）
- 验证方式：独立逐行回放规格 + 冻结契约 + 源码静态审计；**未修改任何 `src/` 或其他测试文件**，只新增 `test/integration/**` 与 `notes/qa-report.md`

## 0. 结论

**PASS。** 实现与需求文档的命令语义、消息字符串、元素计数、undo/redo 粒度、io 锁、显示格式、错误矩阵、依赖方向均一致；未发现需要改 `src/` 的功能性缺陷。

唯一的“不一致”来自需求文档自身手写的 tree 样例空格与 §6.1 样例遗漏 `stroke=black`（见 §4 D1–D4），契约 §5.4 已明确规定以规则输出为准，因此判定为**文档样例问题（Info），非实现缺陷**。

## 1. 执行结果

| 命令 | 结果 |
|---|---|
| `npm run typecheck`（`tsc --noEmit`，strict + noUncheckedIndexedAccess） | **PASS**：0 error |
| `npm test`（自研 harness，自动加载 `test/**/*.test.ts`） | **PASS：251/251 passed，36 个测试文件** |
| 其中本次新增的集成测试 | **PASS：48 个测试 / 9 个文件**（另 3 个 support 模块，非测试） |
| 依赖方向审计 | **PASS**：47 个源文件、168 条 import，0 违规、0 悬空、0 环 |
| 真实子进程 `npm run cli` | 未在测试内 spawn（沙箱禁止管道子进程，见 §6 限制）；REPL 以注入流在进程内逐字回放验证 |

回归证据（本次 QA 最终一次运行）：

```text
running 251 test(s) from 36 file(s)
...
251/251 passed
```

## 2. 新增交付物

| 文件 | 作用 |
|---|---|
| `test/integration/support/TestSession.ts` | 进程内全链路驱动：真实 `CommandLexer` → `CommandDispatcher` → 真实 `Editor` + 真实 `ShapeFactory`/`SvgParser`/`SvgWriter` + 内存 `FileGateway`；`replay()` 逐行断言输出 |
| `test/integration/support/CapturingWritable.ts` | 捕获 REPL stdout（不 spawn 子进程） |
| `test/integration/support/sourceFiles.ts` | 读取全部 `src/**/*.ts` 供静态审计 |
| `test/integration/spec6-transcript.test.ts` | 需求 §6 完整 transcript 逐行回放（rule-based tree）、保存的 SVG 字节断言、真实 REPL 回放 |
| `test/integration/spec61-flowchart.test.ts` | 需求 §6.1 两节点流程图 transcript：嵌套 `in`、中文文本、容器 move/undo、set/undo、8 elements 保存 |
| `test/integration/error-matrix.test.ts` | 需求 §4.2 全部错误消息各恰好一次 + 错误优先级 + 扩展错误 + `box`/composite 占位不可达 |
| `test/integration/undo-io-lock.test.ts` | 一条编辑命令=一个 undo 单元、redo 清空、io 锁、display 不入栈、失败命令零副作用（save 前后字节一致） |
| `test/integration/command-feedback.test.ts` | 契约 §5.1/§5.2 每条编辑命令的成功/undo/redo 消息矩阵（含单复数、倒数因子、text 引号转义） |
| `test/integration/io-roundtrip.test.ts` | `examples/other.svg` warning+7 elements、规范 save、save→read→save 字节稳定、auto-id、viewBox、失败隔离、元素计数 |
| `test/integration/display-formats.test.ts` | tree/tree&lt;id&gt;/show 各类型、sibling 对齐规则、canvas 格式、数字格式、help 覆盖全部 19 条命令 |
| `test/integration/dependencies.test.ts` | 契约 §3 依赖方向审计：模块边、io 端口白名单、cli→EditorApi、循环依赖、`.ts` 后缀、Node 内置模块、typeName 分派 |
| `test/integration/conventions.test.ts` | 规格 §2.1 红线：一类一文件、无过程式自由函数、无 `any`/`@ts-ignore`/`console`、src 全部可从 `main.ts` 到达 |
| `notes/qa-report.md` | 本报告 |

## 3. 规格符合性检查表（PASS/FAIL）

### 3.1 命令总表（需求 §3/§4.1）

| # | 命令 | 结果 | 证据（测试名） |
|---|---|---|---|
| 1 | `init [w] [h]` 默认 800×600 | PASS | spec §6 transcript；command-feedback `init / save / canvas` |
| 2 | `read <file.svg>` 缺 id 自动补+警告 | PASS | cost io-roundtrip `read examples/other.svg...`；error-matrix `auto ids` |
| 3 | `save [file.svg]` 无参回写 read 路径 | PASS | spec §6；io-roundtrip |
| 4 | `canvas [w] [h]` 无参显示/带参修改 | PASS | display-formats `canvas display/resize`；undo-io-lock `io lock` |
| 5 | `create <type> <id> … [in <c>]` 六种内置类型 | PASS | spec §6/§6.1；display-formats；error-matrix `unknown shape type: hexagon` |
| 6 | `delete <id>` 容器连子孙 | PASS | undo-io-lock `deleting a whole subtree…` |
| 7 | `move <id> <dx> <dy>` 叶子新位置 / 容器 delta | PASS | spec §6；spec §6.1；command-feedback `move leaf vs container` |
| 8 | `scale <id> <factor>` 全几何同乘、容器递归 | PASS | command-feedback `scale success/undo`；undo-io-lock |
| 9 | `set <id> <attr> <value>` 白名单 | PASS | command-feedback `set (existing value…)`；error-matrix `unknown attribute: colour` |
| 10 | `group <newGid> <id1>…` 相对顺序、单复数 | PASS | undo-io-lock `group is one unit`；command-feedback `group / ungroup` |
| 11 | `ungroup <gid>` 子图形原位提升 | PASS | undo-io-lock `ungroup is one unit`；command-feedback |
| 12 | `addto <gid> <id>` 移入为最后子节点 | PASS | command-feedback `addto / front / back` |
| 13 | `front <id>` / `back <id>` 同级 z-order | PASS | command-feedback `addto / front / back` |
| 14 | `tree [id]` 全文档/子树 | PASS | spec §6；display-formats `tree`、`tree <id>` |
| 15 | `show <id>` 单图形明细 | PASS | display-formats `show: leaf, container, text, line…` |
| 16 | `help` 全部命令与语法 | PASS | display-formats `help covers every command name and syntax` |
| 17 | `undo` 上一编辑命令 | PASS | undo-io-lock 全部用例 |
| 18 | `redo`；undo 后新编辑清空 redo | PASS | undo-io-lock `redo stack: cleared by a new edit…` |
| 19 | 文档类命令后 undo/redo 禁止 | PASS | undo-io-lock `io lock…`；error-matrix |

### 3.2 显示格式（需求 §5.1/§5.2 + 契约 §5.4）

| 检查项 | 结果 | 证据 |
|---|---|---|
| tree 根行 `svg (WxH)` | PASS | spec §6 / display-formats |
| 子行连接符 `├── `/`└── `，每层 `│   `/`    ` | PASS | 同上逐字断言 |
| 同级兄弟 label 对齐 = 最长 label + 2（规则） | PASS | display-formats `sibling alignment`；spec6 程序化对齐断言 |
| `tree <id>` 子树根 `<label>  <几何摘要>`（2 空格） | PASS | display-formats `tree <id>` |
| 各类型几何内联格式（rect/circle/ellipse/line/text） | PASS | display-formats；spec61 tree |
| `fill`/`stroke`/`stroke-width` 内联 | PASS | spec §6（fill=red 等）；spec61（stroke=black） |
| show 首行 `<label>  parent=<父label>`（恰 2 空格） | PASS | display-formats `show` + 2 空格断言 |
| show 明细每行缩进 2；几何行 + text 行 + presentation 行 | PASS | display-formats `show` |
| canvas 显示/改尺寸消息 | PASS | command-feedback；display-formats |
| banner/prompt/`#` 注释/空行/EOF 输出顺序 | PASS | spec6 `…through the real REPL`（逐字 stdout） |
| 数字最多 6 位小数、无浮点噪声 | PASS | display-formats `numeric formatting` |
| **需求样例空格与冻结规则不同** | PASS（规则）| 见 §4 D1–D3，属样例问题 |

### 3.3 错误消息矩阵（需求 §4.2）

在单个 session 里逐条触发并断言“恰好一次”，且 `error:` 后恰一个空格、一条一行：

| 消息 | 结果 | 触发命令（测试） |
|---|---|---|
| `id already exists: r1` | PASS | `create rect r1 …` |
| `no such shape: r9` | PASS | `move r9 1 1` |
| `no such container: node9` | PASS | `create rect x1 … in node9` |
| `not a container: start` | PASS | `create rect x2 … in start` |
| `unknown shape type: hexagon (is the plugin loaded?)` | PASS | `create hexagon h1 0 0` |
| `cannot ungroup composite shape: n1` | **N/A（阶段边界）** | 需求 §4.4 明确 `box` 本阶段不实现；源码无该消息、无代码路径（error-matrix 专项测试断言“不可达”），`create box …` 正确报 `unknown shape type: box (is the plugin loaded?)` |
| `cannot group a container into its own descendant: g1` | PASS | `group bad g1 g2` |
| `cannot ungroup top-level container: g1` | PASS | `ungroup g1` |
| `scale factor must be positive` | PASS | `scale r1 0` |
| `cannot read file: missing.svg` | PASS | `read missing.svg` |
| `cannot write file: locked.svg` | PASS | `save locked.svg`（内存 gateway 标记不可写） |
| `no document. use 'init' or 'read' first` | PASS | 无文档时 `tree` 等 17 条命令；错误优先级测试 |
| 扩展错误（`invalid number`、`invalid canvas size`、`unknown attribute`、`usage:`、`unknown command:`、`unterminated quote`、`nothing to undo/redo`、`undo/redo not allowed after io command`、`no file path…`、`duplicate id in group`、`invalid svg: …`） | PASS | error-matrix 4 个用例；undo-io-lock；command-feedback |

### 3.4 undo/redo 粒度与 io 锁（需求 §4.3 + 契约 §4.4/§4.5）

| 检查项 | 结果 | 证据 |
|---|---|---|
| 一条编辑命令 = 一个 undo 单元 | PASS | undo-io-lock：group/ungroup/delete 子树各恰好一次 undo 还原 |
| redo 消息 = 成功消息 | PASS | command-feedback 全套 redo 断言 |
| undo 后新编辑清空 redo | PASS | undo-io-lock |
| 失败命令不清空 redo、不破坏 undo 栈 | PASS | undo-io-lock `redo stack…` |
| init/read/save/canvas 改尺寸后 undo 禁止 | PASS | undo-io-lock `io lock`（`error: undo not allowed after io command`） |
| 同上 redo 禁止 | PASS | `error: redo not allowed after io command`（契约扩展，需求只点名 undo 消息） |
| 下一次编辑重新解禁 | PASS | undo-io-lock |
| display 命令（tree/show/help/canvas 显示）不入栈、不解锁 | PASS | undo-io-lock `display commands never enter…` |
| init/read 清空历史 | PASS | undo-io-lock `init and read clear…` |
| 失败命令文档零副作用（save 前后字节一致） | PASS | undo-io-lock `a failed command leaves the document byte-identical` |
| 失败 read/save 保留原文档与历史、失败 save 不加锁 | PASS | io-roundtrip `io failures are isolated` |

### 3.5 IO / 保存读回（需求 §2/§4.2/§6 + 契约 §5.4）

| 检查项 | 结果 | 证据 |
|---|---|---|
| `read examples/other.svg`：warning + 7 elements | PASS | io-roundtrip；spec §6 |
| `save` 规范 SVG（声明/2 空格缩进/属性顺序/末尾换行） | PASS | spec6/spec61 保存字节逐字断言 |
| save→read→save 字节稳定 | PASS | io-roundtrip（other.svg、全类型文档、auto-id 文件） |
| 缺 id 按标签名计数、跳过显式 id、逐条 warning | PASS | io-roundtrip `auto ids…`（rect1, rect3, circle1） |
| 画布尺寸 width/height → viewBox → 默认 800×600 | PASS | io-roundtrip `viewBox fallback…` |
| 未知元素/缺属性/非法数字/重复 id/错误根 → `invalid svg:` / 对应错误 | PASS | error-matrix `read failures…` |
| 元素计数（含 g，不含根；空文档 0） | PASS | io-roundtrip `element count…`；spec §6（5/7）、§6.1（8） |
| 六种类型 + 嵌套 g + 文本实体转义 round-trip | PASS | io-roundtrip `a CLI-built document…` |

### 3.6 依赖方向与实现范式红线（契约 §3/§8 + 规格 §2.1）

审计范围：47 个 `src/**/*.ts`、168 条 import。

| 规则 | 结果 | 统计/证据 |
|---|---|---|
| `domain` 只依赖 domain | PASS | domain→domain 43 条，0 越界 |
| `commands` 只依赖 domain（+自身） | PASS | commands→domain 31、commands→commands 23 |
| `io` 只依赖 domain（+自身） | PASS | io→domain 13、io→io 9 |
| `editor` 只依赖 domain/commands/io **端口** | PASS | editor→domain 5、commands 13、io 4（恰为 FileAccessError/FileGateway/SvgParserPort/SvgWriterPort 四个端口文件） |
| `cli` 只依赖 domain/editor(EditorApi) | PASS | cli→domain 10、editor 2（两条均 `editor/EditorApi.ts`）、cli→cli 5 |
| `main.ts` 组合根可依赖全部 | PASS | 7 条：cli/domain/editor/io 具体实现 |
| 无循环依赖（模块层 & 运行时文件层） | PASS | 层图无环；运行时值 import 图无环（`import type` 不计，`Shape`↔`Container` 为单向 type-only） |
| import 必须 `.ts` 后缀、无悬空相对导入 | PASS | 168/168 |
| 只允许 Node 内置模块 + 项目内相对导入 | PASS | 仅 `node:fs`、`node:readline`；无第三方 runtime 依赖 |
| 一类一文件、文件名 = 类名 | PASS | conventions audit（interface/port 文件除外） |
| 禁止过程式自由函数 | PASS | 无顶层 `function`/顶层箭头函数 |
| 禁止 `any` / `@ts-ignore` / `console` | PASS | conventions audit |
| 无 `typeName`/`tag` 分派分支（工厂/命令分派点除外） | PASS | dependencies audit；`switch(name)` 仅存在于各 Shape 自身的属性 setter 内（属性白名单，非类型分派） |
| 所有 src 文件均可从 `main.ts` 到达（无死模块/漏接线） | PASS | conventions audit 可达性检查 |

## 4. 发现与判定（无 Critical / Major / Minor；以下为 Info 级差异与观察）

> 说明：需求文档的 transcript 样例是手工书写的，其 tree 空格与 §6.1 的 line 属性存在自相矛盾；冻结契约 §5.4/§6 明确规定“样例中的空格对齐以 §5.4 的规则为准”，因此以下 D1–D4 以规则输出为准，判定为**需求文档样例问题**，不要求改代码。

| # | 严重度 | 发现 | 证据（observed vs expected） |
|---|---|---|---|
| D1 | Info | 需求 §6 首个 tree 样例空格不符规则 | 观察：`├── rect#bg     x=0…`（规则：最长 label `text#title`=10 → 列 12，`rect#bg` 后 5 空格）；需求样例手写 8 空格。测试 `spec6-transcript` 断言规则输出 |
| D2 | Info | 需求 §6 read 后 tree 样例空格不符规则 | 观察/规则：`rect#rect1`+2、`text#t1`+5、`circle#c1`+3、`ellipse#e1`+2（最长 label=10）；需求样例分别约 5/8/6/5 空格。测试逐字断言规则输出 |
| D3 | Info | 需求 §6.1 tree 样例空格不符规则（额外还有“+1 对齐”写法） | 观察/规则：`rect#start`+8、`text#start-label`+2（最长 16）；样例 7/1。`rect#process`+8、`text#process-label`+2（最长 18）；样例 5/1。`line#arrow1`+2；样例 10 |
| D4 | Info | 需求 §6.1 tree 样例遗漏 `stroke=black` | 命令 `create line arrow1 … black` 之后样例写 `└── line#arrow1          (280,130) -> (520,130)`；实现输出 `└── line#arrow1  (280,130) -> (520,130) stroke=black`（与 §6 tree 内联 `fill=` 的做法一致）。测试断言实现输出 |
| D5 | Info/N/A | 需求 §4.2 `cannot ungroup composite shape: n1` 在本阶段不可达 | 需求 §4.4 明确 box 为后续插件阶段；`create box` 正确报 `unknown shape type: box (is the plugin loaded?)`；源码中无该消息/代码路径（测试断言不可达）。阶段边界，非缺陷 |
| D6 | Info | 锁定后 redo 的消息为契约扩展 | 需求 §4.3 只点名 `error: undo not allowed after io command`；实现另有对称的 `error: redo not allowed after io command`（契约 §4.4/§5.3 已登记）。行为合理，文档可接受 |
| D7 | Info | canvas 改尺寸会**清空** undo/redo 历史（实现注释与行为一致） | 契约 §4.5 措辞为“canvas 改尺寸成功：锁定”；实现选择 `history.clear()`（更严格，等价 init/read 的 io 边界），需求 §4.3 仅要求“禁止 undo/redo”，满足且合理。QA 已验证两种语义下测试均通过；建议在 `doc/README.md` 的修订记录中登记该决策 |
| D8 | Info | 无文档时 `help` 可用，`tree/show` 报 no document | 契约 §4.6 明确只豁免 init/read/help；需求 §4.2 的“未 read/init 就执行其他命令”字面上可涵盖 help。当前行为对用户更友好，且契约已冻结。建议 README 说明该解释 |
| D9 | Info | `group` 新容器固定追加到画布根 | 需求 §3 未规定新容器挂载位置；契约 §5.4 已登记“追加到画布根”为扩展决策。已验证嵌套图形被收编后从各自容器摘出、按参数顺序入组 |
| D10 | Info | `SvgParser` 内存在 tag→几何属性 的静态配置表 | 属“文件格式声明式 schema”，最终类型选择仍只经 `ShapeFactory`（两处允许分派点之一），不构成第三个类型分派点；与契约 §3 精神一致 |
| D11 | Info | `addto g g`（移到自身）复用 “own descendant” 文案 | 观察：`error: cannot addto a container into its own descendant: g`；契约只写 `<gid>` 占位，语义可接受（自环也属非法移动）。低风险文案细节 |

**未发现**：消息字符串错误、元素计数错误、错误优先级错误、undo/redo 粒度错误、io 锁错误、数据静默丢失、依赖越界、循环依赖。

## 5. 重点逐字证据（节选）

需求 §6（规则化 tree，`test/integration/spec6-transcript.test.ts`）：

```text
svg> tree
svg (800x600)
├── rect#bg     x=0 y=0 w=800 h=600 fill=#ffffff
├── text#title  (20,40) "My Diagram"
└── g#markers
    ├── circle#c1  cx=100 cy=100 r=20 fill=red
    └── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff
```

需求 §6.1（`test/integration/spec61-flowchart.test.ts`，含中文与 8 elements）：

```text
svg (800x600)
└── g#flowchart
    ├── g#node1
    │   ├── rect#start        x=120 y=100 w=160 h=60 fill=#4a90d9
    │   └── text#start-label  (155,135) "开始"
    ├── g#node2
    │   ├── rect#process        x=520 y=100 w=160 h=60 fill=#f5a623
    │   └── text#process-label  (545,135) "处理数据"
    └── line#arrow1  (280,130) -> (520,130) stroke=black
```

错误矩阵（`error-matrix.test.ts`）逐条触发、逐条 `toEqual`，并断言每条在整段 transcript 中恰好出现一次。

## 6. 已知限制 / 未覆盖项

1. **未 spawn 真实子进程**：沙箱环境禁止测试内管道子进程（EPERM）。改为在进程内用同一 `Repl` 类 + 注入 input/output 流驱动，`banner + 空行 + prompt + 输出顺序 + EOF` 均逐字断言；`main.ts` 顶层 `await run()` 未直接 import（会接管 stdin），改用“相同构造参数在 `TestSession` 中重建等价栈 + `main.ts` 可达性审计”验证接线。
2. **未做浏览器渲染验证**：SVG 视觉渲染不是验收项；序列化文本按契约逐字节断言。
3. **后续阶段项未验证（N/A）**：`box` 插件类型（ShapeProvider）、`transform`、插件化扩展点均属 Phase 2，需求 §4.4 明确本阶段不要求。
4. 测试不写系统临时目录、不读写仓库文件（`examples/other.svg` 只读）；全部文件交互使用内存 `FileGateway`。

## 7. 复现方法

```powershell
# 在仓库根目录
npm install
npm run typecheck        # 期望：0 error
npm test                 # 期望：251/251 passed
```

聚焦本次集成测试（测试框架无过滤参数，可读输出或按名称检索）：

```powershell
npm test 2>&1 | Select-String -Pattern "spec §6|spec §4.2|dependency audit|convention audit|io lock|undo unit"
```

手工 REPL 复现需求 §6（`npm run cli` 后逐行粘贴 transcript 命令）；或不起 REPL、用进程内栈直接回放：

```powershell
node --input-type=module -e "import { TestSession } from './test/integration/support/TestSession.ts'; const s = new TestSession(); console.log(s.run('init 800 600')); console.log(s.run('create rect bg 0 0 800 600 #ffffff')); console.log(s.run('tree'));"
```

测试覆盖的端到端路径：`CommandLexer` → `CommandDispatcher` → `Editor` → `CommandHistory`/`EditCommand` 各命令 → `Document`/`Shape` → `SvgParser`/`SvgWriter` → 内存 `FileGateway`；与 `main.ts` 组合根使用相同的具体实现类。

---

*本报告由独立 QA（qa-reviewer）生成；实现代码在 QA 期间保持只读。*
