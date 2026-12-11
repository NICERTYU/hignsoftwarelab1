# dsh-guard-checkpoint

**DeepSeek Harness (`dsh`) 安全护栏与文件检查点回滚插件**（Lab1 Phase 2 第三部分）。

## 设计动机

在使用自主 Coding Agent（如 DeepSeek Harness）执行重构、脚本与批量文件修改时，最常见的两个痛点是：
1. **高危操作误执行**：模型可能意外生成破坏性命令（`rm -rf /`、`git push --force`、`git reset --hard`）或改写敏感凭据文件（`.env`、`*.key`、`.git/config`）。
2. **多轮修改难以回退**：当 Agent 连续多轮修改了多个文件却走入死胡同时，缺乏类似编辑器 Undo 的“按工具调用步一键回滚”机制。

`dsh-guard-checkpoint` 基于 DeepSeek Harness 的 **Cordis 微内核**（`apply(ctx, config)` + `ctx.effect` 可逆副作用 + `ctx.tools.guard` + `ctx.tools.register` + `ctx.on` 事件总线）将 **拦截护栏** 与 **Memento 文件检查点** 组合为一个开箱即用的安全插件。

## 核心能力

| 扩展机制 | 能力 |
|---|---|
| `ctx.tools.guard(...)` | 执行前拦截高危 Shell 命令与敏感路径写入，返回 `allow` / `confirm` / `deny` 并记入审计日志 |
| `ctx.on('tools/pre-execute', ...)` | 在 `write_file` / `edit_file` / `delete_file` / `patch_file` 执行前自动创建轻量 Memento 文件快照 |
| `checkpoint_create` | 模型或用户显式创建命名检查点 |
| `checkpoint_list` | 列出所有检查点与护栏审计统计（总检查数 / 拦截数） |
| `checkpoint_diff` | 对比指定检查点与当前工作区的文件变更（`MODIFIED` / `ADDED` / `DELETED` / `UNCHANGED`） |
| `checkpoint_rollback` | 原子回滚到指定检查点（恢复被改写的旧文件，并自动删除检查点之后新建的冗余文件） |
| `ctx.effect(...)` | 插件热卸载/停用时自动反注册全部工具、护栏中间件与事件监听器，零状态泄漏 |

## 安装与配置（DeepSeek Harness）

```bash
# 通过 DSH CLI 安装（开源发布至 npm / GitHub dsh-plugin 主题后）
dsh plugin --profile web add dsh-guard-checkpoint
```

或使用本目录的 `cordis.patch.yml` 以 `--patch` 方式本地挂载调试。

## 本地验证测试

```bash
cd dsh-plugin
npm test
```
