# 家庭共享购物清单

一个 Cloudflare Pages + Functions + D1 的极简购物清单，全家人共享一份，浏览器打开就能用（PWA 可添加到主屏）。

> **架构说明**：前端（Pages）和 API（Pages Functions）在**同一个域名**下（如 `shopping-list-c6p.pages.dev`），没有跨域问题，不需要单独的 Worker 域名，国内网络环境也能直接访问。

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
| Functions 请求 | ~1500 次 | 10 万/天 | 0.15% |
| D1 写入 | ~100 次 | 500 万/天 | 0.002% |
| D1 存储 | <1MB | 5GB | 0.02% |

**完全免费额度内，一个家庭用 10 年都用不完。**

---

## 目录结构

```
shopping-list/
├── README.md                    本文件
├── wrangler.toml               根配置（Pages 构建 + D1 绑定）
├── functions/                   Pages Functions（必须放在仓库根，不能放 web/ 里）
│   └── api/[[path]].js           所有 /api/* 请求的入口（同域，无 CORS）
│       └── schema.sql            D1 建表 SQL（部署时手动执行）
└── web/                         Pages 静态站点（构建输出目录）
    ├── index.html
    ├── app.js                    业务逻辑
    ├── style.css                样式
    ├── manifest.json            PWA 配置
    ├── icon.svg                 图标
    └── icon-*.png                PWA 图标
```

---

## 部署步骤

### 1. 准备工作

需要：
- Cloudflare 账号（免费注册 https://dash.cloudflare.com）
- GitHub 仓库（已推好代码）

### 2. 创建 D1 数据库

```bash
npx wrangler d1 create shopping-list-db
# 会返回 database_id
```

把返回的 `database_id` 填到根目录 `wrangler.toml` 里：

```toml
[[d1_databases]]
binding = "DB"
database_name = "shopping-list-db"
database_id = "你的-D1-ID"
```

### 3. 建表

```bash
# 使用根目录的 wrangler.toml（因为绑定在根配置）
npx wrangler d1 execute shopping-list-db --remote --file functions/api/schema.sql
```

> 注意：D1 绑定是配置在**根目录** `wrangler.toml` 里的，所以建表也用它。

### 4. 部署 Pages

1. Cloudflare Dashboard → Workers & Pages → Create → Pages → **Connect to Git**
2. 选 `shopping-list` 仓库
3. **Framework preset**：`None`
4. **Build command**：留空
5. **Build output directory**：`web`
6. **Root directory**：留空
7. 保存部署

> 关键：Pages Functions 必须放在**仓库根目录**的 `functions/` 文件夹里（**不能**放在构建输出目录 `web/` 内），否则 Cloudflare 构建时不会识别，`/api/*` 会回退成静态页面。

### 5. 验证

部署完成后访问 `https://你的项目.pages.dev/api/health`，应返回：
```json
{"status":"ok","service":"shopping-list","ts":"..."}
```

然后访问首页，创建家庭 → 添加物品 → 邀请家人。

---

## 本地开发

### 本地跑 Functions

```bash
npx wrangler pages dev web
```

会启动本地服务，同时连接本地 D1。第一次会提示装依赖。

### 本地建表（本地 D1）

```bash
npx wrangler d1 execute shopping-list-db --local --file functions/api/schema.sql
```

---

## 同步机制

**简单轮询（5 秒一次）**：
- 前台页面每 5 秒 GET 一次新数据
- 页面切到后台（`visibilitychange`）自动暂停轮询
- 切回前台立刻刷新一次
- 冲突处理：最后写入胜（Last Write Wins）

---

## 常见问题

### Q：API 和页面同域吗？

A：是的。前端在 `https://项目.pages.dev/`，API 在 `https://项目.pages.dev/api/*`，完全同域，无 CORS，无 DNS 问题。

### Q：之前那个 `worker/` 目录和 `workers.dev` 域名怎么办？

A：已废弃。API 已迁移到 Pages Functions（`functions/api/`），不需要单独的 Worker。Git 里删掉即可。

### Q：邀请链接

房主在页面右上角 👥 → 复制邀请链接（`https://项目.pages.dev/#家庭ID?token=邀请码`）→ 发给家人。

### Q：怎么清空已完成？

底部"🧹 清空已完成"按钮。

### Q：能换颜色主题吗？

编辑 `web/style.css`，改 `:root` 里的 `--primary` 即可全站换色。

---

## 未来可扩展

- 分类图标自定义
- 项目拖拽排序
- 批量导入导出
- 每日购物完成统计
- 语音添加物品（Web Speech API）