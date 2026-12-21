# 备份与恢复

## 策略

- **每日全量**：生产 compose 的 `backup` 服务用 `pg_dump --format=custom` 导出到 `backups` 卷。
- **保留期**：`BACKUP_RETENTION_DAYS`（默认 14 天）；间隔 `BACKUP_INTERVAL_SECONDS`（默认 86400）。
- **验证**：生产 compose 的 `backup` 服务每次备份后立即 `pg_restore --list`，验证失败会删除损坏文件；手动 `pnpm db:backup` 也会立即验证可读性，但失败时保留 dump 文件并退出 1（便于排查，需人工清理）。
- **Redis**：生产 compose 的 session / queue Redis 均开启 AOF；Redis 只保存在线会话/限流/队列状态，outbox 事件在 PostgreSQL。outbox 保证事件与业务写入同事务落库，并可重投尚未入队的事件；已经入队并标记 `delivered` 的任务依赖 Redis AOF 与 BullMQ 重试，若 Redis 数据丢失或队列任务最终失败，outbox 不会自动回放，需要监控失败队列并人工重放/对账。

## 手动备份

```bash
# 宿主机需要 postgresql-client (pg_dump/pg_restore)
export DATABASE_URL=postgres://...
pnpm db:backup
# 输出: ./backups/yongstack-YYYYMMDD-HHmmss.dump
```

可配置 `BACKUP_DIR`（默认 `./backups`）与 `BACKUP_RETENTION_DAYS`。

## 恢复

先恢复到临时库演练：

```bash
export RESTORE_DATABASE_URL=postgres://yongstack:...@localhost:5432/yongstack_restore
pnpm db:restore backups/yongstack-20260101-030000.dump --yes
```

恢复到生产（高风险，必须显式确认）：

```bash
export RESTORE_DATABASE_URL=postgres://...
NODE_ENV=production pnpm db:restore backups/<file>.dump --yes
```

`pg_restore` 使用 `--clean --if-exists`，会覆盖目标库中同名对象。

## 恢复演练

每月至少一次：

1. 创建空库 `yongstack_restore`。
2. 恢复最近备份。
3. 抽查用户、outbox、审计记录数量。
4. 启动临时 API 指向该库，验证 `/health/ready`。
5. 删除临时库。

## RPO / RTO

- **RPO**：约 24 小时（每日全量）；需要更低时缩短 `BACKUP_INTERVAL_SECONDS` 或引入 WAL 归档/PITR。
- **RTO**：取决于备份大小与磁盘，一般分钟级。

## 异地备份

当前只写本地 `backups` 卷。生产建议二选一：

- 备份卷挂独立磁盘，用宿主机 cron/rclone 同步到对象存储。
- 在 `docker/backup/entrypoint.sh` 追加 `aws s3 cp`（复用 `STORAGE_*` 凭据）。

## 相关文档

- [deploy.md](deploy.md)
- [tech-debt.md](tech-debt.md)
