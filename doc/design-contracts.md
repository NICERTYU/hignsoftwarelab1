# 设计契约（Design Contracts）— 内部协作文档

> 本文件是团队协作时**冻结的接口与行为约定**。实现必须以此为准；
> 需求原文见 `C:\Users\郭威\Downloads\phase_cli_1.md`（Lab1 Phase 1：SVG 编辑器 CLI）。
> 本文件也是 `doc/README.md` 架构方案的依据；如实现过程中确需改动，先通知 Lead，由 Lead 更新本文件。

## 1. 目标与范围

用 **TypeScript + OOP** 实现一个 REPL 式 SVG 图形编辑器 CLI：`npm run cli` 进入 `svg>` 提示符。
本阶段只实现文档中的**内核命令**与六种内置图形（rect / circle / ellipse / line / text / g）。
`box` 插件类型属于下一阶段，**本阶段不实现**（`create box` 必须报 `unknown shape type`）。
本阶段没有 transform/动画/插件系统；`read` 遇到未知元素须报错，不允许静默丢数据。

## 2. 工具链与规则

- 运行：Node 24 原生执行 TS（`node src/main.ts`），源码 import **必须写 `.ts` 后缀**（如 `import { Shape } from './Shape.ts'`）。
- 类型检查：`npm run typecheck`（tsc --noEmit）；测试：`npm test`（自研 test harness，见 §7）。
- **禁止**在开发期间执行任何 `git` 命令；提交由 Lead 统一完成。禁止修改 `package.json`/`tsconfig*.json`（找 Lead）。
- 依赖只允许：Node 内置模块 + 项目内相对导入；**不新增第三方 runtime 依赖**。
- 一类一文件、文件名 = 类名（src/ 下）；接口/类型可与其主题类同文件。
- 禁止贫血模型 / 过程式自由函数 / `switch(tag)` 分派（细节见 §8）。

## 3. 模块与依赖方向（硬规则）

| 模块 | 职责 | 允许依赖 |
|---|---|---|
| `src/domain/` | 图形模型、容器/组合、文档与 id 索引、图形工厂、数值/文本格式、错误类型 | 仅本模块内部 |
| `src/commands/` | Command 模式：编辑命令类、撤销/重做历史、`DocumentHost` 接口 | `domain` |
| `src/io/` | XML 解析、SVG 读写（Parser/Writer）、文件网关（fs 隔离） | `domain`（端口接口不依赖实现） |
| `src/editor/` | 应用门面：持有当前文档、构造命令、IO 命令与 undo 锁、错误翻译 | `domain`、`commands`、`io` 的**端口接口**（`SvgParserPort`/`SvgWriterPort`/`FileGateway`/`ParsedSvg`/`FileAccessError`） |
| `src/cli/` | 词法、命令分派、显示格式（tree/show/help）、REPL | `domain`（格式化/错误类型）、`editor`（`EditorApi`） |
| `src/main.ts` | 组合根：new 出 io 实现、Editor、REPL 并启动 | 全部（仅此文件可 import io 实现） |

- `domain` 不得 import 其他模块；`cli` 不得 import `commands` / `io` 实现；不允许循环依赖。
- **按名字分派只允许两处**（架构方案中将标记为待重构）：
  1. 命令名 → 处理函数：`src/cli/CommandDispatcher.ts`
  2. 类型名 → 图形类：`src/domain/ShapeFactory.ts`
- 其余一切按类型分派必须用多态（虚方法/子类覆写）。

## 4. 冻结接口（签名不可改）

### 4.1 领域（Lead 已实现，禁止改）

