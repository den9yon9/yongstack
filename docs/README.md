# 文档中心

本仓库文档按「入口 → 规范 → 专题 → 决策」组织。每类信息只有一个权威来源，其他文档只写结论并链接。

## 按场景阅读

| 场景         | 顺序                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------- |
| 第一次运行   | [onboarding](onboarding.md) → [CONTRIBUTE 分层架构](../CONTRIBUTE.md#分层架构)                  |
| 新增业务     | [extending](extending.md) → [CONTRIBUTE](../CONTRIBUTE.md) → [testing](testing.md)              |
| 用户可见文案 | [i18n](i18n.md)                                                                                 |
| 部署与运维   | [deploy](deploy.md) → [backup-restore](backup-restore.md) → [object-storage](object-storage.md) |
| 排查架构违规 | [architecture-constraints](architecture-constraints.md)                                         |
| 理解历史决策 | [ADR](adr/0001-usecase-orchestration.md)                                                        |

## 索引

| 文档                                                       | 内容                                 | 受众         |
| ---------------------------------------------------------- | ------------------------------------ | ------------ |
| [onboarding.md](onboarding.md)                             | 本地环境、bootstrap、常见问题        | 新开发者     |
| [extending.md](extending.md)                               | 新增业务域、建表、测试工厂、扩展清单 | 业务开发者   |
| [testing.md](testing.md)                                   | 四层测试与运行方式                   | 全体         |
| [i18n.md](i18n.md)                                         | 后端用户文案国际化                   | 接口/worker  |
| [object-storage.md](object-storage.md)                     | S3 兼容存储、预签名直传、CORS        | 媒体/运维    |
| [deploy.md](deploy.md)                                     | 单机生产部署、升级与回滚             | 运维         |
| [backup-restore.md](backup-restore.md)                     | 备份、恢复与演练                     | 运维         |
| [tech-debt.md](tech-debt.md)                               | 当前技术债与偿还触发条件             | 维护者       |
| [architecture-constraints.md](architecture-constraints.md) | lint 覆盖范围、已知绕过、人工检查点  | 评审者       |
| [adr/](adr/)                                               | 架构决策记录                         | 维护者       |
| [../CONTRIBUTE.md](../CONTRIBUTE.md)                       | 分层规范、开发模式、质量门禁         | 全体         |
| [../AGENTS.md](../AGENTS.md)                               | 编码 agent 不可协商契约              | agent/维护者 |

## 权威顺序

代码 > `AGENTS.md` > `CONTRIBUTE.md` > `docs/*` > ADR。文档与代码冲突时以代码为准，并在同一次改动中修正文档。

## 单一来源

| 主题                           | 唯一来源                                   |
| ------------------------------ | ------------------------------------------ |
| 分层、路由编排、错误处理、门禁 | `CONTRIBUTE.md`                            |
| 测试分层                       | `docs/testing.md`                          |
| 用户可见文案                   | `docs/i18n.md`                             |
| lint 绕过与人工检查            | `docs/architecture-constraints.md`         |
| 技术债                         | `docs/tech-debt.md`                        |
| 部署与备份                     | `docs/deploy.md`、`docs/backup-restore.md` |

## 维护约定

- 新增/改名文档时同步更新本索引与引用链接。
- 每篇文档开头说明适用范围，结尾列出相关文档。
- 命令统一用 `pnpm`；Markdown 提交前经 Prettier 格式化。
