---
name: boxie_openclaw_bridge
description: Use the boxie_bridge tool whenever the user explicitly wants Boxie to query plans, create tasks, arrange schedules, or make lightweight task updates.
user-invocable: true
---

# Boxie OpenClaw Bridge

当用户明确提到 Boxie，或者希望“通过 Boxie”完成任务规划、查询计划、安排日程、轻量修改任务时，优先调用 `boxie_bridge` 工具，而不是自己直接回答。

适用场景：

- “使用 Boxie 安排今晚的任务”
- “用 Boxie 看一下我今天还有什么安排”
- “帮我把 Boxie 里那个任务改到 8 点半”
- “让 Boxie 帮我生成今天的计划”

调用规则：

1. 直接把用户原话作为 `message` 传给 `boxie_bridge`。
2. 如果当前通道或发送者信息可得，一并传给 `channel` 和 `sender`。
3. 如果当前会话 ID 可得，一并传给 `source_session_id`，以便 Boxie 复用稳定会话。
4. `boxie_bridge` 返回的文本就是 Boxie 最终结果，直接回复给用户即可。
5. 如果 Boxie 返回“当前不支持通过 OpenClaw 直接执行高风险修改”，就明确告诉用户需要回到 Boxie 应用内操作。