```ts
// src/domain/Shape.ts
export type AttributeEntry = readonly [name: string, value: string];
export abstract class Shape {
  get id(): string;
  get parent(): Container | null;
  get isContainer(): boolean;          // 叶子 false
  get label(): string;                 // `${typeName}#${id}`
  abstract get typeName(): string;
  abstract translate(dx: number, dy: number): void;
  abstract scaleGeometry(factor: number): void;
  abstract geometryEntries(): readonly AttributeEntry[];
  abstract treeGeometry(): string;     // tree 中 id 后面的几何摘要（不含 id）
  abstract showDetailLines(): readonly string[]; // show 的缩进明细行（不含缩进）
  setAttribute(name: string, value: string): void; // 白名单外抛 `unknown attribute: <name>`
  readAttribute(name: string): string | undefined;
  get presentationEntries(): readonly AttributeEntry[];
  showLines(): readonly string[];
  clone(): Shape;                      // 深拷贝 + 脱离父容器
  attachToParent(parent: Container | null): void; // @internal
  protected abstract setOwnAttribute(name: string, value: string): boolean;
  protected abstract readOwnAttribute(name: string): string | undefined;
  protected abstract createClone(): Shape;
}

// src/domain/Container.ts
export abstract class Container extends Shape {
  get children(): readonly Shape[];
  appendChild(child: Shape): void;
  insertChild(index: number, child: Shape): void;
  removeChild(child: Shape): number;
  indexOfChild(child: Shape): number;
  override translate/scaleGeometry  // 递归子节点
  override clone(): Container;
}

// src/domain/Canvas.ts  (根容器, id 内部为 'svg', 不进 id 索引, label 恒为 'svg')
export class Canvas extends Container { get label(): 'svg'; ... }

// src/domain/Document.ts
export class Document {
  constructor(width?: number, height?: number);   // 默认 800x600，非正数抛 `invalid canvas size`
  get width/height; get root(): Canvas; get sourcePath(): string | null; setSourcePath(path): void;
  resize(width: number, height: number): void;
  find(id): Shape | undefined;
  require(id): Shape;                              // 缺失抛 `no such shape: <id>`
  has(id): boolean;
  ensureIdAvailable(id): void;                     // 冲突抛 `id already exists: <id>`
  attach(shape: Shape, parent: Container, index?: number): void;
  detach(shape: Shape): { parent: Container; index: number };  // 摘出 + 反注册子树
  countElements(): number;                         // 元素数（不含根）
  clone(): Document;
}
```

### 4.2 图形工厂（domain 组实现）

```ts
// src/domain/ShapeFactory.ts
export interface ShapeTypeCreator {
  readonly typeId: string;              // 'rect' | 'circle' | ...
  readonly minimumArgumentCount: number; // 用于解析尾部 `in <containerId>` 子句
  create(id: string, args: readonly string[]): Shape; // 校验参数个数/数值，内部抛 CommandError
}
export interface ParsedShape {
  readonly shape: Shape;
  readonly inContainerId: string | null; // 只有 args 尾部恰好是 `in <id>` 时才非空
}
export class ShapeFactory {
  constructor(creators?: readonly ShapeTypeCreator[]); // 默认注册六种内置类型
  static builtin(): ShapeFactory;
  register(creator: ShapeTypeCreator): void;           // 下一阶段插件化扩展点
  hasType(type: string): boolean;
  create(type: string, id: string, args: readonly string[]): ParsedShape;
  // 未知类型: 抛 CommandError(`unknown shape type: <type> (is the plugin loaded?)`)
  // 参数个数错误: 抛 CommandError(`usage: create <type> ...`)（具体见 §5.4）
}
```

`in` 子句解析规则（工厂内实现）：设 `min = creator.minimumArgumentCount`；
若 `args.length >= min + 2` 且 `args[args.length - 2] === 'in'`，则最后一项为容器 id，其余为参数。
例：`create g node1 in flowchart`（args = `['in','flowchart']`）、`create rect r1 1 2 3 4 #fff in g1`。
注意 `create text t 1 2 "in"`（字面文本内容为 `in`）不被误判：其 args 长度为 3 < min(3)+2。

### 4.3 io 端口与实现（io 组）

