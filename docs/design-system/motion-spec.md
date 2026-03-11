# 动效规范

## 时间与曲线

| 场景 | 时长 | 曲线 |
| --- | --- | --- |
| 微交互（hover/focus） | 120ms | `cubic-bezier(0.2, 0, 0, 1)` |
| 状态切换 | 180ms | `cubic-bezier(0.2, 0, 0, 1)` |
| 面板切换 | 240ms | `cubic-bezier(0.2, 0, 0, 1)` |

## 动效清单

- 消息气泡进入：opacity + translateY(4px)
- 发送按钮 loading：图标旋转 + 文案切换
- 连接状态变更：badge 背景色过渡
- 错误提示出现：opacity 渐显

## 可访问性降级

- 当 `prefers-reduced-motion: reduce` 时：
  - 关闭位移动画
  - 保留最短透明度变化
  - 不使用无限循环动画
