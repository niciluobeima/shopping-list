# 家庭共享购物清单

一个 Cloudflare Workers + D1 的极简购物清单，全家人共享一份，浏览器打开就能用（PWA 可添加到主屏）。

## 特性

- 🏠 一个家庭房间，家人通过邀请链接加入
- 🛒 分类管理（预置 8 类：蔬菜/水果/肉/鱼禽蛋/日用/清洁/零食/其他）
- 📱 手机优先的 UI，PWA 可添加到桌面
- 🔄 5 秒轮询同步（简单可靠，不需要 WebSocket）
- 📜 操作日志（谁加了什么、什么时候删的）
- 🔒 邀请码可随时重置（家人退出/设备丢失）
- 📊 操作记录，家人之间有据可查（吵架时 😄）

## 数据规模评估

| 资源 | 一个月用量 | 免费额度 | 使用率 |
|---|---|---|---|
| Workers 请求 | ~1500 次 | 100 万/月 | 0.15% |
| D1 写入 | ~100 次 | 500 万/月 | 0.002% |
| D1 存储 | <1MB | 5GB | 0.02% |

**完全免费额度内，一个家庭用 10 年都用不完。**

---

## 部署步骤

### 1. 准备工作

需要：
- Cloudflare 账号（免费注册 https://dash.cloudflare.com）
- Wrangler CLI（用 npx 即可，不需全局安装）
- Node.js 18+

### 2. 部署 Worker

```bash
cd worker

# 登录 Cloudflare
npx wrangler login

# 创建 D1 数据库
npx wrangler d1 create shopping-list-db
# 会返回一个 database_id，如 "abc123def456"
```

**编辑 `wrangler.toml`**，把返回的 `database_id` 填进去：

```toml
[[d1_databases]]
binding = "DB"
database_name = "shopping-list-db"
database_id = "abc123def456"   # ← 替换成你的 ID
```

**建表**（把 schema.sql 里的表建到 D1）：

```bash
npx wrangler d1 execute shopping-list-db --remote --file schema.sql
```

预期看到 `Executed N queries` 之类的输出，无报错即成功。

**部署 Worker**：

```bash
npx wrangler deploy
```

部署成功后，会返回一个 Worker URL，类似：
```
https://shopping-list.<你的账号>.workers.dev
```

**验证**：

```bash
curl https://shopping-list.<你的账号>.workers.dev/health
# 应返回 {"status":"ok","service":"shopping-list",...}
```

### 3. 部署前端（Cloudflare Pages）

在 Cloudflare Dashboard → Workers & Pages → Create → Pages：

- **项目名称**：`shopping-list`
- **上传方式**：拖拽上传 `web/` 目录的**全部内容**（不是 web 目录本身）
- 或者用 Git 集成：把 `web/` 作为子目录关联 GitHub

**或者用直接上传（最简单）**：

1. 打开 `web/` 目录，全选所有文件（index.html、app.js、style.css、manifest.json、icon.svg）
2. 拖到 Cloudflare Pages 上传区域
3. 等 1 分钟构建完成

部署完成后得到 `https://shopping-list.pages.dev`（或你的自定义子域）

### 4. 配置前端指向 Worker

**编辑 `web/index.html`**，把：

```html
<script>
  window.WORKER_URL = 'https://shopping-list.YOUR-CF-ACCOUNT.workers.dev';
</script>
```

改成你的实际 Worker URL，然后重新上传 Pages。

### 5. 使用

- 打开你的 Pages URL（如 `https://shopping-list.pages.dev`）
- 首次访问点"创建家庭"
- 输入家庭名称 + 你的昵称 → 创建
- 点右上角"👥 邀请" → 复制邀请链接发给家人
- 家人点链接 → 输入昵称 → 加入
- 完成 ✅

---

## 本地开发调试

### 启动 Worker 本地开发

```bash
cd worker
npx wrangler dev
```

会启动本地服务 `http://localhost:8787`，同时可以连接本地 D1。

### 启动前端本地开发

```bash
cd web
npx serve -p 3000
```

或直接用 Python：

```bash
python -m http.server 3000
```