```ts
// 端口（Lead 已建，禁止改）
src/io/ParsedSvg.ts        interface ParsedSvg { document: Document; warnings: readonly string[]; }
src/io/SvgParserPort.ts    interface SvgParserPort { parse(xml: string, sourcePath: string): ParsedSvg; }
src/io/SvgWriterPort.ts    interface SvgWriterPort { serialize(document: Document): string; }
src/io/FileGateway.ts      interface FileGateway { readText(path): string; writeText(path, contents): void; }
src/io/FileAccessError.ts  class FileAccessError { operation: 'read'|'write'; path: string }

// 实现（io 组新增）
export class XmlElement        // XML 元素节点（name/attributes/children/text），XmlParser 产物
export class XmlParser         // 极简 XML 解析器：声明/注释/自闭合/实体/单双引号属性；非法输入抛 CommandError(`invalid svg: ...`)
export class SvgParser implements SvgParserPort   // constructor(shapeFactory: ShapeFactory)
export class SvgWriter implements SvgWriterPort   // constructor()
export class FileSystemGateway implements FileGateway // fs 读写；失败抛 FileAccessError
```

### 4.4 命令层（commands 组）

```ts
// src/commands/DocumentHost.ts（Lead 已建，禁止改）
interface DocumentHost { getDocument(): Document | null; setDocument(document: Document | null): void; }

// src/commands/EditCommand.ts（commands 组新增，抽象基类）
export abstract class EditCommand {
  execute(host: DocumentHost): string;  // 失败保证文档零副作用；成功返回成功消息
  undo(host: DocumentHost): string;     // 返回 undo 消息
  redo(host: DocumentHost): string;     // 返回与 execute 相同的成功消息
  protected abstract apply(document: Document): CommandOutcome; // { message, undoMessage }
}

// src/commands/CommandHistory.ts
export class CommandHistory {
  execute(command: EditCommand, host: DocumentHost): string; // 成功后清空 redo 栈并解锁
  undo(host: DocumentHost): string;  // 锁定时抛 `undo not allowed after io command`
  redo(host: DocumentHost): string;  // 锁定时抛 `redo not allowed after io command`
  lock(): void;                      // io 命令成功后调用
  clear(): void;                     // init/read 成功后调用（同时置锁）
}
```

具体命令类（一类一文件）：`CreateCommand`、`DeleteCommand`、`MoveCommand`、`ScaleCommand`、
`SetAttributeCommand`、`GroupCommand`、`UngroupCommand`、`AddToCommand`、`BringToFrontCommand`、`SendToBackCommand`。
undo 采用 **Memento 快照**：`execute` 前 `document.clone()` 存 before，成功后存 after；
`undo`/`redo` 用 `host.setDocument(snapshot.clone())` 原子替换。失败时恢复 before 快照后重新抛出。

### 4.5 Editor（editor 组实现 Lead 的骨架 `src/editor/Editor.ts`）

实现 `EditorApi`（见 `src/editor/EditorApi.ts`，冻结）：

```ts
init(width?, height?): string; read(file): string; save(file?): string; canvas(width?, height?): string;
createShape(type, id, args): string; deleteShape(id): string; moveShape(id, dx, dy): string;
scaleShape(id, factor): string; setAttribute(id, name, value): string; groupShapes(newId, ids): string;
ungroupShape(id): string; addToGroup(containerId, id): string; bringToFront(id): string; sendToBack(id): string;
undo(): string; redo(): string; getDocument(): Document | null; requireDocument(): Document;
```

- 构造：`new Editor({ shapeFactory, svgParser, svgWriter, fileGateway })`。
- `requireDocument()` 无文档时抛 `no document. use 'init' or 'read' first`（CLI 对所有需要文档的命令统一调用）。
- `save()` 无参时使用 `document.sourcePath`；从未 read 过则抛 `no file path: use 'save <file.svg>'`。
- 文件失败翻译：`FileAccessError` → `cannot read file: <path>` / `cannot write file: <path>`。
- **失败命令零副作用**：任何抛错都不能改变文档；`undo`/`redo` 在 io 锁定期内报错。
- `init`/`read` 成功：替换文档、`history.clear()` + 锁定；`save` 成功：仅锁定（文档未变，历史仍有效）；
  `canvas` **改尺寸**成功：`history.clear()` + 锁定。原因：undo 采用整文档快照，若保留 resize 之前的命令，
  解锁后再 undo 会顺手把画布尺寸还原成 resize 前的值；清空历史即可保证 io 边界不可跨越。
- `canvas` 无参数仅显示，**不加锁也不清空历史**。

### 4.6 CLI（cli 组）

