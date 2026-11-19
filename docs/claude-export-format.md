# Claude 导出 JSON 格式摘要

> 基于 Claude 官方数据导出（`conversations.json`）的公共格式整理。
> 真实导出文件通常约 60MB；建议用合成样例做开发与测试，不要提交真实数据。

## 顶层

`conversations.json` 是数组，每项一条对话：

```json
{
  "uuid": "string",
  "name": "string",
  "summary": "string",
  "created_at": "ISO8601",
  "updated_at": "ISO8601",
  "account": { "uuid": "string" },
  "chat_messages": [ ... ]
}
```

## 消息

```json
{
  "uuid": "string",
  "text": "string",
  "content": [
    { "type": "text", "text": "..." },
    { "type": "thinking", "thinking": "..." },
    { "type": "tool_use", "name": "...", "input": {} },
    { "type": "tool_result", "content": ... },
    { "type": "image", ... },
    { "type": "document", ... }
  ],
  "sender": "human" | "assistant",
  "created_at": "ISO8601",
  "updated_at": "ISO8601",
  "attachments": [],
  "files": [],
  "parent_message_uuid": "string"
}
```

## 结构特点

- 没有 `model` 字段，无法还原每条回复的模型；
- 没有“当前活动分支”标记，需要按启发式选择主路径；
- 消息树通过 `parent_message_uuid` 构成；一个父消息可有多个子消息（分支）；
- 空壳：`chat_messages` 为空，或所有内容块都没有可见正文；
- 附件只有元数据，没有文件字节；
- Project 内的线程与 Library 文件不在 `conversations.json` 中。

## 主路径选择

对每个分叉点，选择 `created_at` 最晚的直接子消息；时间相同时按消息 ID 稳定排序；一直走到叶子。导出没有“当前分支”标记，因此这只是近似：如果用户曾切回旧分支，选择可能与其 UI 显示不同。导入预览会显示所选路径末条消息时间，供人工核对。
