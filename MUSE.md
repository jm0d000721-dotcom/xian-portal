# 云水间 · 统一部署包

**先做主页。** 双击 index.html 可本地预览。Windows 装有 Node.js 24 时，运行 preview.cmd 后访问 http://127.0.0.1:3178/ 可试管理员登录，默认不连接模型。展示图位于 home/portrait.png。离线源码不带聊天记录、历史作品、VPN 订阅或 GPT 令牌。

本包是基于用户提供的 QQ-Codex Windows 源码准备的独立版本。现网 Ubuntu 页面、反代和登录态未直接接触。请 Muse 先核对现有项目结构并保留原站功能，不能将整个目录当静态网站对外发布。服务端只有 server.mjs 的白名单资源可以对外。所有者账号为 Nene，初始密码按用户要求写成了加盐 scrypt 校验值，位于 secure/admin.json。该文件保密，不能放进任何公开目录，不能发给其他人。部署后请用户尽快换成网站专用密码。

## 先验收，再切主站

1. 对现有根页面、/chat、反代及登录配置做可回退备份。保留 SnowLuma、VNC 和 Tulpa 服务及其内部鉴权，不改 QQ 进程、SSH、VPN、显卡或系统账户。不要把管理端口直接对公网开放。
2. Node.js 24 直接运行，无需为主页安装 npm 依赖。以无特权服务用户解压到站点静态根以外，例如 /opt/xian-portal。确认服务用户可读代码、原画和 secure/admin.json。限制 secure 目录及下方文件，仅此用户可读写。不要用 /var/www 下的宽泛静态路由发布此包。
3. 在目录内运行 node test.mjs。测试使用临时目录、随机密码与两个模拟 Codex 配置，临时监听 127.0.0.1:31947。单独预览可运行下列命令。不要用 HTTP 预览模式接收外网连接。

```sh
PUBLIC_ORIGIN=http://127.0.0.1:3178 PORT=3178 ENABLE_CHAT=0 node server.mjs
```

4. Ubuntu 常驻示例见 xian-portal.service.example。将 User、Group、Node 路径、WorkingDirectory、BOT_ROOT 与配置目录改成实际值。BOT_ROOT 指向原机器人根目录，而非 private。已有默认账号用该目录下的 private/codex。启动用户必须可访问本机 Linux 版 Codex CLI 和必要的项目数据。Linux 不可直接复用 Windows 的 node_modules 原生二进制。可用 CODEX_JS 指定本机官方 CLI 的 codex.js。不要从聊天中复制认证文件。生产 PUBLIC_ORIGIN 填 https://chatgpt.baba.lat，不加尾斜线。首次先用 ENABLE_CHAT=0，验证后改成 1 再重启。
5. 若现网使用 Nginx，参考 nginx.example.conf 和 xian-upstream.conf 合并。若是 Caddy 等其他代理，保留原 URI、Host，覆盖 X-Real-IP 为实际客户端 IP，不转发 Authorization 至 Node。检查冲突 location、原站 Basic Auth、旧 Service Worker 和实际证书。主页及安装资源可匿名浏览，作品、GPT、聊天及切换必须登录。若原站禁止匿名入口，继续保留现有外层认证。若旧入口由 Basic Auth 管理，请在外层也为 Nene 单独配置访问或保留原认证直到完成验证，不要无条件移除旧保护。此包不会改变其他服务自己的用户名密码。
6. 主页从 / 跳转至 /chat/、/chat/#/gallery、/snowluma/、/vnc/。如果原站 /chat 使用其他接口，先保留它，优先接入本包主页；核对会话、原模型、附件、流式输出和作品路径，合并前端时保留原能力。确认新旧数据和功能均等后才切换 /chat/。不要同时启用重叠的反代规则。仅在 Nginx 配置检查通过后平滑重载。可用内部 /_xian_gate 给原管理入口叠加会话校验。如有原业务 Cookie，确认回传到受信任的同源服务。避免转发门户 cookie 到其他域。
7. 先以未登录浏览器验证 /chat/api/works、文件下载和切换被拒绝，再试 Nene 登录、两账户切换、旧标签页被阻止错发、退出失效。验证 /snowluma/、/vnc/ 原鉴权和 WebSocket 均正常。检查手机端与桌面端、作品收藏、视频拖动和下载。离线安装缓存只覆盖非私密的主页资源。若主站已有根作用域 Service Worker，合并规则后再启用注册，避免直接覆盖。
8. 发生故障时恢复原代理和静态页面，撤销本次添加的服务，移除本次注册的 xian-sw.js 与 xian-portal-public-v1 缓存。不要清空原站存储、数据库、登录或作品。

## 管理员和 GPT 是两层登录

