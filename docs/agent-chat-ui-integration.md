# Agent Chat UI 集成方案

## 1. 方案调研与对比

| 方案 | 类型 | 技术架构 | 功能覆盖 | 集成难度 | 结论 |
| --- | --- | --- | --- | --- | --- |
| assistant-ui | 开源 React 组件库 | 前端组件 + 可接任意后端协议 | 流式、Markdown、代码高亮、附件、可组合度高 | 中 | 功能强，但当前项目已有 shadcn 体系，直接引入会有样式与状态体系重叠 |
| LangChain Agent Chat UI | 开源模板 | Next.js + LangGraph Server | 多轮、历史、与 LangGraph 深度集成 | 中高 | 适合 LangGraph 原生栈；当前项目是 Elysia + 自定义 A2A 路由，不是最短路径 |
| Flowise Embed | 开源嵌入组件 | 嵌入式 Widget + Flowise 服务 | 快速上线、主题配置较全 | 低 | 强依赖 Flowise 服务模型，定制协议与会话治理受限 |
| 商业客服方案（Intercom/类似） | 商业 SaaS | 平台化托管 + 私有控制台 | 运营与分析能力强、开箱成熟 | 低到中 | 成本高、私有协议和数据闭环较重，不适合当前 PoC 的可控性目标 |
| 当前项目自研（本次落地） | 自研 | React19 + shadcn/ui + Elysia WebSocket | 多轮、历史、流式、Markdown、代码高亮、会话管理 | 中 | 与现有技术栈一致、可演进空间最大、后端协议完全可控 |

## 2. 选型结论

选择 **“当前工程内自研 Chat UI + Elysia WebSocket 协议”**，主要原因：

- 与当前 monorepo 技术栈一致（React19、shadcn/ui、Elysia）。
- 可直接复用 A2A provider router，支持 qwen/openai/kimi 动态扩展。
- 会话、上下文、错误语义、流式分片策略均可按业务规则治理。
- 后续可平滑替换模型层，不绑定某个 UI 平台或云厂商能力边界。

## 3. 架构设计

### 前端

- `apps/a2a-console` 提供 Chat UI。
- 使用 WebSocket 与网关实时通信。
- 消息状态机：
  - `chat.start` 创建 assistant 占位消息
  - `chat.delta` 增量拼接内容
  - `chat.done` 收敛完成态并记录指标
  - `chat.error` 错误态展示
- 渲染链路：
  - `react-markdown` + `remark-gfm` + `rehype-highlight`

### 后端

- `apps/a2a-gateway` 使用 ElysiaJS 承载 HTTP + WS 路由。
- 会话存储：内存 `Map<sessionId, messages[]>`，含超时清理。
- `router.infer` 使用历史上下文推理，返回后以分片方式推送 `chat.delta`。

### 通信协议（WS）

- 客户端发送：
  - `chat.send`：发送用户消息
  - `session.clear`：清空会话
- 服务端事件：
  - `chat.start`、`chat.delta`、`chat.done`、`chat.error`、`session.cleared`

## 4. 已实现能力映射

- 多轮对话：按 `sessionId` 维护历史上下文。
- 历史管理：`GET /a2a/session/:sessionId` 拉取；`DELETE` 清空。
- 流式响应：WS `chat.delta` 增量推送。
- Markdown 渲染：支持 GFM。
- 代码高亮：rehype + highlight 主题。
- 响应式：左侧配置 + 右侧聊天区，移动端自动纵向布局。
- 错误处理：统一 `A2A_RUNTIME_ERROR` + 前端状态提示。

## 5. API 使用说明

### HTTP

- `POST /a2a/hello`
- `POST /a2a/task`
- `GET /a2a/session/:sessionId`
- `DELETE /a2a/session/:sessionId`

### WebSocket

- URL：`/a2a/ws/chat`
- Send:
  - `{"type":"chat.send","sessionId":"s1","provider":"qwen","content":"你好","temperature":0.7}`
  - `{"type":"session.clear","sessionId":"s1"}`
- Receive:
  - `chat.start` / `chat.delta` / `chat.done` / `chat.error` / `session.cleared`

## 6. 测试与验证

### 功能测试

- 网关路由：hello/task/session/ws 连通验证通过。
- 多轮上下文：同一 `sessionId` 连续提问可保持历史语境。
- 清空会话：HTTP 与 WS 均可触发并同步 UI。
- CORS 预检：`OPTIONS /a2a/hello` 返回 `204` 且带 `Access-Control-Allow-Origin`。

### 性能测试

- 提供脚本：`apps/a2a-gateway/scripts/ws-benchmark.mjs`
- 命令：`pnpm --filter @apps/a2a-gateway bench:ws`
- 输出：平均延迟、P95、最小/最大耗时。
- 最近一次基线（MOCK_MODEL_RESPONSE=true，15 轮）：
  - 平均：58.73ms
  - P95：63ms
  - Min/Max：47ms / 63ms

### 兼容性测试建议

- 浏览器：Chrome、Edge、Firefox 最新两个稳定版本。
- 设备：PC（>=1280）与移动端（<=430）布局检查。
- 关注点：WebSocket 重连、长会话渲染性能、代码块滚动体验。
- 当前实测：
  - 本地预览：`http://localhost:5174/` 可正常渲染
  - 网关：`http://localhost:3012`（Elysia + WS）联通正常

## 7. 后续优化建议

- 将会话存储从内存迁移到 Redis，支持多实例与持久化。
- 增加 WS 心跳与自动重连指数退避策略。
- 为 Markdown 渲染引入分块 memo，优化超长对话性能。
- 增加对话导出、回放和可观测指标上报。