```ts
// src/cli/CommandLexer.ts
export class CommandLexer {
  tokenize(line: string): string[];
  // 首非空字符为 '#' → 返回 []（整行注释）；双引号包裹的 token 去掉引号（支持 \" \\ 转义）；
  // 未闭合引号 → CommandError(`unterminated quote`)；空白行 → []。
}

// src/cli/CommandDispatcher.ts   ← 允许的“命令名分派”点
export class CommandDispatcher {
  constructor(editor: EditorApi);
  dispatch(tokens: readonly string[]): string; // 返回要打印的内容；空 tokens 返回 ''
}

// src/cli/TreeFormatter.ts / ShowFormatter.ts / HelpFormatter.ts
export class TreeFormatter { format(document: Document, rootId?: string): string; }
export class ShowFormatter { format(shape: Shape): string; }
export class HelpFormatter { format(): string; }

// src/cli/Repl.ts
export class Repl { constructor(editor: EditorApi, options?); run(): Promise<void>; }
// 输出到 stdout；banner + 空行 + `svg> ` prompt；未知命令 / CommandError → `error: <message>`
```

`src/main.ts`（cli 组）：`ShapeFactory.builtin()` + `new SvgParser(factory)` + `new SvgWriter()` +
`new FileSystemGateway()` → `new Editor(...)` → `new Repl(editor).run()`。

CLI 参数解析约定：
- `move`：`<id> <dx> <dy>`，dx/dy 用 `NumberFormat.parse`；`scale`：`<id> <factor>` 同理（正数校验在 Editor/命令层）。
- `init`/`canvas`：数值用 `NumberFormat.parse`；`canvas` 1 个参数=只改宽（高不变），2 个=宽高都改。
- `set`：`<id> <attr> <value>`，value 原样字符串传给 Editor（text 内容可含空格，需引号）。
- `create`：`<type> <id> [args…]`，args 原样传给 `EditorApi.createShape`（`in` 子句由工厂解析）。
- `tree` 1 个可选参数；`show` 1 个必需参数；`help` 无参数。
- 命令参数个数不对：抛 `usage: <syntax>`；未知命令：`unknown command: <name>`。

## 5. 行为细则与消息格式（黄金标准）

### 5.1 成功消息

| 命令 | 消息 |
|---|---|
| init | `canvas <w>x<h> created` |
| read | 先逐行警告（`warning: assigned id rect1 to unnamed <rect>`），最后 `read <file> (<n> elements)` |
| save | `saved to <file> (<n> elements)` |
| canvas（显示） | `canvas <w>x<h>` |
| canvas（改尺寸） | `canvas resized to <w>x<h>` |
| create | `<label> created` / `<label> created in <containerLabel>` |
| delete | `<label> deleted` |
| move（叶子） | `<label> moved to (x,y)`（新位置；line 取 x1,y1；text 取 x,y） |
| move（容器） | `<label> moved by (dx,dy)` |
| scale | `<label> scaled by <factor>` |
| set | `<label> updated: <attr>="<value>"`（值统一用 `TextFormat.quote`；见 §6 计划样例） |
| group | `g#<newId> created with <n> child(ren)`（n=1 用 `child`，否则 `children`） |
| ungroup | `g#<id> ungrouped (<n> child/children promoted)`（n=1 用 `child`） |
| addto | `<label> added to <containerLabel>` |
| front / back | `<label> moved to front` / `<label> moved to back` |
| help | 全部命令与语法（格式自由，见 §5.3） |

### 5.2 undo / redo 消息

一条编辑命令 = 一个 undo 单元；redo 打印与成功消息相同。

| 命令 | undo 消息 |
|---|---|
| create | `<label> removed` |
| delete | `<label> restored into <parentLabel>`（根级父容器显示 `svg`） |
| move（叶子） | `<label> moved back to (oldX,oldY)` |
| move（容器） | `<label> moved back by (-dx,-dy)` |
| scale | `<label> scaled back by <1/factor>` |
| set | `<label> updated: <attr>="<oldValue>"`（原文 §6 样例：undo 后打印恢复值）；若该属性原先不存在则打印 `<label> updated: <attr> removed`（表示回到"未设置"状态） |
| group | `g#<id> grouping undone` |
| ungroup | `g#<id> regrouped` |
| addto | `<label> restored into <oldParentLabel>` |
| front / back | `<label> z-order restored` |

