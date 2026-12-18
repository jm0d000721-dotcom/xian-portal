# Xian Portal · 云水间

自托管的 ChatGPT 门户：把自己 ChatGPT 订阅的 Codex CLI 变成一个可分享的多用户网页。纯 Node.js 24、零第三方依赖，单进程监听本机端口，前面挂任意 TLS 反向代理（Caddy / Nginx 示例已附）。

## 功能

- **主页 + PWA**：中式主页、App 安装、离线外壳
- **多用户**：邀请码注册（管理员发邀请、一次性消费）、可选邮箱验证码（Resend，6 位码 10 分钟一次性、冷却与限流、错码不烧邀请码）
- **GPT 账号池**：管理员共享账号用唯一代码绑定；普通用户可添加自己的 ChatGPT 账号（官方 device-auth，自己浏览器授权，仅本人可用）
- **聊天页**：模型切换（记住选择）、联网搜索开关、图片理解、生图、视频、作品集
- **蚂蚁数科 MaaS 调用页**（`/ant/`）：登录用户自填 API Key（按用户隔离存服务端、页面只显示尾 4 位），调用 DeepSeek / Qwen / GLM / Ling 等模型
- **管理员页**（`/qq/`）：集中管理入口（示例为 QQ 机器人 SnowLuma / VNC）
- 安全：scrypt 密码哈希、同源与自定义头校验、CSP、会话隔离、key 文件 600 权限且不进浏览器

## 快速开始

```bash
node test.mjs          # 全量测试（mock 上游，不连真实服务）
PUBLIC_ORIGIN=http://127.0.0.1:3178 PORT=3178 ENABLE_CHAT=0 node server.mjs
```

生产部署（管理员初始化、反代、systemd、邮箱验证码开启步骤）见 [MUSE.md](MUSE.md) 与 `xian-portal.service.example`、`nginx.example.conf`。

## 环境变量

| 变量 | 说明 | 默认 |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | 对外访问地址（同源校验） | — |
| `PORT` | 本机监听端口 | `3178` |
| `ENABLE_CHAT` | `1` 启用聊天 | `0` |
| `BOT_ROOT` | 主账号目录（含 `private/codex` 等） | — |
| `XIAN_ACCOUNTS` | 共享账号 profiles 目录 | — |
| `XIAN_DATA` | 用户/邀请/绑定 sqlite 与用户目录 | `./secure/data` |
| `CODEX_JS` | Codex CLI 入口路径 | — |
| `ENABLE_EMAIL_VERIFY` | `1` 注册强制邮箱验证码 | `0` |
| `RESEND_API_KEY_FILE` | Resend key 文件（600） | 见 MUSE.md |
| `RESEND_FROM` | 验证码发件人 | `noreply@chatgpt.baba.lat` |
| `ANT_MAAS_KEY_FILE` | 管理员蚂蚁 MaaS 回退 key 文件 | 见 MUSE.md |

## 说明

本项目通过官方 Codex CLI 与 ChatGPT 订阅交互，不购买 API、不绕过平台限制；请遵守 OpenAI 与各模型服务商的使用条款。密钥、账号数据只存部署者自己的服务器，切勿提交到仓库（`.gitignore` 已覆盖）。

## License

MIT © Tianhe Zhao
