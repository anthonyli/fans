# Cloudflare D1 迁移与回滚

## 本地开发

使用 Node.js 22.19+ 和项目锁定的 Wrangler。运行 `npm ci` 后执行 `npm run dev`。开发服务只监听 127.0.0.1:8792，启动前自动准备网页、生成本地配置并应用增量迁移。静态文件改完执行 `npm run build` 更新 `.web/`。执行 `npm test` 运行独立内存库测试。

构建时先用 TypeScript 检查 `web/`，再由 Vite 打包 React 前端与按需加载的 Three.js 模块。最后由 `scripts/prepare-local.js` 复制后台和条码脚本。部署前请执行完整的 `npm run build`。已核验的卡片和未使用的邀请保持有效。请按顺序应用至 0021 增量迁移，无需重建数据库。

| 命令 | 作用 |
| --- | --- |
| `npm run db -- list` | 查看本机待应用迁移 |
| `npm run db -- migrate` | 给空库建表或升级已有本地库 |
| `npm run db -- backup .backups/fans.json` | 生成个人版数据备份，已有文件不会被覆盖 |
| `npm run db -- check .backups/fans.json` | 在内存库中验证结构、外键、年度预算、个人金额和权重合计 |
| `npm run db -- import .backups/fans.json` | 只允许导入结构相同且业务表为空的库，完成后逐行比较 |
| `npm run db -- verify .backups/fans.json` | 再次核对全部业务记录，包括查询密码验证值和转账状态 |

数据库结构由 `migrations/` 管理，迁移按文件名顺序执行。不要修改已应用的文件。旧版 0001 的卡片保留编号和密码验证值，状态为 legacy，需线下核实本人后再操作。模拟数据没有真实账单可导入。0002 新增邀请、核验资料、贡献、审核、期次和转账表。0003 对核验、积分和审批修改计数，防止提交旧的结算预览。

0004 新增 `proofs` 表，保存贡献说明和审核结果。新提交只收文字，原 images 字段写入空数组 `[]`，去重依据改为去除首尾空白后的说明。历史图片与原去重记录保留。只有从待审核改为通过时，触发器才写入一笔贡献分。恢复备份不会重复计分。历史图片保存在 D1 内，备份随图片数量增大。迁移工具分页读取证明并分段导入图片，校验审核记录与积分是否一致。当前工具在内存中处理整份 JSON，迁移大图库前需预留足够内存和磁盘空间。

0005 新增 `admin_sessions`，只记录当前创作者后台会话的摘要和过期时间。会话不进入备份，仍能导入 0004 的七表备份。迁移后本机也要验证管理员密钥。首次构建会在 `.dev.vars` 生成独立的 `ADMIN_TOKEN`。更换此值并重启服务即可让旧密钥与旧会话失效，保留原来的 `PIN_PEPPER`。

0006 为专属邀请添加身份类别、授予境界和可选称号。旧邀请标为 legacy，保留原邀请码。迁移工具可以在内存中补齐 0004、0005 备份的新增字段。原卡的数字等级、累计积分和历史结算不变。通用入口不写邀请记录。

0007 在年度账单中保存邀请与晋升组的比例、预算和实际总权重，明细记录结算时所在的组。普通粉丝组的预算与总权重由年度合计减去前者得到。0004 至 0006 的旧备份在导入前会补齐新增字段，旧账单分组为 NULL，仍按原有全员口径查阅。对两组制账单额外核对两组的实际金额和权重，分组明细与预算不一致时拒绝导入。

0008 新增 `invite_limits` 和视图 `invitation_capacity`。默认受邀上限为 30，旧库已发出更多邀请时保留既有名额，最多 1,000 席。

0009 在年度账单保存受邀上限和当年备用奖池入账金额，逐人保存基础、荣誉和专享金额。0020 之前，累计入池金额由已确认年度记录相加得到。导入 0004 至 0008 的备份时，脚本按版本补齐缺失字段，旧账单入池金额保持 NULL，不补算历史结余。恢复时校验逐人明细及年度应发与入池之和。

