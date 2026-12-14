# Postgres（本地 / 集成测试）

## 约定连接串

本地开发与 Vitest 集成测试统一使用：

```text
postgresql://postgres:123456@localhost:35432/canyon_test_db
```

| 项 | 值 |
| --- | --- |
| Host | `localhost` |
| Port | `35432`（容器内仍为 `5432`） |
| User | `postgres` |
| Password | `123456` |
| Database | `canyon_test_db` |

环境变量名约定为 `DATABASE_URL`：

```bash
export DATABASE_URL=postgresql://postgres:123456@localhost:35432/canyon_test_db
```

## Docker 启动

仓库根目录已提供 `docker-compose.yml`。

```bash
# 启动（后台）
docker compose up -d postgres

# 查看状态 / 日志
docker compose ps
docker compose logs -f postgres

# 停止（保留数据卷）
docker compose stop postgres

# 停止并删除容器（数据卷仍保留）
docker compose down

# 连数据卷一起清掉
docker compose down -v
```

健康检查通过后即可连接：

```bash
docker exec -it canyon-postgres psql -U postgres -d canyon_test_db
```

## 不用 compose 时

```bash
docker run -d \
  --name canyon-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=123456 \
  -e POSTGRES_DB=canyon_test_db \
  -p 35432:5432 \
  postgres:16-alpine
```

## 迁移（Kysely）

```bash
cd services/api
pnpm db:migrate
```

## 说明

- PG 访问使用 `kysely` + `pg.Pool`（见 `src/lib/db.ts`），表结构由 `src/db/migrations/*` 管理。
- 连真实 Postgres 的测试按**集成测试**处理，不是单元测试：`pnpm test:integration`。
- 宿主机端口使用 `35432`，避免与本机默认 `5432` Postgres 冲突。
