# Lab1 Phase 2 第一部分：VSCode 插件实践报告

> 对应任务书 `phase_cli_2-研-1.md` 第一部分（A.1 SVG 文件标记、A.2 SVG 大纲、A.3 分析与提交）。  
> 扩展源码目录：[`vscode-svg-extension/`](../vscode-svg-extension/)｜示例文件目录：[`example/`](../example/) 与 [`vscode-svg-extension/examples/`](../vscode-svg-extension/examples/)。

---

## 1. 功能实现与真实运行效果

### 1.1 A.1 SVG 文件标记（`SvgFileDecorationProvider`）

- **目标**：在 VSCode Explorer 中为 `.svg` 普通文件右侧显示 `[]` 标记；仅作为界面附加装饰，不修改文件名或文件内容；非 SVG 文件与目录（含同名 `.svg` 目录）不加标记。
- **实现要点**：
  - 核心判定与 VSCode API 解耦：[`vscode-svg-extension/src/SvgBadgeMatcher.ts`](../vscode-svg-extension/src/SvgBadgeMatcher.ts) 校验路径扩展名为 `.svg`（不区分大小写且排除裸 `.svg` 隐藏文件）并且类型为普通文件。
  - 提供者实现：[`vscode-svg-extension/src/SvgFileDecorationProvider.ts`](../vscode-svg-extension/src/SvgFileDecorationProvider.ts) 实现 `vscode.FileDecorationProvider`，先经 `SvgBadgeMatcher.hasSvgExtension(uri.path)` 快速过滤，再异步调用 `vscode.workspace.fs.stat(uri)` 确认 `(stat.type & vscode.FileType.File) !== 0 && (stat.type & vscode.FileType.Directory) === 0`，最后返回只读值对象 `new vscode.FileDecoration('[]', 'SVG file')`。

![Explorer 中的 SVG 文件 [] 标记实机效果](images/vscode-svg-badge.png)

*图 1.1（A.1 实机运行效果）：在 `example/` 工作区中，普通 `.svg` 文件（`flowchart.svg`、`simple.svg` 以及子目录中的 `inside.svg`）右侧均显示 `[]`；普通文本文件 `notes.txt` 与以 `.svg` 结尾的目录 `dir-named.svg` 均未附加标记，实际文件名与内容完全不变。*

---

### 1.2 A.2 SVG 大纲视图（`SvgDocumentSymbolProvider`）

- **改造前对 VSCode 原生行为的观察**：
  1. 在未安装专用 XML/SVG 语言服务扩展的原生 VSCode 中，打开 `.svg` 文本文件时默认按 `xml` 语言高亮，原生的 **Outline（大纲）** 视图提示无符号（`No symbols found`）。
  2. 此外，实机验证还观察到：若用户本机安装了自定义 Webview 预览扩展（如 `cweijan.vscode-office` 的 Office Viewer）接管 `.svg` 的默认打开方式，由于自定义 Webview 不是 `vscode.TextDocument` 文本编辑器，VSCode 大纲面板会提示「当前编辑器无法提供大纲信息」且不会触发 `DocumentSymbolProvider`；将其切回原生文本编辑器（`workbench.editorAssociations: { "*.svg": "default" }`）后，原生大纲立即由已注册的 `DocumentSymbolProvider` 驱动。
- **实现要点**：
  - 独立解析器 [`vscode-svg-extension/src/SvgOutlineParser.ts`](../vscode-svg-extension/src/SvgOutlineParser.ts)：递归下降解析任意合法 SVG/XML（支持 XML 声明、注释、DOCTYPE、CDATA、自闭合标签、命名空间前缀、UTF-8 BOM），为每个元素记录精确 UTF-16 源码偏移范围 `startOffset..endOffset`（完整元素范围）与 `selectionStartOffset..selectionEndOffset`（起始标签名范围），严格保证 VSCode 的 `range.contains(selectionRange)` 不变量。
  - 节点命名 [`vscode-svg-extension/src/SvgOutlineNode.ts`](../vscode-svg-extension/src/SvgOutlineNode.ts)：存在非空 `id` 属性时显示 `<标签名>#<id>`（如 `g#card`、`rect#frame`、`ellipse#badge-dot`）；无 `id` 或 `id=""` 时仅显示 `<标签名>`（如 `svg`、`text`、`ellipse`）。
  - 容错与热更新：[`vscode-svg-extension/src/SvgDocumentSymbolProvider.ts`](../vscode-svg-extension/src/SvgDocumentSymbolProvider.ts) 注册选择器 `{ pattern: '**/*.svg' }` 并调用 `parser.parseSafe(document.getText())`。编辑内容时 VSCode 自动重新请求符号树；XML 不完整或语法出错时捕获异常并返回 `[]`（暂时清空大纲，绝不抛未捕获异常或使扩展崩溃）。