0010 给每位创作者的卡片增加唯一身份标识 `identity_key`，按联系方式类型和值、平台和账号分别建立唯一索引，英文字母不区分大小写。升级前用 `npm run db -- check <旧版备份文件>` 预检。如有重复，需核对原始登记资料，迁移不会自动合并或删除卡片。

0004 至 0009 的备份导入时为旧卡补入空标识，原核验状态和账单不变。后台成员名单显示「待补身份标识」的已关注成员需要人工补录。重新保存为已关注时必须填写，取关和复核保留原绑定。

0011 新增仅后台可见的成员备注 `cards.private_label`。升级或导入旧备份时该字段为空，已受邀的成员继续显示原邀请备注。编辑后优先显示成员备注，不修改邀请关系。

0012 增加个人站的 bookings 表和索引。旧备份导入时预约为空。备份包括咨询内容和微信号。计数器由目标库触发器重新建立，不复制迁移记录、密钥或其他创作者的数据。导入导出期间暂停写入，尤其是查询密码尝试、证明审核和转账登记。备份文件包含个人信息、内部身份标识、可能留存的历史证明图片和密码验证值，请在受控目录保存，单独保管原来的 PIN_PEPPER。不要公开备份或提交 .dev.vars。

0013 新增申请码、发卡标记、拒绝记录和旧贡献证明归档。升级前应使用旧版脚本备份，先迁移 D1 再更新 Worker。旧申请可用之前的 16 位条码查核验状态，通过后可下载，拒绝后失效。拒绝时同一条删除语句触发归档并释放登记和专属名额。备份包含拒绝记录，旧版备份升级时这两张归档表为空。

0014 新增公开账本表 revenue 和收支视图 revenue_events。先用旧版脚本备份，再迁移 D1 并部署 Worker。旧备份升级时账本为空，不会把历史预约视为已付款。新版备份包括内部备注、预约关联及退款记录，请勿公开。

0015 新增 revenue.dividend。现有收入和旧备份中的收入默认计入分红。先备份，再升级数据库和 Worker。此迁移不修改已锁定账单。

0016 新增 `withdrawals` 表，保存申请、审核结果、退回原因与时间。金额和实际转账登记仍以 `payouts` 为准。先用原版本备份，再应用迁移、部署 Worker。旧备份的提现记录为空，已有分红勾选状态不变。启用后不要回退到不检查提现状态的旧转账接口。

0017 新增每周红包排期、报名和奖金流水。先备份，再迁移，最后发布 Worker。新结算快照为 `reserve-v3`，按基础 20%、荣誉 30%、专享 30% 和公共奖池 20% 分配。旧年度仍按原账单核对，既有入池金额可用于排期，原提现记录保留。迁移不会创建活动、改写账单或转账。

请同步 `wrangler.jsonc` 中的 `"triggers": {"crons": ["* * * * *"]}` 到已有的本机 `wrangler.remote.json`。每分钟检查到达开奖时间的场次，后台、活动页或本人账单也会补开到期场次。发布后核对定时触发器，再在「公共奖池」选择首次开奖的周日。排期以北京时间显示，数据库使用 UTC 秒。

0018 将报名截止和开奖时间分开存储。新排期从北京时间周一 00:00 开放，周日 00:00 停止报名，当天 19:00 开奖。

0019 将旧版已排期但未开奖的场次也改为同一周的周一至周六报名、周日 19:00 开奖。保留每期预算和已报名人员，已开奖的历史记录不变。若旧版周日已有报名，原时间保存在 `legacy_joined`，报名计入当周截止前最后一秒。导入旧版备份时执行同一转换。升级时先用原版脚本备份，再应用迁移并更新 Worker。无需重新排期。

编号查询复用原卡片的 6 位密码及错误次数限制。请把 `wrangler.jsonc` 中的 `CARD_LOOKUP_LIMIT` 同步到 `wrangler.remote.json` 的 `ratelimits`，保留现有绑定。编号入口按创作者和来源 IP 每分钟最多 15 次，连续输错 5 次后，同一张卡的编号和条码入口一起暂停查询。

