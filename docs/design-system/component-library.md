# 组件库规范

## 组件目录

| 组件 | 路径 | 变体 | 状态 |
| --- | --- | --- | --- |
| Button | `src/components/ui/button.tsx` | default/secondary/outline | Ready |
| Input | `src/components/ui/input.tsx` | 单一输入样式 | Ready |
| Textarea | `src/components/ui/textarea.tsx` | 多行输入样式 | Ready |
| Card | `src/components/ui/card.tsx` | Header/Content/Description | Ready |
| Badge | `src/components/ui/badge.tsx` | default/secondary/outline | Ready |

## 设计令牌绑定

- 颜色令牌：`app.bg/surface/border/text-primary/text-secondary/brand`
- 圆角令牌：`sm/md/lg`
- 阴影令牌：`shadow-card`
- 动效令牌：`duration-150 + ease-standard`

## 可复用组合组件

- ChatMessageBubble：消息角色与状态组合
- ChatComposer：输入、提示、发送动作组合
- StatusBanner：连接与错误状态组合
