# CLI 插件式重构代码指标报告（自动生成）

> 本报告由 `scripts/generate-metrics.ts` 从 Git 历史与 TypeScript AST 自动生成，禁止手工修改。
> 对比基线：`final`（Phase 1） vs `WORKTREE`（Phase 2）。
> 统计范围：仅 CLI 生产代码（排除 `node_modules/`、`dist/`、`out/`、`test/`）；VSCode 扩展与 DSH 插件单独列出，不混入 CLI 重构增量。

## 1. CLI 代码行数与圈复杂度对比（按「内核 / 装配处 / 插件」拆分）

| 类别 | 文件数（`final` → 当前） | 总行数（`final` → 当前 / 增量） | 有效代码行（`final` → 当前 / 增量） | 圈复杂度总和（`final` → 当前 / 增量） | 函数/方法数 |
|---|---|---|---|---|---|
| 内核（Kernel） | 46 → 55 | 3560 → 3164 (-396) | 2669 → 2471 (-198) | 638 → 615 (-23) | 301 → 242 |
| 装配处（Assembly/Host） | 1 → 7 | 19 → 773 (+754) | 12 → 653 (+641) | 1 → 156 (+155) | 0 → 38 |
| 插件（Plugins） | 0 → 36 | 0 → 1999 (+1999) | 0 → 1660 (+1660) | 0 → 324 (+324) | 0 → 172 |
| **CLI 合计** | **47 → 98** | **3579 → 5936 (+2357)** | **2681 → 4784 (+2103)** | **639 → 1095 (+456)** | **301 → 452** |

## 2. CLI 文件清单与职责（当前版本）