![SVG 原生大纲嵌套层级与无 id 元素源码定位实机效果](images/vscode-svg-outline.png)

*图 1.2（A.2 实机运行效果 — 嵌套层级与源码定位）：打开 `simple.svg`，左侧大纲完整呈现 `svg` → `rect#bg`、`g#card`（嵌套 `rect#frame` 与无 `id` 的 `text`）；点击无 `id` 节点 `text` 后，右侧编辑器自动定位并高亮第 5 行 `<text x="140" y="105">无 id 文本节点示例</text>`，顶部面包屑同步显示 `simple.svg > svg > g#card > text`。*

![编辑更新前：移除 id 后大纲实时更新为 ellipse](images/vscode-svg-outline-edit-before.png)

*图 1.3（A.2 编辑实时更新 — 删除 `id`）：编辑 `inside.svg` 删去第 3 行 `<ellipse>` 的 `id` 属性后，左侧大纲无需保存即自动刷新为 `svg` → `g#nested-group` → `ellipse`、`text`。*

![编辑更新后：补回 id 后大纲实时更新为 ellipse#badge-dot](images/vscode-svg-outline-edit-after.png)

*图 1.4（A.2 编辑实时更新 — 添加 `id`）：在第 3 行补回 `id="badge-dot"` 后，大纲与面包屑立即实时更新为 `ellipse#badge-dot`，并保持精准行定位。*

---

## 2. A.3 架构与设计模式分析

### 2.1 VSCode 与插件的职责划分、注册与调用过程

VSCode 扩展机制是典型的**微内核 + 控制反转（IoC / Hollywood Principle）**架构：插件从不主动渲染 Explorer 或 Outline，也不监听全局文件树绘制事件，而是把实现类注册到宿主扩展点，由 VSCode 按需调度并管理生命周期。

```text
VSCode 宿主（Host / 微内核）                        svg-outline-badge 插件
────────────────────────────────                  ───────────────────────────────────
1. 启动时解析扩展 package.json
   读取 activationEvents:
   ["onStartupFinished", "onLanguage:xml"]
2. 满足激活事件，加载 out/extension.js
   调用 activate(context)  ────────────────────▶  3. extension.ts::activate(context)
                                                     ├─ new SvgFileDecorationProvider()
                                                     ├─ new SvgDocumentSymbolProvider()
                                                     ├─ vscode.window.registerFileDecorationProvider(...)
                                                     ├─ vscode.languages.registerDocumentSymbolProvider(
                                                     │      { pattern: '**/*.svg' }, symbolProvider)
                                                     └─ 将返回的 Disposable 推入 context.subscriptions
4. Explorer 渲染可见条目时按需拉取  ────────────▶  5. provideFileDecoration(uri)
   ◀── 返回 FileDecoration('[]', 'SVG file')         ├─ SvgBadgeMatcher.hasSvgExtension(uri.path)
       或 undefined（非 SVG / 目录）                  └─ vscode.workspace.fs.stat(uri) 排除目录
6. 用户打开或编辑 *.svg 文本文件时
   VSCode 自动防抖并回调  ──────────────────────▶  7. provideDocumentSymbols(document)
   ◀── 返回 DocumentSymbol[]（含层级与 Range）        ├─ SvgOutlineParser.parseSafe(document.getText())
       或 []（XML 暂不完整时清空大纲）                └─ 映射 UTF-16 offset 为 document.positionAt()
8. 用户点击大纲节点
   VSCode 直接依据 selectionRange 移动光标与滚动视口（插件无需参与跳转逻辑）
9. 扩展禁用或窗口关闭时
   VSCode 自动遍历 context.subscriptions ────────▶  10. 调用各 Disposable.dispose() 释放注册项与 EventEmitter
```

| 维度 | VSCode 宿主职责 | 插件职责 |
|---|---|---|
| **生命周期** | 延迟按需激活（`activationEvents`）、管理 `ExtensionContext`、卸载时统一回收 `Disposable` | 导出 `activate(context)` / `deactivate()`，将所有注册句柄登记到 `context.subscriptions` |
| **Explorer 装饰** | 遍历工作区文件树、调度并发查询、将装饰元数据合成到文件行与标签页标题右侧 | 仅根据 `Uri` 判断是否普通 `.svg` 文件并返回不可变 `FileDecoration` 元数据，绝不改写文件 |
| **Outline 大纲** | 维护大纲视图 UI、监听 `TextDocument` 变更并防抖触发重算、处理节点展开/排序/点击跳转与面包屑同步 | 解析文本生成符号层级与起止 `Range`/`selectionRange`；处理不完整 XML 时返回 `[]` 防止崩溃 |

---

### 2.2 文件装饰与经典 Decorator、Adapter 模式的对应关系和差异

#### （1）与经典 GoF Decorator（装饰器）模式的对比

| 比较维度 | 经典 GoF Decorator 模式 | VSCode `FileDecorationProvider` 机制 |
|---|---|---|
| **意图（共同点）** | 不修改原对象类/数据本身，在运行期动态附加额外表现或职责 | 不修改文件名与文件内容，在 Explorer / Tab 上动态叠加 `[]` 视觉标记 |
| **接口与继承关系（核心差异）** | 装饰者与被装饰者实现**同一个抽象组件接口**（`Decorator implements Component`），对调用方透明 | `SvgFileDecorationProvider` **不实现**树节点接口，也不包裹 `TreeItem`；它实现的是独立的提供者接口 `FileDecorationProvider` |
| **对象组合方式（核心差异）** | 递归单链包裹（`new BorderDecorator(new BadgeDecorator(fileNode))`），后加的装饰者持有前一层对象引用 | **宿主集中组合（Registry + Pull-based Strategy）**：VSCode 维护多个独立的 `FileDecorationProvider` 列表，渲染某 `Uri` 时分别拉取返回的 `FileDecoration` 值对象并由 UI 层统一合成 |
| **多插件协作优势** | 链式包裹需要装配方知晓组合顺序，难以让互不知情的第三方插件动态叠加 | Git 状态装饰（`M`/`U`）、错误波浪线装饰与本插件的 `[]` 装饰彼此完全无感知、可独立启停 |

结论：VSCode 文件装饰在**业务效果**上对应 Decorator 的“无侵入附加修饰”思想，但在**结构实现**上属于「**宿主拉取式元数据提供者（Provider / Extension Point + Value Object）**」，而非 GoF 同接口递归包装的 Decorator。

#### （2）与经典 GoF Adapter（适配器）模式的对应

本扩展在两个边界显式采用了**对象适配器模式**，使全部核心逻辑脱离 `vscode` 运行时、可在纯 Node 环境下独立测试：

| 适配器角色 | SVG 大纲（A.2） | SVG 文件标记（A.1） |
|---|---|---|
| **Target（宿主期望接口）** | `vscode.DocumentSymbolProvider`（输出 `vscode.DocumentSymbol[]` 与 `vscode.Range`） | `vscode.FileDecorationProvider`（入参 `vscode.Uri`，输出 `vscode.FileDecoration`） |
| **Adaptee（纯领域实现）** | `SvgOutlineParser` / `SvgOutlineNode`（纯字符串解析，输出 UTF-16 字符偏移树） | `SvgBadgeMatcher`（纯路径字符串 + `isRegularFile: boolean` 判定） |
| **Adapter（适配类）** | `SvgDocumentSymbolProvider`：组合持有 `SvgOutlineParser`，通过 `document.positionAt(offset)` 将偏移量转换为 `vscode.Range` 并映射 `vscode.SymbolKind` | `SvgFileDecorationProvider`：调用 `vscode.workspace.fs.stat(uri)` 转为 `isRegularFile` 布尔值，委托 `SvgBadgeMatcher.shouldDecorate()` 后包装为 `vscode.FileDecoration` |
| **Client（调用方）** | VSCode 语言特性调度器（Outline / Breadcrumbs） | VSCode Explorer / Tabs 渲染管线 |

---

### 2.3 Phase 1 解析、模型与遍历代码的复用性评估

结合 Phase 1 源码（tag `final` 中的 `src/io/XmlParser.ts`、`src/io/XmlElement.ts`、`src/io/SvgParser.ts`、`src/domain/Document.ts`、`src/domain/Shape.ts`、`src/cli/TreeFormatter.ts`）逐模块评估如下：

| Phase 1 模块 | 复用结论 | 详细技术原因 |
|---|---|---|
| `src/io/XmlParser.ts` & `XmlElement.ts` | **算法骨架可借鉴，源码无法原样直接复用** | ① **缺少源码位置 span**：`XmlElement` 仅保存 `name`/`attributes`/`children`/`text`，没有 `startOffset`/`endOffset`/`selectionStartOffset`/`selectionEndOffset`，无法生成 VSCode 大纲点击跳转所需的 `vscode.Range`。<br>② **UTF-8 BOM 切片导致偏移错位**：Phase 1 的 `XmlParser.parse()` 在入口执行 `xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml`，直接切掉首字符会使后续所有偏移量相对 `TextDocument.getText()` 左偏 1 位（本扩展 `SvgOutlineParser` 修正为推进游标 `index = 1` 而不切片）。<br>③ **耦合 CLI 错误类型**：`XmlParser` import 了 CLI 领域层的 `CommandError`，且未提供面向实时编辑的静默降级接口（本扩展新增 `parseSafe()` 在不完整 XML 时返回 `[]`）。 |
| `src/io/SvgParser.ts` | **不可复用** | ① **受限白名单模型**：Phase 1 `SvgParser` 只识别 6 种 CLI 图形（`rect`/`circle`/`ellipse`/`line`/`text`/`g`）并严格校验必需几何属性，遇到真实 SVG 中常见的 `<path>`、`<polygon>`、`<defs>`、`<linearGradient>`、`<style>` 或缺省属性会直接报错拒绝；而 VSCode 大纲必须无损展示任意合法 SVG 标签。<br>② **伪造缺失 ID**：Phase 1 `SvgParser` 会为无 `id` 元素自动分配 `rect1`/`rect2` 并产生警告，违背 A.2「无 `id` 时仅显示标签名」的要求。 |
| `src/domain/Document.ts` & `Shape` 层次 | **不可复用** | 领域模型服务于编辑器的几何计算（`translate`/`scaleGeometry`）、全局唯一 ID 索引与 Memento 撤销快照，不包含任何源码行列/偏移元数据，且强制全局 ID 唯一（而用户在编辑器中临时输入重复 `id` 时大纲仍应正常展示节点，不应崩溃）。 |
| `src/cli/TreeFormatter.ts` 遍历逻辑 | **DFS 遍历结构同构，渲染代码不可直接复用** | 两者均为前序递归深度优先遍历（根 → 容器 → 子节点），但目标载体完全不同：CLI 拼接 ASCII 树线（`├── `/`└── `）与列对齐文本，VSCode 构造嵌套的 `vscode.DocumentSymbol` 对象树。 |

---

## 3. 安装、构建、测试与启动步骤

### 3.1 编译与自动化单元测试

```bash
cd vscode-svg-extension
npm install
npm run typecheck    # TypeScript 严格模式类型检查
npm run build        # 输出 CommonJS 产物至 vscode-svg-extension/out/
npm test             # 运行 6 项独立单元测试
```

测试文件 [`vscode-svg-extension/test/extension.test.mts`](../vscode-svg-extension/test/extension.test.mts) 覆盖范围：
1. A.1 常规 `.svg` 文件（含大小写 `.SVG`、Windows/POSIX 路径）正确命中 `[]`；
2. A.1 非 SVG 文件（`.txt`/`.md`）、裸 `.svg` 隐藏文件及名为 `folder.svg` 的目录不加标记；
3. A.2 嵌套分组（`svg` → `g#flowchart` → `g#node1`/`g#node2`）、有 `id` 与无 `id` 元素（`text`/`circle`）精确行号定位，并验证 `range` 包含 `selectionRange` 的嵌套不变量；
4. A.2 文档编辑新增元素后重新解析立即更新大纲；
5. A.2 8 种不完整/畸形 XML（空串、截断标签、标签不匹配、未闭合引号、未闭合注释、非 `<svg>` 根、重复属性）均返回 `[]` 且零异常崩溃；
6. A.2 UTF-8 BOM 精确偏移、注释、DOCTYPE、CDATA、命名空间前缀（`svg:g`）及空属性 `id=""`。

### 3.2 打包安装到本地 VSCode 或以调试窗口启动

- **方式一：打包为 `.vsix` 并正式安装到本地 VSCode**
  ```bash
  cd vscode-svg-extension
  npx @vscode/vsce package --allow-missing-repository --no-dependencies
  code --install-extension svg-outline-badge-0.1.0.vsix --force
  code ../example
  ```
- **方式二：使用 Extension Development Host 无污染调试运行**
  ```bash
  code --disable-extensions --extensionDevelopmentPath="$(pwd)/vscode-svg-extension" "$(pwd)/example"
  ```
  或用 VSCode 打开 `vscode-svg-extension/` 目录直接按 `F5` 运行内置调试配置 `Run SVG Extension`。

> **提示**：若本机安装了接管 `.svg` 预览的第三方插件（如 `cweijan.vscode-office`），[`example/.vscode/settings.json`](../example/.vscode/settings.json) 已配置 `"workbench.editorAssociations": { "*.svg": "default" }` 确保默认使用原生文本编辑器打开以触发原生大纲视图。
