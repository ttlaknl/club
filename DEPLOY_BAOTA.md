# 澜庭私密会所管理系统（ClubHarmony）宝塔面板生产环境部署手册

> 本文档适用于将本系统部署至 **Linux 云服务器 + 宝塔面板（BT-Panel）** 生产环境。文档所有路径、端口、环境变量与构建命令均严格对应当前代码仓库。

---

## 一、系统架构与目录结构

系统采用前后端分离 + MySQL 8.x 单体高内聚架构：

| 模块目录 | 技术栈 | 生产构建产物 | 说明 |
| :--- | :--- | :--- | :--- |
| `server/` | Node.js 22 + Express + TypeScript + `mysql2` | `server/dist/index.js` | 核心业务 API 服务，默认监听 `3001` 端口，内置 MySQL 自动建表（31 张 InnoDB 表）与幂等初始化 |
| `admin-web/` | Vue 3 + TypeScript + Element Plus + Vite | `admin-web/dist/` | 管理后台 Web 与手机扫码收银端（静态资源，由 Nginx 托管并代理 `/api/`） |
| `client-uniapp/` | Vue 3 + TypeScript + Vite（含多端适配层） | `client-uniapp/dist/` | 会员端 H5（静态资源，由 Nginx 托管并代理 `/api/`） |

---

## 二、服务器与宝塔软件环境要求

1. **服务器规格建议**：2 核 4G 内存及以上，系统盘 40G+（推荐 **Ubuntu 22.04 LTS** / **Debian 12** / **Rocky Linux 9**）。
2. **宝塔软件商店必装组件**：
   - **Nginx**（建议 `1.24+`）
   - **MySQL 8.0 或 8.4**（**强制要求 MySQL 8.0.13 及以上**，因 [schema.ts](server/src/db/schema.ts) 中 `LONGTEXT` 字段使用了表达式默认值 `DEFAULT ('...')`，**不支持 MySQL 5.7**）
   - **Node.js 版本管理器**（在宝塔「软件商店」安装后，安装并切换至 **Node.js v22.x LTS**）
3. **云厂商安全组与宝塔防火墙端口**：
   - **必须放行**：`80`（HTTP）、`443`（HTTPS）
   - **禁止对公网放行**：`3001`（后端 Node API，仅本机 `127.0.0.1` 供 Nginx 反代）、`3306`（MySQL，仅允许本机连接）

---

## 三、推荐部署方案：宝塔原生部署（MySQL 8 + Node 项目 + Nginx）

### 步骤 1：创建 MySQL 8.x 数据库
1. 登录宝塔面板 -> **数据库** -> **添加数据库**。
2. 填写参数：
   - **数据库名**：`club_harmony`
   - **用户名**：`club_harmony`（或自定义专用账号）
   - **密码**：生成强随机密码并妥善记录
   - **编码**：务必选择 **`utf8mb4`**（排序规则 `utf8mb4_unicode_ci`）
   - **访问权限**：保持「本地服务器（127.0.0.1）」

> **说明**：代码已兼容宝塔单库授权用户——后端启动时（[database.ts](server/src/db/database.ts) `ensureDatabaseExists`）会优先直接连接已创建好的 `club_harmony` 库，无需全局 `CREATE DATABASE` 权限；首次启动自动创建全部 31 张业务表并初始化角色与基础目录。

---

### 步骤 2：上传代码并执行生产构建
建议项目根目录统一放在 `/www/wwwroot/clubharmony`（可通过 Git 拉取或打包上传）：

```bash
cd /www/wwwroot/clubharmony

# 1. 构建后端（需先安装 devDependencies 执行 tsc 编译，再清理开发依赖或保留）
cd /www/wwwroot/clubharmony/server
npm ci
npm run build
npm prune --omit=dev

# 2. 构建管理后台前端
cd /www/wwwroot/clubharmony/admin-web
npm ci
npm run build

# 3. 构建会员端 H5 前端
cd /www/wwwroot/clubharmony/client-uniapp
npm ci
npm run build
```

构建完成后确认以下产物存在：
- `/www/wwwroot/clubharmony/server/dist/index.js`
- `/www/wwwroot/clubharmony/admin-web/dist/index.html`
- `/www/wwwroot/clubharmony/client-uniapp/dist/index.html`

---

### 步骤 3：生成并锁定生产环境密钥（极其重要）

系统有三类加密用途使用了环境密钥，**一旦上线产生真实会员和网关配置后，严禁修改 `PHONE_OBFUSCATION_SECRET` 与 `CONFIG_SECRET`**，否则历史加密手机号和已保存的支付/短信密钥将无法解密还原！