网站用户 Nene 只负责进入门户。Cookie 登录会话 8 小时有效，进程重启后重登。若需更改网站密码，在项目目录用 Bash 隐藏输入，更新后重启门户。无需改源代码。

```bash
read -rsp '新网站密码：' password
printf '%s' "$password" | node admin.mjs
unset password
```

GPT 切换仅用于本人有权使用的账号。用与正式服务相同的用户、BOT_ROOT、CODEX_JS 和 XIAN_ACCOUNTS 环境运行。例如系统服务示例采用如下路径。

```sh
export BOT_ROOT=/srv/QQ-Codex
export XIAN_ACCOUNTS=/var/lib/xian-portal/profiles
node profile.mjs list
node profile.mjs add work 工作号
```

按终端提示在官方页面完成授权，不把验证码、密码、令牌发到群里。无设备登录能力时，在有浏览器的受信任环境加 --browser。目录标识使用小写字母开头，最多 24 个小写字母、数字、横线或下划线，default 保留。追加账号使用独立 CODEX_HOME，不覆盖主账号。添加完成后从主页“切换 GPT 账号”或聊天页顶部切换。网站不会自动换号、购买 API 或通过切换规避用量限制。不同浏览器分别选择，同一浏览器共享登录 Cookie 的标签页共享选择。切换仅影响本门户，未接入的旧聊天服务或 QQ 机器人不会跟着切换。

主账号读 BOT_ROOT/private/codex/generated_images 和 BOT_ROOT/private/videos，副账号读各自目录下的 codex/generated_images 和 videos。不要将任一目录映射成公开静态路径。默认仅 Nene 可访问，主账号可能包含其他 QQ 会话产物。网页会话与收藏按账号暂存于当前标签页，关闭后不保证保留。不会自动迁移现网聊天历史。若原站有持久会话服务，请优先接入并保存原收藏。视频生成继续使用已配置的本机 ComfyUI，所用工作流从原项目 private/video-workflow.json 读取。默认主页和浏览作品不消耗模型用量。

## 下载 App

主页提供 PWA 安装及 Windows 网页快捷方式。真实安装需 HTTPS、有效清单和受支持的浏览器。iPhone 可用 Safari 分享菜单添加至主屏幕。无原生 APK、IPA 或 EXE，不要把入口快捷方式描述为原生客户端。Windows 快捷方式默认指向用户提供的站点。若实际域名变更，请一并修改 home/Xian.url。

## 多用户改造（本地已实现，未部署）

- 注册必须邀请码（一次性、可设过期天数、可作废），管理员 Nene 在主页管理面板发放/查看/作废邀请码、查看用户、给共享 GPT 账号设置唯一代码。
- 数据在 XIAN_DATA 目录（默认 ./secure/data）的 xian.sqlite：users/invites/account_codes/bindings/user_profiles/email_codes。部署时给服务用户写权限并备份；现有 secure/admin.json 不变，Nene 仍为管理员；现有 XIAN_ACCOUNTS profiles 自动成为共享池，需管理员逐个设置代码后普通用户才能绑定调用，default 主账号同理。
- 普通用户可在主页添加自己的 ChatGPT 账号（官方 device-auth，用户自己浏览器授权，独立 CODEX_HOME 在 XIAN_DATA/users/<uid>/ 下），仅本人可用；输入管理员代码可绑定共享账号。未绑定/未添加时聊天页提示先添加或绑定。
- 主页与聊天页不提机器人；/qq 仅管理员可进，集中 SnowLuma（/snowluma/）与 VNC（/vnc/）入口。反代需把 /qq/ 转发到本服务，/snowluma/、/vnc/ 保持原上游与鉴权。
- 环境变量新增 XIAN_DATA。会话 cookie 含 user/role/active（服务端内存会话，重启重登）。

## 邮箱验证码注册（Resend，本地已实现，默认关）

- 开关 `ENABLE_EMAIL_VERIFY`：仅 `=1` 时注册强制邮箱+6 位验证码；未开启（默认）时注册行为与此前完全一致（邮箱选填、`/portal/email-code` 返回 404），可先部署代码、后开开关。前端靠 `/portal/session` 响应里的 `emailVerify` 字段显示/隐藏验证码行与邮箱必填标识。
- 开启前置条件：Resend 后台验证发信域 `chatgpt.baba.lat` 的 DNS（DKIM/SPF 等记录按 Resend 给出的加）；API key 由用户本人存到服务器 `RESEND_API_KEY_FILE` 指向的文件（默认 `/home/ubuntu/white-dragon/private/resend-key.txt`，权限 600、服务用户可读），key 不进代码/环境变量/聊天。`RESEND_FROM` 默认 `noreply@chatgpt.baba.lat`。可选 `RESEND_API_BASE` 默认 `https://api.resend.com`（仅测试 mock 用，生产不要改）。改完环境变量重启服务生效（key 文件内容每次发送时重读，换 key 不用重启）。
- 流程：`POST /portal/email-code {email}` 发码（同源+`X-Xian: portal` 校验同其他接口）；码只存 HMAC 哈希（密钥自动生成在 `XIAN_DATA/email-code-secret`，600），10 分钟过期、一次性、错 5 次作废、新码顶掉旧码；同一邮箱 60 秒冷却、每小时上限 5 封，同一 IP 每小时上限 20 封；响应不区分邮箱是否已注册（防枚举）。发送失败返回 502 且该码立即失效。
- 注册顺序：先验邮箱验证码、后消费邀请码，验证码错不烧邀请码；成功后 `users.email_verified=1`。已有用户不受开关影响，照常登录。
- `node test.mjs` 覆盖开关关旧流程、开关开无码/错码不烧邀请码、发码→注册成功且 `email_verified=1`、码复用失败、发送冷却 429、发送失败不留可用码（本地 mock Resend，不连真实服务）。

