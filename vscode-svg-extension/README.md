# SVG Badge & Outline — VSCode 扩展（Lab1 Phase 2 第一部分）

本扩展实现任务书 A.1 与 A.2 要求：
1. **SVG 文件标记（A.1）**：在 Explorer 中为 `.svg` 普通文件右侧显示 `[]` 标记，不修改文件名与内容，非 SVG 文件及同名 `.svg` 目录不加标记。
2. **SVG 大纲（A.2）**：打开 `.svg` 文本文件后，在 VSCode 原生 Outline 视图展示嵌套层级（有 `id` 显示 `标签名#id`，无 `id` 显示 `标签名`），点击定位到对应源码行；编辑时实时更新；XML 不完整时清空大纲且扩展不崩溃。

## 安装依赖与编译测试

```bash
cd vscode-svg-extension
npm install
npm run build
npm test
```

## 在 VSCode 中运行调试（Extension Development Host）

1. 用 VSCode 打开 `vscode-svg-extension` 目录：
   ```bash
   code vscode-svg-extension
   ```
2. 按 `F5`（或运行调试配置 **Run SVG Extension**），VSCode 将自动构建并启动新的 Extension Development Host 窗口，打开内置示例目录 `vscode-svg-extension/examples/`。
3. 验证效果：
   - **Explorer 视图**：`flowchart.svg` 与 `folder.svg/inner.svg` 右侧显示 `[]` 标记；`notes.txt` 与目录 `folder.svg` **没有** `[]` 标记。
   - **Outline 视图**：打开 `flowchart.svg`，展开左侧 Outline 面板，依次可见 `svg` → `g#flowchart` → `g#node1`（`rect#start`、`text`）、`g#node2`（`rect#node2-rect`、`text#node2-label`）、`line#arrow1`、`circle`。
   - **点击定位与编辑更新**：点击 `rect#start` 光标跳转到第 5 行源码；新增/修改元素后大纲即时更新；删除闭合标签制造不完整 XML 时大纲自动清空且无弹窗报错，补全后恢复。

## 直接从命令行启动测试窗口

```bash
code --extensionDevelopmentPath="$(pwd)/vscode-svg-extension" "$(pwd)/vscode-svg-extension/examples"
```