在服务器终端生成 4 组 32 位以上强随机密钥并记录保存：
```bash
openssl rand -hex 32   # 分别执行 4 次，用于 JWT / DYNAMIC_CODE / PHONE_OBFUSCATION / CONFIG_SECRET
```

---

### 步骤 4：在宝塔创建后端 Node 服务
1. 打开宝塔面板 -> **网站** -> **Node 项目** -> **添加 Node 项目**。
2. 按下表填写关键参数：
   - **项目目录**：`/www/wwwroot/clubharmony/server`
   - **项目名称**：`clubharmony-server`
   - **启动选项**：自定义启动命令 -> `node --no-warnings dist/index.js`
   - **运行端口**：`3001`
   - **Node 版本**：选择已安装的 `v22.x`
   - **环境变量**（在项目设置中逐行填入，或写入启动环境配置）：

```env
NODE_ENV=production
PORT=3001
TZ=Asia/Shanghai

# 数据库连接（对应步骤 1 宝塔创建的 MySQL 8.x）
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=club_harmony
MYSQL_PASSWORD=替换为步骤1的数据库密码
MYSQL_DATABASE=club_harmony

# 安全与加密主密钥（替换为步骤 3 生成的强随机字符串，勿用默认值！）
JWT_SECRET=替换为64位随机十六进制字符串1
DYNAMIC_CODE_SECRET=替换为64位随机十六进制字符串2
PHONE_OBFUSCATION_SECRET=替换为64位随机十六进制字符串3
CONFIG_SECRET=替换为64位随机十六进制字符串4
```

3. 启动项目后点击「项目日志」，应看到：
   ```text
   🏯 澜庭私密会所管理系统 API 服务已启动
   🌐 服务地址: http://localhost:3001/api/health
   💾 数据库连接: mysql://club_harmony@127.0.0.1:3306/club_harmony
   ```
   *(若仍看到 `默认密钥兜底值` 警告，说明环境变量未正确注入，请立即检查重启。)*

4. 在服务器本机验证后端健康接口：
   ```bash
   curl http://127.0.0.1:3001/api/health
   ```
   应返回 `{"status":"ok","service":"ClubHarmony Backend API",...}`。

---

### 步骤 5：创建双前端站点与 Nginx 反向代理 + HTTPS 证书

建议准备两个已完成 DNS A 记录解析的二级域名：
- 管理后台域名：例如 `admin.yourdomain.com`
- 会员端 H5 域名：例如 `vip.yourdomain.com`

#### 5.1 创建管理后台站点（`admin.yourdomain.com`）
1. 宝塔面板 -> **网站** -> **PHP/纯静态项目** -> **添加站点**：
   - **域名**：`admin.yourdomain.com`
   - **根目录**：`/www/wwwroot/clubharmony/admin-web/dist`
   - **PHP 版本**：**纯静态**
2. 进入该站点 **设置 -> SSL -> Let's Encrypt**，勾选域名申请免费证书，申请成功后开启右上角 **「强制 HTTPS」**。
   > **提示**：手机收银端内置摄像头扫码（`jsQR`）在现代手机浏览器中**强制要求 HTTPS 安全上下文**，因此生产环境务必开启 HTTPS。
3. 进入该站点 **设置 -> 配置文件**，在 `server { ... }` 块内合适位置（建议在 `location ~ \.well-known` 之后、其他静态正则规则之前）加入以下配置：

```nginx
    client_max_body_size 10m;

    # 后端 API 反向代理（^~ 确保优先生效，不被静态规则劫持）
    location ^~ /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }

    # 入口 HTML 禁止强缓存，保证发版即时更新
    location = /index.html {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        try_files $uri =404;
    }

    # 前端 SPA fallback
    location / {
        try_files $uri $uri/ /index.html;
    }
```

   *(注意检查宝塔默认配置中是否已有 `location /` 或防盗链后缀规则拦截静态资源，避免与上方 `location /` 冲突。)*

#### 5.2 创建会员端 H5 站点（`vip.yourdomain.com`）
1. 同样在 **PHP/纯静态项目** 添加站点：
   - **域名**：`vip.yourdomain.com`
   - **根目录**：`/www/wwwroot/clubharmony/client-uniapp/dist`
   - **PHP 版本**：**纯静态**
2. 申请 **Let's Encrypt SSL 证书** 并开启 **「强制 HTTPS」**（微信公众号授权回调与小程序关联同样强依赖 HTTPS）。
3. 在站点 **配置文件** 中加入与 5.1 完全一致的 `client_max_body_size 10m;`、`location ^~ /api/`、`location = /index.html` 和 `location /` 配置块并重载 Nginx。

---

## 四、备选方案：宝塔 Docker Compose 部署