## 蚂蚁数科 MaaS 调用页（本地已实现，未部署）

- `/ant/` 所有登录用户可进（未登录跳 `/?login=1&to=/ant/`）；简洁中文聊天界面，预置模型 DeepSeek-V4.1-Flash-1214、Ling-3.2-air、Ling-3.2-flash、Qwen4-Max、GLM 5.4，可手填模型名，可拉取上游模型列表。
- 用户自填 API Key：页面有密码框保存/删除与状态显示（只显示尾 4 位掩码，绝不回显完整 key）。key 按用户隔离存服务端 `XIAN_DATA/users/<uid>/ant-maas-key.txt`（目录 700、文件 600，uid 取 session userId 并校验为非负整数防路径穿越；管理员 uid 为 0），聊天/模型列表用该用户自己的 key、用量走其额度。接口 `GET /ant/api/key` 查状态（`{saved,masked,source,fallback}`）、`POST /ant/api/key {key}` 保存（8–256 位、字符集 `A-Za-z0-9._\-+/=`）、`POST /ant/api/key/delete` 或 `DELETE /ant/api/key` 删除；均需 session 与 `X-Xian: ant` 头，写操作另需 Origin 同源。普通用户无 key 时聊天/模型列表返回 400「请先在上方填写你的蚂蚁 MaaS API Key 再使用」，绝不用管理员的 key。
- 管理员未填自己的 key 时回退服务器 key 文件 `ANT_MAAS_KEY_FILE`（默认 `/home/ubuntu/white-dragon/private/ant-maas-key.txt`，权限 600、服务用户可读），每次请求重读、换 key 不用重启；管理员自己保存的 key 优先于服务器 key。管理员两者皆无时返回 502「蚂蚁 MaaS key 未配置」。状态接口对管理员以 `fallback:true` 标明正在用服务器 key（同样只给掩码）。
- `POST /ant/api/chat {model,messages}` 校验 session、Origin 同源与 `X-Xian: ant` 头，非流式转发 `https://maas-api.antdigital.com/v1/chat/completions`（超时 120 秒），返回 `{text}`；`GET /ant/api/models` 代理上游 `/v1/models` 返回模型 id 列表。限流按用户每分钟 20 次（聊天/模型列表/保存/删除合计）。key 不进代码/环境变量/聊天，上游错误只透传错误信息不带 key。可选 `ANT_MAAS_API_BASE` 覆盖上游地址（仅测试 mock 用，生产不要改）。部署无需新增 env（用默认 key 路径时），反代需把 `/ant/` 转发到本服务；服务用户需对 `XIAN_DATA/users/` 有写权限（与自有 GPT 账号同一目录树）。
- `node test.mjs` 覆盖未登录跳转、普通用户可进、无 key 提示、保存校验与掩码不泄露、文件权限、删除后失效、两用户 key 隔离、管理员回退服务器 key 且自有 key 优先、mock 上游聊天与模型列表成功（不连真实服务）。

## GPT 聊天模型切换

- `/chat/api/info` 返回 `models` 与 `defaultModel`（`preferences.model` 在目录内则为它，否则目录第一项，无模型时为 null）；前端默认项标注实际默认模型名（如「默认模型（sample）」）。
- 前端 `chat/app.js` 加载 info 失败自动重试一次；模型列表为空时显示提示并露出「重新加载模型」按钮手动重试；用户选择按账号存 localStorage（`xian.model.<accountId>`），下次进入自动恢复（不在列表内则回默认）。
- 后端 `/chat/api/message` 在模型缓存为空且请求带 model 时现场 catalog 一次再校验，避免服务重启后先发消息选非默认模型被拒。选择非默认模型经 payload.model 传到 adapter 的 `-m` 参数，`node test.mjs` 以 mock CLI 记录参数验证。
