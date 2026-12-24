# DSH Claude Import

把 **Claude 官方数据导出**中的对话导入为 **DeepSeek Harness（DSH）原生 Session** 的插件。

目标版本：DSH Desktop `0.3.0-rc.5`（0.2.2-rc.3 / 0.2.2-rc.5 请使用 0.1.4）；其他版本会在启动时探测必需 API，兼容时以警告模式加载。解析器与导入插件独立实现，MIT。

> 当前状态：**P0 / v0.2.0（DSH 0.3.0-rc.5）**。已通过 27 项单元测试、构建、真实 DSH 集成测试与 62MB 合成导出规模测试。

## 功能

- 在 **Settings → 导入** 中选择 Claude 导出的 `conversations.json`；
- 选择目标 Workspace，先预览再导入；
- 每条有内容对话写入一个 DSH 原生 Session；
- 保留标题、时间、user/assistant 角色、assistant reasoning；
- 可配对的历史工具调用/结果以原生记录保留，无法可靠配对时降级为文本；
- 每个分叉点选择创建时间最晚的直接子消息作为主路径，并输出分支报告；
- 跳过空壳：无消息的对话、仅有附件占位而没有可见正文的对话；
- 下载导入报告与分支报告；
- 同一 Workspace 按 Claude 对话 ID 去重；重复导入不会新增 Session；
- 仅 owner 可访问导入路由；全部本地处理。

## 环境

- DeepSeek Harness Desktop `0.3.0-rc.5`
- Node.js 24+
- pnpm 11+
- macOS（`test:dsh` 需要本机安装 DSH；构建/单测可跨平台）

## 下载安装（推荐）

无需自己构建：

1. 从 [GitHub Releases](https://github.com/ChengliangCao/dsh-claude-import/releases) 下载 `dsh-claude-import-0.2.0.tgz`；
2. 打开 DSH → **Plugins → Add plugin**，选择该 `.tgz`；
3. 完整退出并重开 DSH；
4. 打开 **Settings → 导入**。

若界面只接受目录：把 `.tgz` 解压，选择里面的 `package` 目录。

> 这是 DSH 插件包，不是独立桌面软件。  
> `0.2.0` 对应 DSH `0.3.0-rc.5`；DSH `0.2.2-rc.3 / rc.5` 请下载 `0.1.4` release。

## 构建与测试

```sh
pnpm install --frozen-lockfile
npm run typecheck
npm run build
npm test
npm run test:scale
# 需要本机 DSH Desktop：
npm run test:dsh
```

- `test:scale`：生成约 62MB 的合成导出，检查预览、进度、计数与写入流程；
- `test:dsh`：用本机 DSH Electron runtime、临时 Workspace、真实 JSONL 与 storage 服务检查权限、导入、卸载与冷启动回放；
- 其他 DSH 安装位置可设置 `DSH_NODE_EXECUTABLE` 与 `DSH_INSTALL_DIR`。

## 从源码构建后安装

1. 构建；
2. 在 DSH 中打开 **Plugins → Add plugin**，选择：

   ```
   packages/claude-import
   ```

3. 若 DSH 提示刷新/重启，按提示完成；升级后需完整退出并重开 Desktop；
4. 打开 **Settings → 导入**，选择 `conversations.json` 与目标 Workspace；
5. 先预览，确认数量后再导入。

## 合成样例验收

[`fixtures/conversations.sample.json`](fixtures/conversations.sample.json) 的预期：

- 可导入：**3**
- 空壳：**1**
- 主路径消息：**6 + 4 + 2 = 12**
- 有分支的对话：**1**
- 分叉点：**1**
- Branch Demo 的选中叶子：`b4b`

重复导入同一样例：3 条 duplicate、1 条空壳、新增 0 个 Session。

## 限制

- Claude 导出**不包含 Project 内的线程与 Library 文件**；本插件只导入 `conversations.json` 中的对话；
- Claude 导出**不包含附件字节**：附件只保留名称/类型占位；
- Claude 导出**没有 model 字段**：历史 assistant 消息的来源统一标记为 `claude-export`；
- 导入的是每个分叉点创建时间最晚的**主路径**，不是同一 Session 内的分支树；
- 仅支持 JSON（`conversations.json`），不支持直接上传整个导出 ZIP；
- 未实现 Memory / Projects（后续阶段）。

## 隐私

- 解析与导入全部在本地完成；
- 不上传对话内容、附件或 API Key；
- 导入器错误日志不会写入消息正文与工具参数；
- 导出的两份报告可能包含对话标题与正文摘要，分享前请自行检查。

## 结构

```
packages/claude-parser/   纯解析器：校验、分支选择、消息归一化
packages/claude-import/   DSH bundle：Host 导入服务 + Settings 导入页
fixtures/                 合成验收样例
docs/                     Claude 导出格式说明
```

## License

MIT。独立实现；未复制 Cherry Studio（AGPLv3）代码。