若服务器上希望完全沿用容器化部署：
1. 在宝塔面板安装 **Docker** 模块（含 Docker Compose）。
2. 将项目上传至 `/www/wwwroot/clubharmony`，在同级目录新建 `.env` 文件覆盖默认密钥与数据库密码：
   ```env
   MYSQL_ROOT_PASSWORD=强随机MySQLRoot密码
   JWT_SECRET=64位随机字符串1
   DYNAMIC_CODE_SECRET=64位随机字符串2
   PHONE_OBFUSCATION_SECRET=64位随机字符串3
   CONFIG_SECRET=64位随机字符串4
   ADMIN_PORT=18080
   CLIENT_PORT=18081
   SERVER_PORT=13001
   ```
   *(建议编辑 [docker-compose.yml](docker-compose.yml) 将宿主机端口映射改为 `127.0.0.1:18080:80`、`127.0.0.1:18081:80`，避免绕过宝塔 Nginx 直接暴露容器 HTTP 端口；MySQL `3306` 若不从外网直连也应改为仅内部网络或绑定 `127.0.0.1`。)*
3. 启动容器：
   ```bash
   cd /www/wwwroot/clubharmony
   docker compose up -d --build
   ```
4. 在宝塔新建两个反向代理站点（`admin.yourdomain.com` 代理 `http://127.0.0.1:18080`，`vip.yourdomain.com` 代理 `http://127.0.0.1:18081`）并申请 Let's Encrypt HTTPS 证书。

---

## 五、首次上线验收与安全初始化清单（必做）

### 1. 连通性与零演示数据确认
访问 `https://admin.yourdomain.com/api/health` 与 `https://vip.yourdomain.com/api/health`，确认均返回 `{"status":"ok",...}`。

### 2. 立即修改全部默认后台账号密码
系统首次冷启动会在 `staff_users` 自动创建 5 个岗位初始账号（初始登录密码均为 **`123456`**）：

| 用户名 | 角色代码 | 岗位名称 | 默认登录密码 |
| :--- | :--- | :--- | :--- |
| `boss` | `SUPER_ADMIN` | 董事长 / 总经理 | `123456`（二级特权解密口令默认 `888888`） |
| `finance` | `FINANCE` | 财务主管 | `123456` |
| `purchasing` | `PURCHASING` | 采购与库管主管 | `123456` |
| `cashier` | `CASHIER` | 收银执事 | `123456` |
| `manager` | `ACCOUNT_MANAGER` | 客户经理 / 专属管家 | `123456` |

- **必做操作 1**：使用 `boss` 登录管理后台，在右上角修改自身密码，并在「品牌与权限设置 -> 多级角色权限矩阵与员工账号管理」中重置其余 4 个岗位账号的密码（不需要的账号设为停用）。
- **必做操作 2（修改超管二级解密口令）**：`boss` 的真实手机号特权解密二级口令（`super_decrypt_pwd_hash`）目前默认值为 `888888`，后台界面暂未开放自助修改入口，**上线前务必在服务器通过 Node 脚本生成新密码哈希并更新数据库**（下面命令把 `NEW_SUPER_PWD` 换成强口令后执行）：
  ```bash
  cd /www/wwwroot/clubharmony/server
  node -e '
    const crypto = require("node:crypto");
    const pwd = "替换为新的超管二级解密口令";
    const salt = crypto.randomBytes(16).toString("hex");
    const derived = crypto.pbkdf2Sync(pwd, salt, 10000, 32, "sha256").toString("hex");
    console.log("UPDATE staff_users SET super_decrypt_pwd_hash = \x27pbkdf2$" + salt + "$" + derived + "\x27 WHERE username = \x27boss\x27;");
  '
  ```
  将输出的 SQL 在宝塔 **数据库 -> phpMyAdmin / 命令行** 中执行生效。

### 3. 后台品牌与第三方网关参数配置
登录管理后台 -> **品牌与权限设置**：
1. **会所品牌设置 Tab**：
   - 将 **「会员端专属访问域名」**（`client_portal_url`）填写为 `https://vip.yourdomain.com`，保存后后台复制的贵宾推广链接将自动使用正式域名。
2. **支付与短信网关配置 Tab**：
   - **微信支付 v3 / 支付宝 RSA2**：配置商户号、证书/RSA2 私钥与 `https://` 异步回调 URL 并切换为正式模式；
   - **云短信网关**：选择 `ALIYUN` 或 `TENCENT`，填入 Key、已备案签名及各业务场景模板 CODE，点击「自检完整性」；
   - **微信公众号（`WECHAT_MP`）**：填入公众号 `AppID` / `AppSecret` 切换为「微信服务号实盘」，并在微信公众平台后台设置**网页授权域名**为 `vip.yourdomain.com`；
   - **微信小程序（`WECHAT_MINIAPP`）** & **全端登录策略（`AUTH_LOGIN_POLICY`）**：按需配置小程序密钥、手机号一键登录开关、短信一键登录开关、验证码有效期及密码连错锁定阈值。

