# 导入 Claude 对话

DeepSeek Harness Desktop 0.2.2-rc.3 / 0.2.2-rc.5 的本地 Host + Client bundle；其他版本启动时探测必需 API，兼容则以警告模式加载。先按[仓库说明](../../README.md)构建，在 Plugins → Add plugin 选择本目录。通过 Plugins 禁用或移除可撤下导入入口，历史 Session 由 DSH 持久化服务保留。

在 Settings → 导入的“从 Claude 导入”分区上传解压后的 conversations.json，选择工作区并预览。Host 在每个分叉选择创建时间最晚的直接子消息，同时间按消息 ID 升序决定。Claude 导出没有标明当前活动分支，预览中的末条时间可用来核对选择。确认导入后保存两份 JSON 报告。分支报告包含其他叶子的 ID 和最多 60 个可见正文字，分享前请检查内容。

原生 Session 保留标题、角色、文本和 assistant reasoning。能配对的历史工具调用和结果以原生记录显示；无法可靠配对时用带标签的文本保留。附件保留名称或类型占位。仅有附件占位、没有可见正文的会话按空壳跳过（Claude 导出不含附件字节）。历史 assistant 的来源标签为 claude-export。继续发送消息时，DSH 使用此时选定的模型，并按其正常机制发送会话上下文。

默认上限为 512 MiB、1,000 条对话、每对话 5,000 条消息、标题 80 个 UTF-8 字节。Host 配置项为 maxUploadBytes、maxConversations、maxMessagesPerConversation、maxTitleBytes。仅 owner 可用。预览期间保留单份原始上传，未确认的凭据五分钟后失效。导入时每次处理一条对话，取消后已写完的会话保留。

同一工作区按 Claude 对话 ID 去重，包括更名后的导出。若报告显示待恢复，向同一工作区重新导入同一文件。完整的日志会重新挂接；若日志不完整，报告会给出 Session ID 供核查。源文件、消息正文和工具参数不会写入导入器的错误日志。
