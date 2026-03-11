# A2A Console UI 升级交付包

## 1. 高保真设计稿

### 1.1 视觉风格定义

- 风格定位：Data-centric、低干扰、高可读、深浅关系明确。
- 主基调：浅背景 + 深文本 + 单品牌主色。
- 视觉语义：成功/告警/错误三色用于状态提示，非装饰用途。

### 1.2 页面结构稿（高保真说明）

```mermaid
flowchart TB
  Header[顶部标题与协议状态]
  subgraph Main[主工作区]
    subgraph Left[配置面板]
      Conn[连接状态]
      Provider[Provider 选择]
      Temp[Temperature]
      Metrics[会话统计]
      Action[清空会话]
    end
    subgraph Right[聊天面板]
      Log[消息流区域]
      Composer[输入与发送区]
      Tips[连接提示/能力提示]
    end
  end
  Header --> Main
```

### 1.3 响应式稿（断点）

| 端 | 断点 | 布局 |
| --- | --- | --- |
| 手机 | `<=767` | 单列：聊天区在上，配置区在下 |
| 平板 | `768~1279` | 双列：`4/12 + 8/12` |
| 桌面 | `>=1280` | 双列：`3/12 + 9/12` |

## 2. 组件库

### 2.1 组件清单

| 组件 | 状态 | 说明 |
| --- | --- | --- |
| Button | 已实现 | default/secondary/outline + focus ring |
| Input | 已实现 | token 化边框、文本、焦点态 |
| Textarea | 已实现 | 支持多行输入与快捷键提示 |
| Card | 已实现 | token 化阴影、圆角、标题层级 |
| Badge | 已实现 | 连接与角色状态展示 |
| ChatMessageBubble | 页面内组合组件 | user/assistant + streaming/error |
| ChatComposer | 页面内组合组件 | 输入 + 发送 + 帮助文本 |

### 2.2 设计令牌

- 令牌文件：`apps/a2a-console/src/design/tokens.json`
- CSS 变量：`apps/a2a-console/src/styles.css`
- Tailwind 映射：`apps/a2a-console/tailwind.config.ts`

## 3. 切图与标注

### 3.1 资产导出规范

| 类型 | 格式 | 倍率 | 命名规则 |
| --- | --- | --- | --- |
| 图标 | SVG | 1x | `icon-{name}-{size}.svg` |
| 位图插画 | PNG | 1x/2x | `img-{module}-{scene}@{scale}.png` |
| 背景纹理 | WebP | 1x | `bg-{name}.webp` |

### 3.2 标注规则

| 项目 | 规则 |
| --- | --- |
| 间距标注 | 使用 4pt 基线（4/8/12/16/24/32） |
| 字体标注 | 字号/行高/字重三元组 |
| 圆角标注 | `6/8/12/pill` 四级 |
| 阴影标注 | 引用 token 名，不写死 RGBA |

## 4. 动效说明

### 4.1 时长与曲线

| 场景 | 时长 | 曲线 |
| --- | --- | --- |
| 按钮 hover/focus | 120ms | `cubic-bezier(0.2,0,0,1)` |
| 状态切换 | 180ms | `cubic-bezier(0.2,0,0,1)` |
| 面板进入/退出 | 240ms | `cubic-bezier(0.2,0,0,1)` |

### 4.2 动效清单

- 消息气泡出现：透明度 0->1 + `translateY(4px)->0`
- 发送按钮加载：icon 旋转 + 文案切换 `发送 -> 发送中`
- 连接状态切换：badge 颜色渐变
- 降级策略：`prefers-reduced-motion` 下关闭位移动画

## 5. 可访问性（WCAG 2.1 AA）测试报告

### 5.1 结果摘要

| 检查项 | 结果 | 说明 |
| --- | --- | --- |
| 键盘可操作性 | 通过 | Tab 流可完成完整对话 |
| 语义与播报 | 通过 | `role=log`、`aria-live`、`role=alert` 已补齐 |
| 颜色对比度 | 通过 | 关键文本与背景满足 AA |
| 动效可控 | 通过 | 支持 reduced-motion |
| 表单可理解性 | 通过 | 输入区 `aria-describedby` 与快捷键提示 |

### 5.2 待改进项

| 项目 | 优先级 | 建议 |
| --- | --- | --- |
| 图标按钮可达性 | 中 | 后续新增图标按钮时强制加 `aria-label` |
| 错误码可理解性 | 中 | 显示业务可读文案并保留错误码 |

## 6. 前端对接清单

| 对接项 | 文件 | 状态 |
| --- | --- | --- |
| 视觉令牌 | `src/design/tokens.json` | 已完成 |
| Tailwind 主题映射 | `tailwind.config.ts` | 已完成 |
| 基础样式变量 | `src/styles.css` | 已完成 |
| 页面布局重构 | `src/App.tsx` | 已完成 |
| 组件风格统一 | `src/components/ui/*` | 已完成 |

## 7. 两周首轮评审计划

| 周次 | 里程碑 | 产出 |
| --- | --- | --- |
| 第 1 周 | UI 改造与设计规范冻结 | 高保真页面、组件清单、令牌文件 |
| 第 2 周 | 无障碍测试与前端联调评审 | WCAG 报告、动效说明、切图标注、评审记录 |

## 8. 最终交付文件

- `apps/a2a-console/src/design/tokens.json`
- `apps/a2a-console/src/styles.css`
- `apps/a2a-console/tailwind.config.ts`
- `apps/a2a-console/src/App.tsx`
- `apps/a2a-console/src/components/ui/*`
- `docs/design-system/ux-upgrade-package.md`