---

## 六、宝塔自动化备份、发版更新与故障排查

### 1. 宝塔定时备份策略（必配）
1. 宝塔面板 -> **计划任务** -> **添加任务**。
2. 任务类型选择 **「备份数据库」**：
   - 备份目标：`club_harmony`
   - 执行周期：每天凌晨 `03:30`
   - 保留份数：`14` 份以上，并建议绑定阿里云 OSS / 腾讯云 COS 插件实现异地容灾备份。
3. 重要代码及 `.env` / 密钥备份：升级前妥善保留步骤 3 中的 4 个核心密钥。

### 2. 生产版本日常更新流程
```bash
cd /www/wwwroot/clubharmony
git pull   # 或上传新代码包（切勿覆盖服务器上的 .env / 密钥配置）

# 若更新了后端代码：
cd /www/wwwroot/clubharmony/server
npm ci && npm run build && npm prune --omit=dev
# 然后在宝塔「Node 项目」中点击重启 clubharmony-server

# 若更新了管理后台前端：
cd /www/wwwroot/clubharmony/admin-web
npm ci && npm run build

# 若更新了会员端 H5：
cd /www/wwwroot/clubharmony/client-uniapp
npm ci && npm run build
```

### 3. 常见上线故障排查

| 现象 | 常见原因 | 处理方式 |
| :--- | :--- | :--- |
| 后端启动报错 `Invalid default value for 'photos'` 或建表失败 | 宝塔装成了 **MySQL 5.7** | 卸载 MySQL 5.7，安装 **MySQL 8.0 或 8.4** 后重建 `club_harmony` 库 |
| 打开页面正常，但登录或接口报 `404` / `502` | Nginx 未配置 `location ^~ /api/` 或 Node 服务未运行 | 检查宝塔 Node 项目是否运行在 `3001`，检查 Nginx 是否加了 `location ^~ /api/` 代理 |
| 手机收银页面点击扫码无法调用摄像头 | 使用了 `http://` 访问而非 `https://` | 为站点配置 SSL 证书并开启「强制 HTTPS」 |
| 微信授权提示 `redirect_uri 参数错误` | 微信公众号后台未加白名单域名 | 登录微信公众平台，将 `vip.yourdomain.com` 加入网页授权域名并上传校验文件至 `client-uniapp/dist/` |
| 更新密钥后旧会员手机还原报错或网关解密异常 | 更换了 `PHONE_OBFUSCATION_SECRET` 或 `CONFIG_SECRET` | 恢复原密钥后重启 `clubharmony-server` |

---

## 七、GitHub Actions CI/CD 自动化流水线配置

项目已内置 [ci-cd.yml](.github/workflows/ci-cd.yml)，每次向 `main` 或 `master` 分支推送代码时自动执行两阶段任务：
1. **CI 构建与全量测试（`ci-build-and-test`）**：自动拉起 `MySQL 8.4` 容器，编译 `server` 并运行 `dist/tests/coreVerification.js`（测试 1–10），同时校验 `admin-web` 与 `client-uniapp` 生产编译。
2. **CD 自动发布至生产服务器（`deploy-production`）**：CI 通过后通过 SSH 自动同步代码至目标服务器并完成构建重启与 `/api/health` 探活。

### 启用自动部署需在 GitHub 仓库配置的 Secrets / Variables
进入 GitHub 仓库 **Settings -> Secrets and variables -> Actions**：

- **Secrets（必填才触发自动部署；未填写时仅运行 CI，不阻塞流水线）**：
  - `PROD_SSH_KEY`：可登录目标服务器（如 `110.42.234.112`）的 SSH **私钥**完整内容（对应服务器 `/root/.ssh/authorized_keys`）
  - `PROD_HOST`：服务器 IP（默认 `110.42.234.112`）
  - `PROD_USER`：SSH 用户名（默认 `root`）
  - `PROD_PORT`：SSH 端口（默认 `22`）
- **Variables（可选）**：
  - `DEPLOY_MODE`：填 `baota`（默认，适配宝塔原生模式）或 `docker`（适配 Docker Compose 模式）
  - `DEPLOY_PATH`：服务器部署目录（默认 `/www/wwwroot/clubharmony`）
  - `SERVER_RESTART_CMD`：宝塔 Node 项目重启命令（例如 `bash /www/server/nodejs/vhost/scripts/clubharmony-server.sh restart` 或 `pm2 restart clubharmony-server`）