然后打开 `http://localhost:3000`，把 `index.html` 里的 `WORKER_URL` 改成 `http://localhost:8787`。

### 测试 API

```bash
# 健康检查
curl http://localhost:8787/health

# 创建家庭
curl -X POST http://localhost:8787/houses \
  -H "Content-Type: application/json" \
  -d '{"name":"测试家","creator":"测试"}'

# 添加项目
curl -X POST http://localhost:8787/houses/<houseId>/items \
  -H "Content-Type: application/json" \
  -d '{"name":"牛奶","category":"daily","qty":"2L","addedBy":"测试"}'

# 拉清单
curl http://localhost:8787/houses/<houseId>/items
```

---

## 目录结构

```
shopping-list/
├── README.md                    本文件
├── worker/                      Worker 后端
│   ├── index.js                 路由和处理逻辑
│   ├── schema.sql               D1 数据库结构（用 `d1 execute --remote --file` 建表）
│   ├── wrangler.toml            Worker 配置
│   └── package.json
└── web/                         前端 PWA
    ├── index.html
    ├── app.js                   业务逻辑
    ├── style.css                样式
    ├── manifest.json            PWA 配置
    └── icon.svg                 图标
```

---

## 数据模型

### 表结构

- **houses** 家庭房间（id、name、token、created_at）
- **members** 成员（id、house_id、name、token）
- **categories** 分类（预置 8 类）
- **items** 清单项目（name、category、qty、note、done、added_by）
- **history** 操作日志（action、detail、actor、at）

### 认证方式

- 创建家庭：无 token
- 加入家庭：使用邀请 token
- 其他操作：使用个人 memberToken（header `X-User-Token`）

---

## 邀请流程

```
你创建家庭
  ↓
系统生成 house_id (6 位) + house_token (12 位) + member_token (12 位)
  ↓
你打开邀请弹窗，看到邀请链接
  ↓
复制链接发到微信群
  ↓
家人点链接 → 自动填充 house_id + token → 输入昵称
  ↓
加入成功，浏览器记住 member_token，下次直接进
  ↓
你随时可以"重置邀请码"，旧的失效
```

---

## 同步机制

**简单轮询（5 秒一次）**：

- 前台页面每 5 秒 GET 一次新数据
- 页面切到后台（`visibilitychange`）自动暂停轮询
- 切回前台立刻刷新一次
- 冲突处理：最后写入胜（Last Write Wins）
- 断网时读本地缓存

**为什么不用 WebSocket**：

WebSocket 需要 Durable Objects，Workers 免费版没有。轮询延迟 5 秒，对购物清单完全够用，且完全免费。

---

## 常见问题

### Q：家人打开链接说"ID 和 token 无效"？

- 检查是不是复制全了
- 房主是否刚重置过 token（旧 token 立即失效）
- 家庭 ID 是 6 位（如 `k8f2m9`），token 是 12 位（如 `aB3k9xQ2vY1z`）

### Q：能不能导出清单？

目前不支持。如果需要，可以在 settings 页面加个"导出 JSON"按钮，调用 `GET /items` 拿全量数据即可。

### Q：能不能多人同时操作同一项？

可以，但**最后写入胜**。比如你正在改备注，家人同时在改数量，最终会有一方被覆盖。购物清单场景下这种情况极少，可以接受。

### Q：家人退出了，怎么移除他？

目前无"移除成员"功能。如果需要，可以在 Worker 里加个 `DELETE /houses/:id/members/:mid`，然后前端加个移除按钮。

### Q：数据能删除吗？

整个家庭可以随时从 D1 删除：

```bash
npx wrangler d1 execute shopping-list-db --remote \
  --command "DELETE FROM houses WHERE id='<houseId>'"
```

同时删除相关表：`members`、`categories`、`items`、`history`。

### Q：能换颜色主题吗？

编辑 `web/style.css`，改 `:root` 里的 `--primary` 即可全站换色。

---

## 未来可扩展

- 分类图标自定义
- 项目拖拽排序
- 批量导入导出
- 家庭头像/主题色
- 每日购物完成统计
- 多人提醒（微信/企微通知）
- 语音添加物品（Web Speech API）
