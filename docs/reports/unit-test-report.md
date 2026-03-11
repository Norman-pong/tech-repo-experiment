# 单元测试报告（Redis + Logging）

## 测试命令

```bash
pnpm --filter @apps/a2a-gateway test
pnpm --filter @apps/a2a-gateway test:coverage
```

## 结果摘要

- 用例总数：18
- 通过：18
- 失败：0

## 覆盖率

- 总体：
  - Statements: 79.86%
  - Branches: 81.46%
  - Functions: 83.69%
  - Lines: 79.86%
- 子模块：
  - logging: 80.13% lines
  - redis: 60.53% lines
  - config: 99.16% lines

## 场景覆盖

- Redis：
  - CRUD、批量写删
  - 断网失败路径
  - 健康检查与主从切换事件触发路径
  - 会话一致性
- Logging：
  - 结构化字段
  - 默认与自定义脱敏
  - 日志风暴丢弃计数
  - 磁盘写满失败路径
  - 热更新级别
  - console/file/syslog/remoteHttp 通道