| 类别 | 文件路径 | 总行数 | 有效代码行 | 圈复杂度 | 职责 |
|---|---|---:|---:|---:|---|
| 插件 | `plugins/builtin-commands/src/BuiltinCommand.ts` | 44 | 38 | 4 | Specification for constructing one built-in `Command` instance. |
| 插件 | `plugins/builtin-commands/src/BuiltinCommandsPlugin.ts` | 264 | 251 | 26 | Registers all 19 Phase 1 built-in CLI commands via the `Command` extension point. |
| 插件 | `plugins/builtin-commands/src/index.ts` | 6 | 4 | 1 | Module index.ts |
| 插件 | `plugins/builtin-shapes/src/BuiltinShapesPlugin.ts` | 30 | 26 | 1 | Registers the six Phase 1 built-in shapes through the `ShapeProvider` extension point. |
| 插件 | `plugins/builtin-shapes/src/Circle.ts` | 105 | 90 | 23 | A `<circle>`: centre point plus radius. |
| 插件 | `plugins/builtin-shapes/src/CircleProvider.ts` | 28 | 24 | 2 | `ShapeProvider` for `<circle>` elements. |
| 插件 | `plugins/builtin-shapes/src/Ellipse.ts` | 121 | 106 | 26 | An `<ellipse>`: centre point plus the two radii. |
| 插件 | `plugins/builtin-shapes/src/EllipseProvider.ts` | 29 | 25 | 2 | `ShapeProvider` for `<ellipse>` elements. |
| 插件 | `plugins/builtin-shapes/src/Group.ts` | 50 | 38 | 10 | A `<g>` group: a pure composite node. |
| 插件 | `plugins/builtin-shapes/src/GroupProvider.ts` | 30 | 26 | 4 | `ShapeProvider` for plain `<g>` group containers. |
| 插件 | `plugins/builtin-shapes/src/Line.ts` | 123 | 108 | 26 | A `<line>`: two endpoints, `(x1,y1)` -> `(x2,y2)`. |
| 插件 | `plugins/builtin-shapes/src/LineProvider.ts` | 29 | 25 | 2 | `ShapeProvider` for `<line>` elements. |
| 插件 | `plugins/builtin-shapes/src/Rect.ts` | 121 | 106 | 26 | A `<rect>`: an axis-aligned rectangle defined by its top-left corner and size. |
| 插件 | `plugins/builtin-shapes/src/RectProvider.ts` | 29 | 25 | 2 | `ShapeProvider` for `<rect>` elements. |
| 插件 | `plugins/builtin-shapes/src/TextShape.ts` | 103 | 88 | 22 | A `<text>` element: an anchor point plus the text payload. |
| 插件 | `plugins/builtin-shapes/src/TextShapeProvider.ts` | 27 | 23 | 2 | `ShapeProvider` for `<text>` elements. |
| 插件 | `plugins/builtin-shapes/src/index.ts` | 17 | 15 | 1 | Module index.ts |
| 插件 | `plugins/command-dir/src/DirCommand.ts` | 77 | 54 | 13 | `dir` command plugin (**Client** in the Adapter pattern): lists direct |
| 插件 | `plugins/command-dir/src/DirCommandPlugin.ts` | 62 | 50 | 12 | Plugin registering the `dir` command via the `Command` extension point. |
| 插件 | `plugins/command-dir/src/DirectoryReadError.ts` | 10 | 8 | 1 | Raised by a `DirectoryReader` implementation when listing a directory fails. |
| 插件 | `plugins/command-dir/src/DirectoryReader.ts` | 18 | 9 | 1 | Classification of one direct child entry inside a directory. |
| 插件 | `plugins/command-dir/src/NodeFsDirectoryAdapter.ts` | 52 | 43 | 10 | Adapter pattern **Adapter**: adapts Node.js `node:fs` (`readdirSync` / `Dirent`) |
| 插件 | `plugins/command-dir/src/index.ts` | 9 | 7 | 1 | Module index.ts |
| 插件 | `plugins/command-stats/src/StatsCommand.ts` | 48 | 40 | 8 | `stats` command plugin: counts leaf shapes by type (in first-seen DFS order) |
| 插件 | `plugins/command-stats/src/StatsCommandPlugin.ts` | 20 | 16 | 1 | Plugin registering the `stats` command through the `Command` extension point. |
| 插件 | `plugins/command-stats/src/index.ts` | 6 | 4 | 1 | Module index.ts |
| 插件 | `plugins/shape-box/src/BoxFillAttributeHandler.ts` | 36 | 28 | 4 | `AttributeHandler` propagating `set <boxId> fill <color>` to the internal |
| 插件 | `plugins/shape-box/src/BoxLabelAttributeHandler.ts` | 36 | 28 | 4 | `AttributeHandler` mapping the domain-specific `label` attribute on a `box` |
| 插件 | `plugins/shape-box/src/BoxShape.ts` | 114 | 78 | 26 | Composite `box` container (`<g id="<id>" data-kind="box">`) owning two |
| 插件 | `plugins/shape-box/src/BoxShapePlugin.ts` | 35 | 28 | 3 | `@svgframe/plugin-shape-box`: contributes the `box` composite shape, |
| 插件 | `plugins/shape-box/src/BoxShapeProvider.ts` | 117 | 97 | 21 | `ShapeProvider` for composite `box` shapes (`create box <id> <x> <y> <w> <h> "<label>" ... |
| 插件 | `plugins/shape-box/src/BoxTypeLabelDecorator.ts` | 23 | 15 | 3 | `TreeDecorator` appending `(box)` to `box` container lines in `tree`. |
| 插件 | `plugins/shape-box/src/index.ts` | 10 | 8 | 1 | Module index.ts |
| 插件 | `plugins/tree-star/src/ModifiedStarDecorator.ts` | 137 | 105 | 31 | `modified-star` `TreeDecorator`: appends `*` to lines with unsaved changes. |
| 插件 | `plugins/tree-star/src/TreeStarPlugin.ts` | 27 | 20 | 2 | Plugin registering the stateful `modified-star` `TreeDecorator` and |
| 插件 | `plugins/tree-star/src/index.ts` | 6 | 4 | 1 | Module index.ts |
| 装配处 | `src/host/BuiltinAssembly.ts` | 14 | 9 | 1 | Registers the Phase 1 built-in shapes and built-in commands through the same |
| 装配处 | `src/host/CliApp.ts` | 118 | 97 | 13 | Parsed CLI startup flags selecting assembly mode. |
| 装配处 | `src/host/CodeAssembly.ts` | 22 | 15 | 1 | Code-driven plugin assembly root (Assembly Mode A). |
| 装配处 | `src/host/DuplicateRegistrationError.ts` | 14 | 11 | 1 | Internal signal thrown during staged activation when an extension name collides. |
| 装配处 | `src/host/PluginLoader.ts` | 343 | 301 | 90 | Config-driven dynamic plugin loader (Assembly Mode B). |
| 装配处 | `src/host/PluginRegistrar.ts` | 251 | 218 | 49 | Unified transactional registration and manifest verification pipeline shared |
| 内核 | `src/kernel/cli/CommandDispatcher.ts` | 63 | 51 | 11 | Registry-driven command dispatcher (Extension Point 2). |
| 内核 | `src/kernel/cli/CommandLexer.ts` | 72 | 66 | 20 | Splits one REPL line into command tokens, supporting quotes, escapes and `#` comments. |
| 内核 | `src/kernel/cli/HelpFormatter.ts` | 63 | 50 | 13 | Dynamically renders `help` from the `CommandRegistry`. |
| 内核 | `src/kernel/cli/Repl.ts` | 69 | 58 | 16 | Streams and terminal behaviour injectable for tests (no child processes needed). |
| 内核 | `src/kernel/cli/ShowFormatter.ts` | 14 | 12 | 3 | Renders the `show` display: one shape's parent and attribute details. |
| 内核 | `src/kernel/cli/TreeFormatter.ts` | 100 | 85 | 22 | Renders the `tree` display and applies registered `TreeDecorator` plugins |
| 内核 | `src/kernel/commands/AddToCommand.ts` | 61 | 56 | 12 | `addto <gid> <id>` — moves an existing shape into a container as its last child. |
| 内核 | `src/kernel/commands/BringToFrontCommand.ts` | 26 | 22 | 3 | `front <id>` — moves a shape to the end of its parent's child list. |
| 内核 | `src/kernel/commands/CommandHistory.ts` | 74 | 57 | 11 | The undo/redo stacks of one editor session. |
| 内核 | `src/kernel/commands/CreateCommand.ts` | 52 | 41 | 6 | `create <type> <id> [params…] [in <containerId>]` |
| 内核 | `src/kernel/commands/DeleteCommand.ts` | 24 | 20 | 3 | `delete <id>` — removes a shape (a container removes its whole subtree). |
| 内核 | `src/kernel/commands/DocumentHost.ts` | 10 | 5 | 1 | Minimal storage contract shared between `Editor` and the `commands` layer. |
| 内核 | `src/kernel/commands/EditCommand.ts` | 68 | 47 | 8 | The two user-facing messages a successful command produces. |
| 内核 | `src/kernel/commands/GroupCommand.ts` | 81 | 71 | 16 | `group <newGid> <id1> <id2>…` — collects existing shapes into a new container. |
| 内核 | `src/kernel/commands/MoveCommand.ts` | 56 | 50 | 12 | `move <id> <dx> <dy>` — incremental translation (polymorphic via Composite). |
| 内核 | `src/kernel/commands/ScaleCommand.ts` | 29 | 25 | 4 | `scale <id> <factor>` — multiplies every numeric geometry attribute. |
| 内核 | `src/kernel/commands/SendToBackCommand.ts` | 26 | 22 | 3 | `back <id>` — moves a shape to the front of its parent's child list. |
| 内核 | `src/kernel/commands/SetAttributeCommand.ts` | 76 | 63 | 12 | `set <id> <attr> <value>` — updates an attribute via `AttributeHandler` |
| 内核 | `src/kernel/commands/UngroupCommand.ts` | 51 | 42 | 9 | `ungroup <gid>` — dissolves a container, promoting its children in place. |
| 内核 | `src/kernel/domain/Canvas.ts` | 54 | 35 | 11 | The document root (`<svg>`). |
| 内核 | `src/kernel/domain/CommandError.ts` | 10 | 6 | 1 | Expected user/domain failure surfaced as `error: <message>` by the CLI. |
| 内核 | `src/kernel/domain/Container.ts` | 96 | 66 | 19 | Base class of composite nodes (`g` containers, plugin composites and the canvas root). |
| 内核 | `src/kernel/domain/Document.ts` | 178 | 135 | 41 | Where a detached shape used to live, captured before it was removed. |
| 内核 | `src/kernel/domain/NumberFormat.ts` | 46 | 30 | 9 | Strict finite decimal literal: optional sign, digits with optional fraction. |
| 内核 | `src/kernel/domain/Shape.ts` | 155 | 99 | 33 | One serialisable attribute of a shape, e.g. `['x', '10']`. |
| 内核 | `src/kernel/domain/TextFormat.ts` | 7 | 5 | 1 | Quoting helper used by `tree`, `show` and `set` command feedback. |
| 内核 | `src/kernel/editor/Editor.ts` | 212 | 176 | 43 | Application facade: owns current document, command history, IO boundary locks, |
| 内核 | `src/kernel/editor/EditorApi.ts` | 7 | 2 | 1 | Everything the CLI layer is allowed to ask the editor (ports & adapters). |
| 内核 | `src/kernel/editor/EditorDependencies.ts` | 16 | 14 | 1 | Collaborators injected into the editor by the composition root. |
| 内核 | `src/kernel/extensions/AttributeHandler.ts` | 40 | 14 | 1 | Optional semantic result returned by `AttributeHandler.apply` so `SetAttributeCommand` |
| 内核 | `src/kernel/extensions/Command.ts` | 59 | 37 | 1 | Narrow editor facade exposed to `Command` plugins inside `CommandContext`. |
| 内核 | `src/kernel/extensions/DocumentLifecycleEvent.ts` | 20 | 14 | 1 | Kinds of document lifecycle events published by the kernel editor. |
| 内核 | `src/kernel/extensions/Plugin.ts` | 12 | 5 | 1 | Contract implemented by every plugin module's default export. |
| 内核 | `src/kernel/extensions/PluginContext.ts` | 20 | 12 | 1 | Public registration facade passed to `Plugin.activate(context, options)`. |
| 内核 | `src/kernel/extensions/PluginContractError.ts` | 10 | 6 | 1 | Raised when a plugin registers an extension object that violates an extension |
| 内核 | `src/kernel/extensions/PluginManifest.ts` | 16 | 11 | 1 | The four extension categories tracked in `package.json`'s `contributes`. |
| 内核 | `src/kernel/extensions/ShapeProvider.ts` | 48 | 22 | 1 | Capability passed to `ShapeProvider.create` so composite shape plugins (like `box`) |
| 内核 | `src/kernel/extensions/SvgElementNode.ts` | 11 | 7 | 1 | Read-only structural view of an XML element exposed to `ShapeProvider.deserialize` |
| 内核 | `src/kernel/extensions/TreeDecorator.ts` | 27 | 12 | 1 | Read-only context for one line rendered by `TreeFormatter`. |
| 内核 | `src/kernel/io/FileAccessError.ts` | 15 | 10 | 1 | Raised by a `FileGateway` when a file cannot be read or written. |
| 内核 | `src/kernel/io/FileGateway.ts` | 8 | 4 | 1 | Port abstracting the file system, so the editor can be tested in memory. |
| 内核 | `src/kernel/io/FileSystemGateway.ts` | 22 | 19 | 4 | `FileGateway` adapter over `node:fs`. |
| 内核 | `src/kernel/io/ParsedSvg.ts` | 7 | 5 | 1 | Result of parsing an SVG file: a fresh document plus non-fatal warnings. |
| 内核 | `src/kernel/io/SvgParser.ts` | 228 | 199 | 58 | SVG descriptive elements carrying no drawable geometry, skipped during read. |
| 内核 | `src/kernel/io/SvgParserPort.ts` | 6 | 4 | 1 | Port used by the editor to turn SVG text into a document. |
| 内核 | `src/kernel/io/SvgWriter.ts` | 84 | 68 | 13 | Polymorphic SVG serialiser (`SvgWriterPort`). |
| 内核 | `src/kernel/io/SvgWriterPort.ts` | 6 | 4 | 1 | Port used by the editor to serialise a document to SVG text. |
| 内核 | `src/kernel/io/XmlElement.ts` | 51 | 34 | 9 | A minimal XML element produced by `XmlParser`. |
| 内核 | `src/kernel/io/XmlParser.ts` | 272 | 254 | 69 | Strict minimal XML parser for SVG documents. |
| 内核 | `src/kernel/registry/AttributeHandlerRegistry.ts` | 95 | 78 | 27 | Registry and conflict resolver for `AttributeHandler` extensions (Extension Point 4). |
| 内核 | `src/kernel/registry/CommandRegistry.ts` | 50 | 38 | 15 | Registry of CLI commands (Extension Point 2). |
| 内核 | `src/kernel/registry/DocumentEventBus.ts` | 25 | 18 | 4 | In-memory synchronous event hub allowing plugins (such as `modified-star`) |
| 内核 | `src/kernel/registry/KernelRegistries.ts` | 17 | 12 | 1 | Aggregates the four extension point registries and lifecycle event bus owned |
| 内核 | `src/kernel/registry/ShapeFactory.ts` | 157 | 124 | 38 | A freshly created shape plus the optional `in <containerId>` clause. |
| 内核 | `src/kernel/registry/TreeDecoratorRegistry.ts` | 62 | 49 | 17 | Registry of `TreeDecorator` extensions (Extension Point 3). |
| 装配处 | `src/main.ts` | 11 | 2 | 1 | Top-level CLI entry point. |

## 3. VSCode 扩展代码统计（独立列出，不计入 CLI 增量）

合计：6 个文件，总行数 455，有效代码行 371，圈复杂度 95。

| 文件路径 | 总行数 | 有效代码行 | 圈复杂度 | 职责 |
|---|---:|---:|---:|---|
| `vscode-svg-extension/src/SvgBadgeMatcher.ts` | 24 | 16 | 5 | Pure badge eligibility matcher for Explorer items, decoupled from the |
| `vscode-svg-extension/src/SvgDocumentSymbolProvider.ts` | 56 | 48 | 12 | Adapter bridging the editor-agnostic `SvgOutlineParser` to VSCode's native |
| `vscode-svg-extension/src/SvgFileDecorationProvider.ts` | 41 | 29 | 7 | Provides the `[]` badge next to `.svg` files in the VSCode Explorer. |
| `vscode-svg-extension/src/SvgOutlineNode.ts` | 50 | 39 | 8 | A single SVG element node produced by `SvgOutlineParser` with exact UTF-16 |
| `vscode-svg-extension/src/SvgOutlineParser.ts` | 260 | 225 | 61 | Pure TypeScript recursive-descent XML/SVG parser tailored for IDE outline |
| `vscode-svg-extension/src/extension.ts` | 24 | 14 | 2 | VSCode extension entry point. |

## 4. DeepSeek Harness (dsh) 插件代码统计（独立列出，不计入 CLI 增量）

合计：5 个文件，总行数 573，有效代码行 483，圈复杂度 90。

| 文件路径 | 总行数 | 有效代码行 | 圈复杂度 | 职责 |
|---|---:|---:|---:|---|
| `dsh-plugin/src/CheckpointStore.ts` | 171 | 142 | 32 | Memento-based file checkpoint store for safe agent rollback. |
| `dsh-plugin/src/CordisTypes.ts` | 54 | 38 | 1 | Structural TypeScript interfaces compatible with DeepSeek Harness (`dsh`) |
| `dsh-plugin/src/GuardCheckpointPlugin.ts` | 181 | 159 | 31 | DeepSeek Harness (Cordis) plugin controller wiring: |
| `dsh-plugin/src/GuardPolicyEngine.ts` | 135 | 116 | 25 | Rule-based pre-execution guard evaluating agent tool invocations against |
| `dsh-plugin/src/index.ts` | 32 | 28 | 1 | Standard Cordis plugin entry point invoked by DeepSeek Harness. |