0020 将公共奖池从年度结算中分出。升级前用原版脚本备份，先迁移 D1 再发布 Worker。未结算年度按计入分红的年度净收入自动入池 6%。已结算年度按迁移时账本记录 `periods.auto_credit`，保留原有入池总额。新增账单确认时记录当时已入池金额，避免重复计入。结算后同年新增收入或退款仅计差额。

每轮第一期的 `draw_rounds.funding` 记录排期时的累计资金，用于核对本轮总预算及之前发出的红包。退款可能导致余额暂时不足，已排期红包和报名保留。迁移后核对「公共奖池」的待开奖、已发红包、已报名人数和可排期余额，已有活动无需重排。导入旧版备份也会执行相同的入池和排期转换。

0021 允许每轮安排 1 至 52 期，每期至少 10 分。迁移前先用旧版备份，升级 D1 后部署新版 Worker。迁移重建排期和报名表，旧轮次的 `weeks` 设为 8，保留原日期、预算、报名、中奖和提现记录。备份校验逐轮核对期数、每周预算和首期资金。升级后用 `npm run db -- verify <旧版备份文件>` 核对数据，远程库需追加 `--remote`。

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

以下命令会访问或修改 Cloudflare，按目标账户和实际 D1 UUID 操作。个人版数据库名默认 fans-personal，测试数据不随代码迁移。无真实数据时只建表。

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

## 正式站与阿里云解析

本站从阿里云 DNS 将 `fans.sangmu.me` 以 CNAME 指向 `sangmu-fans.pages.dev`。Cloudflare Pages 项目绑定该自定义域名，入口文件在 [deploy/pages](./deploy/pages/)，只向指定的 Worker 转发请求。Pages 不存储 D1 密钥。独立部署时请更换入口文件中的站点名和 Worker 地址，勿把自己的用户资料转发给其他站点。

[Coffee 预约](https://fans.sangmu.me/coffee/) 和 Fans 共用域名。Pages 保留请求路径，Worker 在 `/coffee/` 提供预约页面，在 `/coffee/api/` 处理预约请求。线上配置设置 vars.COFFEE_SHARED 为 "1"、vars.COFFEE_OWNER_ID 为 "personal"，保留 BOOKING_LIMIT 和 HISTORY_LIMIT 两个限流绑定，移除仅本机用的 COFFEE_ADMIN 服务绑定。更新 Coffee 时运行 `npm install --ignore-scripts https://codeload.github.com/anthonyli/coffee/tar.gz/完整提交号`，同步提交锁文件。

正式站更新先执行 `npm test` 和 `VITE_COFFEE_URL=https://fans.sangmu.me/coffee/ npm run build`，核对本机 `wrangler.remote.json` 与目标数据库，必要时先备份并升级数据库。执行 `npx wrangler deploy --config wrangler.remote.json` 更新 Worker。仅在入口代码变化时才需重新上传 `deploy/pages/` 中的文件。不要上传整个仓库、配置文件或密钥。

生产管理员密钥与本机测试密钥独立。若本机使用已忽略的 `.env.fans-production.json` 保存生产密钥，可在 Mac 上运行 `npm run admin:copy -- --remote`，只复制 `ADMIN_TOKEN`。登录后请覆盖剪贴板，妥善保管密钥文件。

## 已上线后的升级和回滚

1. 升级前暂停写入，使用当时版本的脚本执行 `npm run db -- backup --remote` 并保存该版本代码和密钥。
2. 检查新增迁移 SQL，用本地副本跑完测试后，执行 `npm run db -- list --remote` 和 `npm run db -- migrate --remote`。
3. 如果导入中断或校验失败，停止切流，保留原库和备份，检查目标库是否已有部分数据。用新空库重新演练，不清空原库、不强行重放。
4. 若需恢复到升级前状态，用备份对应的旧版迁移和脚本恢复到另一份空库，核对通过再切换 Worker 绑定。若已恢复写入，先逐笔对账新增转账，避免重复发放。
