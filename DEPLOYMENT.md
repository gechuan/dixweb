# 部署与自动更新说明

## 当前架构

| 环节 | 运行位置 | 说明 |
| --- | --- | --- |
| 代码仓库 | GitHub `gechuan/dixweb` | 唯一代码与内容数据来源 |
| 定时触发 | Cloudflare Worker Cron | 北京时间每天 08:35 更新资讯与探索，21:35 只更新探索；均通过 GitHub API 触发 `workflow_dispatch` |
| 资讯抓取与处理 | GitHub Actions | 抓取昨日 128 个 RSS 源，用 DeepSeek 生成中文标题、话题和导读 |
| 探索趋势抓取 | GitHub Actions 构建前执行 | 获取 Hugging Face Papers、Product Hunt 与 GitHub Trending，并用 DeepSeek 改写；HF 优先最新 Daily Papers 日期，同日期再按 upvotes 排序 |
| 网站构建 | GitHub Actions | `npm run build:fresh`，产物输出到 `dist/` |
| 托管 | Cloudflare Workers Static Assets | Worker 名称 `dixweb` |
| 线上入口 | Cloudflare | `https://www.deepintox.com`，Worker 地址 `https://dixweb.gechuan.workers.dev` |

这条链路不依赖本机电脑开机；定时触发由 Cloudflare Cron 负责，实际抓取、构建、提交和部署运行在 GitHub Actions 上。
当前生产环境不需要 Cloudflare Pages，也不需要 Cloudflare 的 Git 集成；部署由 GitHub Actions 调用 Wrangler 完成。

## 必需 Secrets

在 GitHub 仓库的 **Settings → Secrets and variables → Actions** 中配置：

| 位置 | Secret | 用途 |
| --- | --- | --- |
| GitHub Actions | `DEEPSEEK_API_KEY` | 生成资讯中文标题、话题聚类、编辑导读，以及探索趋势的中文标题与摘要 |
| GitHub Actions | `CLOUDFLARE_API_TOKEN` | 通过 Wrangler 部署 `dixweb` Worker |
| Cloudflare Worker | `GITHUB_DISPATCH_TOKEN` | Worker Cron 调用 GitHub API 触发 workflow |

### DeepSeek token

使用 DeepSeek 开放平台的 API Key。注意：网页/App 会员与 API 额度不是同一概念；如果会员不包含 API 额度，API 调用仍会计费。

### Cloudflare token

在 Cloudflare **My Profile → API Tokens → Create Token → Custom Token** 创建：

- Permissions：`Account Settings : Read`
- Permissions：`Workers Scripts : Edit`
- Account Resources：`Include → Gechuan@icloud.com's Account`

当前 `wrangler.jsonc` 只部署 Worker 与静态资源，没有修改路由，因此不需要 `Workers Routes` 权限。创建后复制只显示一次的 Token Value，并填入 GitHub 的 `CLOUDFLARE_API_TOKEN`。

可用命令确认 GitHub secret 名称已配置：

```bash
gh secret list --repo gechuan/dixweb
```

### GitHub dispatch token

在 GitHub **Settings → Developer settings → Fine-grained tokens → Generate new token** 创建：

- Repository access：Only select repositories → `gechuan/dixweb`
- Permissions：`Actions : Read and write`
- Token 过期时间建议设置为较长周期，并记录续期日期

创建后把 token 配置到 Cloudflare Worker：

```bash
npx wrangler secret put GITHUB_DISPATCH_TOKEN
npx wrangler secret list
```

这个 token 只用于 Cloudflare Worker 调用 `workflow_dispatch`，不会写入仓库。

## 自动更新

触发器：`wrangler.jsonc` 中的 Cloudflare Worker Cron。

- 早间 Cron：`35 0 * * *`，即北京时间每天 **08:35**，以 `all` 模式更新资讯与探索。
- 晚间 Cron：`35 13 * * *`，即北京时间每天 **21:35**，以 `trends` 模式只更新探索，不重复抓取或处理 RSS。
- Cloudflare Worker 调用 GitHub `workflow_dispatch`，通过 `inputs.mode` 指定更新范围。
- Workflow 文件：`.github/workflows/daily-update.yml`。
- 早间资讯抓取窗口：北京时间昨天 00:00–24:00。
- 早间流程：抓取资讯 → DeepSeek 处理 → 刷新趋势并用 DeepSeek 改写 → Astro 构建 → 提交数据快照 → 部署 Cloudflare。
- 晚间流程：刷新趋势并用 DeepSeek 改写 → Astro 构建 → 提交数据快照 → 部署 Cloudflare。
- 输出快照：`src/data/rss.json`、`src/data/trends.json`；晚间只更新后者。
- 中间文件：`rss-pipeline/news_*.json` 只留在 runner，本地已忽略。

Cloudflare Cron 只负责触发；更新和部署仍在 GitHub Actions 中执行。GitHub 原生 `schedule` 已移除，避免同一任务被触发两次。

