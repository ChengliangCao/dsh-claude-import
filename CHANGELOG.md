# Changelog

## 0.2.0 — DSH 0.3.0 SessionData 迁移

- 适配 DSH 0.3.0 的 SessionData/SessionStore API：`Session.create` 已移除；
- 改用 `ctx.sessionData.create/open` 与 `checkSessionLog` 完成 seed 校验、持久化与恢复；
- 兼容探测更新为检查 `checkSessionLog` 等新 API；
- 回归测试覆盖 DSH 0.3.0 的导入、重复检测、冷启动回放；
- 0.2.2-rc.3 / 0.2.2-rc.5 请继续使用 0.1.4。

## 0.1.4 — DSH 自动兼容

- 不再写死 DSH 版本；启动时读取当前版本并探测 Session/Storage/Schema API；
- 已验证版本（0.2.2-rc.3 / 0.2.2-rc.5）静默加载；
- 未知版本在必需 API 全部存在时以警告模式加载；
- 缺少必需 API 时给出精确错误，避免不兼容版本静默运行；
- 支持 DSH 自动更新后的连续升级。

## 0.1.2 — P0

- 将导入入口从侧栏移到 **Settings → 导入**；
- Claude / ChatGPT 两个分区，ChatGPT 标注“即将支持”；
- 修复 Settings 页因 `/limits` 失败而不渲染的问题：先渲染页面，再显示错误与重试；
- 修复 Desktop 下 API 基址：使用 `document.baseURI`，保留 `dsh-app://app` 的 Host 转发；
- exact Fetch route 生命周期交给 `ctx.effect`，卸载/重装后正确注销；
- 为全部导入路由声明 `requestBody`（GET/POST buffered，preview streaming），修复 HTTP 桥返回 400；
- 跳过仅有附件占位、无可见正文的空壳对话；
- 新增真实 HTTP 桥、Settings 页面、分支与规模测试。

## 0.1.0 — P0（初始）

- 解析 Claude `conversations.json`，按每个分叉点创建时间最晚的子消息选择主路径；
- 导入为 DSH 原生 Session；
- 预览、进度、导入报告、分支报告；
- 同 Workspace 去重；
- owner-only 导入路由。
