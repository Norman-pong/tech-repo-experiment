# 切图与标注规范

## 导出规范

| 类型 | 格式 | 倍率 | 命名规则 |
| --- | --- | --- | --- |
| 图标 | SVG | 1x | `icon-{name}-{size}.svg` |
| 位图 | PNG | 1x/2x | `img-{module}-{scene}@{scale}.png` |
| 背景纹理 | WebP | 1x | `bg-{name}.webp` |

## 标注规范

| 项目 | 规则 |
| --- | --- |
| 间距 | 使用 4pt 基线：4/8/12/16/24/32 |
| 字体 | 标注字号/行高/字重 |
| 圆角 | 使用 token：6/8/12/pill |
| 阴影 | 使用 token 名：`shadow-card` |
| 颜色 | 使用 token 名，不直接写 HEX |

## 交付目录建议

```text
design-assets/
  icons/
  images/
  annotations/
```