### 5.3 错误消息（`error: ` 前缀由 CLI 统一添加）

需求原文 §4.2 全部照抄（大小写、标点、括号内文字都要一致）：

```
id already exists: r1
no such shape: r9
no such container: node9
not a container: start
unknown shape type: hexagon (is the plugin loaded?)
cannot ungroup composite shape: n1
cannot group a container into its own descendant: markers
cannot ungroup top-level container: scene
scale factor must be positive
cannot read file: a.svg
cannot write file: a.svg
no document. use 'init' or 'read' first
unknown attribute: color
```

扩展错误（本阶段自定，文档中说明）：
`invalid number: <raw>`、`invalid canvas size`、`invalid attribute value: <name>`、
`usage: <syntax>`、`unknown command: <name>`、`unterminated quote`、
`nothing to undo`、`nothing to redo`、`undo not allowed after io command`、
`redo not allowed after io command`、`no file path: use 'save <file.svg>'`、
`duplicate id in group: <id>`、`cannot addto a container into its own descendant: <gid>`、
`invalid svg: <detail>`（所有 read 解析失败统一前缀）。

半角/全角、空格都要对；`error:` 后面恰好一个空格。

### 5.4 各命令语义决策（本阶段）

- **create**：`in` 目标必须已存在且为 `g` 容器（Canvas 不可寻址，不能作为 `in` 目标）；
  错误分别为 `no such container: <id>` / `not a container: <id>`；id 冲突 `id already exists: <id>`。
- **group**：新容器**追加到画布根**（扩展决策，文档记录）；参数按 CLI 顺序收入，保持相对顺序；
  若某参数是另一参数的祖先容器 → `cannot group a container into its own descendant: <祖先id>`；
  重复参数 → `duplicate id in group: <id>`；至少 1 个图形，0 个 → `usage: group <newId> <id1> <id2>…`。
- **ungroup**：仅允许**非根级**容器；根级 → `cannot ungroup top-level container: <id>`；
  叶子 → `not a container: <id>`；子节点按原顺序插入容器原来的位置。
- **addto**：目标容器不存在/非容器用 `no such container` / `not a container`；图形不存在用 `no such shape`；
  把容器移进自己的子孙 → `cannot addto a container into its own descendant: <gid>`；重复移动同一容器（幂等）允许。
- **front/back**：在同级 siblings 内重排（最前=绘制顺序末尾）。
- **delete**：连同子孙删除；undo 恢复原父容器与原位置。
- **set 白名单**：`fill`/`stroke`/`stroke-width` + 各类型几何属性 + text 的 `text`。
  `fill`/`stroke` 任意非空字符串；`stroke-width` 必须是数字（NumberFormat）；text 内容任意字符串（允许空）。
  其余 → `unknown attribute: <attr>`。
- **scale**：factor 必须是 >0 有限数，否则 `scale factor must be positive`；几何属性全部同乘；
  容器递归到每个子孙。
- **read**：
  - 根必须是 `svg`（允许带 xmlns），否则 `invalid svg: root element is <tag>, expected <svg>`；
  - 画布尺寸取 width/height，缺失时取 viewBox 的 w/h，再缺省用 800x600；
  - 缺 id 自动分配：**按标签名计数** `rect1`、`rect2`…，跳过已有 id；逐条 warning：
    `warning: assigned id rect1 to unnamed <rect>`；
  - 文件内重复 id → `id already exists: <id>`；
  - 支持嵌套 `<g>`、`<text>` 文本内容、fill/stroke/stroke-width；`<text>` 载荷做**首尾空白修剪**
    （内部空白原样保留；`<text>imported</text>` 与 CLI 生成的单行文本不受影响，从而 save/read 字节稳定）；
    `<title>`/`<desc>`/`<metadata>` 忽略；
    其余未知元素 → `unknown shape type: <tag> (is the plugin loaded?)`；
  - 必需几何属性缺失 → `invalid svg: missing attribute "<attr>" on <tag>`；
    数值非法 → `invalid svg: invalid number "<raw>" on <tag>`；
  - 解析失败时**不得**产生半成品文档（Editor 只设置成功解析出的新 Document）。