## 手动触发与观察

在 GitHub Actions 页面选择 **Daily content update → Run workflow**，或使用命令：

```bash
# 资讯与探索全部更新
gh workflow run 'Daily content update' \
  --repo gechuan/dixweb \
  --ref main \
  -f mode=all

# 只更新探索
gh workflow run 'Daily content update' \
  --repo gechuan/dixweb \
  --ref main \
  -f mode=trends
```

查看最近任务：

```bash
gh run list \
  --repo gechuan/dixweb \
  --workflow 'Daily content update' \
  --limit 5
```

跟踪一次任务：

```bash
gh run watch <run-id> \
  --repo gechuan/dixweb \
  --exit-status
```

## 发布普通代码或内容改动

普通改动提交并推送到 `main` 后，可手动触发 **Daily content update** 完成云端构建和部署。也可以在已登录 Cloudflare 的本机执行：

```bash
npm run deploy
```

首次使用本机部署前执行：

```bash
npx wrangler login
```

如果不想走 OAuth，也可以给终端临时设置 `CLOUDFLARE_API_TOKEN` 后运行 `npm run deploy`。

## 本地构建与更新

```bash
npm install
npm run build
npm run preview
```

只刷新资讯与趋势数据并完成正式构建，不部署：

```bash
DEEPSEEK_API_KEY='你的-api-key' ./scripts/update-content.sh
```

单独刷新探索趋势并构建：

```bash
DEEPSEEK_API_KEY='你的-api-key' npm run build:fresh
```

`npm run build` 只检查已有数据快照并构建页面，适合本地预览。`npm run build:fresh` 会执行 `scripts/fetch-trends.mjs`，抓取源头数据并调用 DeepSeek 改写标题与摘要。缺少 `DEEPSEEK_API_KEY`、趋势源抓取失败或改写结果校验失败时命令都会失败，不会静默部署旧快照；脚本内置短重试，偶发网络抖动可重跑。

## 上线验证

每次部署后检查：

```bash
curl -I https://www.deepintox.com
curl -L --max-time 30 -sS https://www.deepintox.com/rss | grep -m 1 'reader-item'
curl -L --max-time 30 -sS https://www.deepintox.com/trends | grep -m 1 '数据日期'
```

同时确认 GitHub Actions 全绿，并查看最新提交是否为 `自动更新资讯与探索` 或 `自动更新探索`。晚间任务应只改动 `src/data/trends.json`。

## 回滚

### 只回滚线上版本

在 Cloudflare 控制台进入 **Workers & Pages → dixweb → Deployments**，选择上一个正常版本并回滚。也可以使用：

```bash
npx wrangler deployments list
npx wrangler rollback <version-id>
```

### 回滚错误数据

如果资讯内容本身有问题，先在 GitHub 回滚或修正对应的数据提交，再重新触发 workflow：

```bash
git revert <commit-id>
git push origin main
gh workflow run 'Daily content update' --repo gechuan/dixweb --ref main -f mode=all
```

只回滚 Cloudflare 不会修改 Git 中的数据快照；下一次自动任务会把旧快照重新部署回来。

## 常见故障

| 现象 | 原因与处理 |
| --- | --- |
| `Invalid access token [code: 9109]` | GitHub secret 里不是有效 Token Value，或误填了 token 名称、Account ID。重新复制 Cloudflare 只显示一次的 token 并更新 secret |
| `No access to the specified service` | Token 没有选中正确 Cloudflare account，或缺少 `Workers Scripts : Edit` |
| DeepSeek 报 `Invalid leading whitespace` | 代码已自动去除 API key 首尾空白；若仍出现，检查是否误填了其他字段 |
| `git push` 在 Actions 内被拒绝 | 运行期间有新提交进入 `main`，重新手动触发 workflow |
| Cloudflare Cron 没触发 workflow | 先执行 `npx wrangler secret list` 确认 `GITHUB_DISPATCH_TOKEN` 存在，再用 `npx wrangler tail` 观察错误，必要时重新执行 `npx wrangler secret put GITHUB_DISPATCH_TOKEN` |
| GitHub dispatch token 过期 | 重新生成 fine-grained token，更新 `GITHUB_DISPATCH_TOKEN`，并手动触发一次 workflow 验证 |
| 趋势抓取或改写失败 | 脚本会拒绝发布旧快照；先确认 `DEEPSEEK_API_KEY` 有效，再查看 Hugging Face、Product Hunt、GitHub Trending 或 DeepSeek 的上游状态后重跑 workflow |

## 资源与成本

- Cloudflare：每天两次静态资源部署，访问请求模式不变，额外成本基本为 0。
- GitHub Actions：早间全量更新与晚间探索更新分开执行，晚间不安装 Python 依赖，通常在免费额度内。
- DeepSeek：按 API 用量计费；资讯每天处理一次，探索页 30 条改写每天两次，是唯一需要关注的可变成本。
