# Changelog

## 0.2.0 - 2026-03-11

- 新增 Redis 持久化模块，支持 RDB/AOF/mixed 策略、连接池、cluster/sentinel/standalone 模式。
- 新增统一配置中心，支持 YAML + ENV 覆盖与热更新通知。
- 新增内部消息总线，发布 keyspace 变更与模块健康指标事件。
- 新增结构化日志模块，支持 console/file/syslog/remoteHttp 多通道异步输出。
- 新增日志脱敏插件，默认过滤身份证、手机号、银行卡并支持自定义正则。
- 新增 Redis/Logging 单元测试、覆盖率报告、压测脚本与压测报告。
- 新增 Dockerfile 与 docker-compose 片段用于 Redis 与日志验证环境。