- **save**：序列化为普通 SVG：`<?xml version="1.0" encoding="UTF-8"?>`、
  `<svg xmlns="http://www.w3.org/2000/svg" width=… height=… viewBox="0 0 w h">`，
  2 空格缩进，属性顺序：id 在前，几何属性按类型固定顺序，最后 fill/stroke/stroke-width；
  文本内容与属性值做 XML 转义；文件末尾带换行。元素数 = 图形元素总数（含 g，不含根）。
- **tree**：根行 `svg (WxH)`；子树根（`tree <id>`）打印 `<label>` + 2 空格 + 几何摘要；
  子行连接符 `├── ` / `└── `，每层缩进 `│   ` / `    `；
  **同一父容器的兄弟 label 对齐**到「最长 label 长度 + 2 空格」再输出几何摘要（几何为空则不补空格）。
- **show**：首行 `<label>  parent=<parentLabel>`（两个空格），之后每个明细行缩进 2 空格；
  明细 = 几何行（若存在）+ text 内容行（text 类型）+ presentation 属性行。
- **REPL**：banner `svg-editor 0.1 — type 'help' for commands`；随后空一行；prompt `svg> `；
  空行与整行注释（`#`）无输出；EOF 退出码 0；错误输出到 stdout（保持 transcript 顺序）。

### 5.5 参考 transcript（需求 §6 / §6.1）

`test/integration/` 用 CLI 全链路逐行回放需求文档 §6 与 §6.1 的 transcript，并断言：
所有成功/错误行完全一致、最终 SVG 结构正确、save→read 往返一致（只允许 id 自动补全导致的差异）。

## 6. tree/show 输出样例

```text
svg (800x600)
├── rect#bg        x=0 y=0 w=800 h=600 fill=#ffffff
├── text#title     (20,40) "My Diagram"
└── g#markers
    ├── circle#c1  cx=100 cy=100 r=20 fill=red
    └── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff
```

```text
circle#c1  parent=g#markers
  cx=100 cy=100 r=20
  fill=red
```

（样例中的空格对齐以 §5.4 的规则为准；需求文档样例本身存在手工书写的不一致，以规则实现。）

## 7. 测试框架（自研，单进程）

- 测试文件命名 `test/**/*.test.ts`，会自动加载；用 `test/harness.ts` 的 `test()` 注册用例。
- 断言：`assertEquals`（深比较）、`assertEqual`、`assertTrue`、`assertIncludes`、`assertThrows(fn, expectedMessage)`。
- 运行：`npm test`（不要用 `node --test`，本机沙箱会因 spawn 子进程失败）。
- 文件读写测试使用仓库内临时目录 `test/.tmp/`（已加入 .gitignore，测试自行 mkdir/清理），不要写系统临时目录。
- 每个模块至少覆盖：正常路径、需求 §4.2 的错误消息、undo/redo、边界值。

## 8. 实现范式红线

- 多态：几何/文本属性通过子类覆写 `setOwnAttribute`/`readOwnAttribute`/`geometryEntries`/`treeGeometry`/
  `showDetailLines`/`createClone` 实现；不允许 `if (shape.typeName === 'rect')` 之类分支（工厂/命令分派点除外）。
- 封装：字段私有；外部只能通过方法改状态（`@internal` reparenting 方法例外，仅 Document/Container 用）。
- 一类一文件；文件名 = 类名；文件内禁止游离的领域逻辑函数（工具类用 static 方法）。
- 命令类只做「一条命令」的一件事；Editor 负责编排；CLI 只做解析/格式化/输出。

## 9. 协作协议

- 只改自己 scope 内的文件；不要动别人/Lead 的文件（发现需要改，发消息给 Lead）。
- 每个 scope 完成后向 Lead 报告：新增/修改文件列表、`npm run typecheck` 与 `npm test` 结果、遗留问题/风险。
- 有疑问先按本契约实现；契约确实不合理 → 发消息，Lead 决策并更新契约。
- 实现过程中发现的 spec 矛盾/易错点记录在消息里（Lead 会写进 `doc/README.md` 的「过程记录」）。
