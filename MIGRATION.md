# Cloudflare D1 迁移与回滚

## 本地开发

使用 Node.js 22.19+ 和项目锁定的 Wrangler。运行 `npm ci` 后执行 `npm run dev`。开发服务只监听 127.0.0.1:8792，启动前自动准备网页、生成本地配置并应用增量迁移。静态文件改完执行 `npm run build` 更新 `.web/`。执行 `npm test` 运行独立内存库测试。

构建时先用 TypeScript 检查 `web/`，再由 Vite 打包 React 前端与按需加载的 Three.js 模块。最后由 `prepare-local.js` 复制后台和条码脚本。部署前请执行完整的 `npm run build`。已有邀请链接和查询码保持有效。贡献证明需要应用 0004 增量迁移，无需重建数据库。

| 命令 | 作用 |
| --- | --- |
| `npm run db -- list` | 查看本机待应用迁移 |
| `npm run db -- migrate` | 给空库建表或升级已有本地库 |
| `npm run db -- backup .backups/fans.json` | 生成个人版数据备份，已有文件不会被覆盖 |
| `npm run db -- check .backups/fans.json` | 在内存库中验证结构、外键、年度预算、个人金额和权重合计 |
| `npm run db -- import .backups/fans.json` | 只允许导入结构相同且业务表为空的库，完成后逐行比较 |
| `npm run db -- verify .backups/fans.json` | 再次核对全部业务记录，包括查询密码验证值和转账状态 |

数据库结构由 `migrations/` 管理，迁移按文件名顺序执行。不要修改已应用的文件。旧版 0001 的卡片保留编号和密码验证值，状态为 legacy，需线下核实本人后再操作。模拟数据没有真实账单可导入。0002 新增邀请、核验资料、贡献、审核、期次和转账表。0003 对核验、积分和审批修改计数，防止提交旧的结算预览。

0004 新增 `proofs` 表，保存贡献说明、压缩后的 JPEG 图片和审核结果。只有从待审核改为通过时，触发器才写入一笔贡献分。恢复备份不会重复计分。图片保存在 D1 内，备份随图片数量增大。迁移工具分页读取证明并分段导入图片，校验审核记录与积分是否一致。当前工具在内存中处理整份 JSON，迁移大图库前需预留足够内存和磁盘空间。

备份覆盖 personal 创作者的七张业务表。计数器由目标库触发器重新建立，不复制迁移记录、密钥或其他创作者的数据。导入导出期间暂停写入，尤其是查询密码尝试、证明审核和转账登记。备份文件包含个人信息、证明图片和密码验证值，请在受控目录保存，单独保管原来的 PIN_PEPPER。不要公开备份或提交 .dev.vars。

## 用另一份本地库演练

以下命令在项目根目录执行。临时目录只用于演练，不覆盖开发库。

```sh
npm run db -- backup .backups/rehearsal.json
npm run db -- check .backups/rehearsal.json
(
  export FANS_STATE="$(mktemp -d)"
  npm run db -- migrate
  npm run db -- import .backups/rehearsal.json
  npm run db -- verify .backups/rehearsal.json
  npx wrangler dev --local --persist-to "$FANS_STATE" --port 8794
)
```

空备份没有数据需要导入。空库直接执行 migrate 即可。非空备份需使用同一份本地密钥，拿原卡验证公开信息、查账和历史转账状态。

## 首次迁往 Cloudflare

本次只在本机完成测试。以下命令会访问或修改 Cloudflare，按目标账户和实际 D1 UUID 操作。个人版数据库名默认 fans-personal，测试数据不随代码迁移。无真实数据时只建表。

```sh
npx wrangler whoami
npx wrangler d1 create fans-personal
npm run db -- configure "$D1_DATABASE_ID"
npm run db -- list --remote
npm run db -- migrate --remote
```

configure 只生成本机的 wrangler.remote.json。先检查数据库 ID、名称和 CREATOR_ID，再执行带 --remote 的命令。Cloudflare 上给目标 Worker 单独设置 PIN_PEPPER 和 ADMIN_TOKEN 两个 Secret，禁止设置 LOCAL_ADMIN。已有卡片必须沿用原 PIN_PEPPER 和 personal 标识。ADMIN_TOKEN 使用新生成的长随机密钥，由创作者独立保管。建议额外将 /admin 和 /api/admin/* 置于 Cloudflare Access 保护下。

若有真实数据，停止源库和目标库写入后执行以下命令。已使用过的目标库应改走增量迁移，不能导入覆盖。

```sh
npm run db -- backup .backups/transfer.json
npm run db -- check .backups/transfer.json
npm run db -- import .backups/transfer.json --remote
npm run db -- verify .backups/transfer.json --remote
```

首次切流前，检查网页已重新构建，目标域名 HTTPS 可用，管理接口无密钥返回 403。抽查原卡和密码，确认未审批卡不能查看金额，复核每年合计与已转账记录。此后才恢复写入。不要把 127.0.0.1 的邀请地址发给粉丝。

## 已上线后的升级和回滚

1. 升级前暂停写入，使用当时版本的脚本执行 `npm run db -- backup --remote` 并保存该版本代码和密钥。
2. 检查新增迁移 SQL，用本地副本跑完测试后，执行 `npm run db -- list --remote` 和 `npm run db -- migrate --remote`。
3. 如果导入中断或校验失败，停止切流，保留原库和备份，检查目标库是否已有部分数据。用新空库重新演练，不清空原库、不强行重放。
4. 若需恢复到升级前状态，用备份对应的旧版迁移和脚本恢复到另一份空库，核对通过再切换 Worker 绑定。若已恢复写入，先逐笔对账新增转账，避免重复发放。
