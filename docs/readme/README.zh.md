<div align="center">

<img src="../assets/logo.svg" alt="felis 的像素猫" width="120" height="120">

# felis

**在你自己的机器上运行的一支主动式 AI 智能体团队。**

智能体有名字、有角色、有记忆，还有属于自己的电脑，不必等你开口就会开始工作。自托管，使用你自己的密钥或订阅。

[🇬🇧 English](../../README.md) · [🇫🇷 Français](README.fr.md) · [🇪🇸 Español](README.es.md) · [🇩🇪 Deutsch](README.de.md) · [🇯🇵 日本語](README.ja.md) · [🇨🇳 中文](README.zh.md)

[快速开始](#快速开始) · [功能](#功能) · [对外开放实例](../exposer.md) · [开发](#开发)

</div>

---

## 为什么选择 felis

大多数助手等一条消息、回答、然后忘记。felis 的出发点正相反：你的智能体是**同事**。它们住在类似 Discord 的聊天空间里，会自己醒来（收到邮件、到了时间、发生事件），在自己的电脑上工作，会记住事情，并在重要操作之前征求你的同意。一切都留在你手里：一个容器、一个 SQLite 文件、静态加密的密钥。

## 功能

- **Discord 风格的聊天**：工作区、频道、讨论串、私信、`@提及`、`#制品`，流式回复在网络中断后可继续。
- **智能体就是文件**：每个智能体是一个 `.md`（YAML 头部 + 指令），可阅读、可版本管理、可编辑。负责人智能体可以在自身权限范围内创建和管理下属。
- **自选模型**：通过 API 密钥（OpenCode Go、DeepSeek、OpenAI、Anthropic、OpenRouter、Inception），或通过订阅（经 Claude Agent SDK 的 Claude、经 `codex app-server` 的 Codex）。每个智能体可单独调节思考强度。
- **每个智能体一台电脑**：容器中的真实 Linux 桌面（Shell、文件、Chromium），可在浏览器中实时查看屏幕并**接管**：你点击，智能体接着干。支持带队列的共享电脑，以及移交给人类（登录、验证码）。
- **主动式**：触发器、心跳、工作流；传感器（隔离读取的 IMAP 邮箱、OAuth 的 Google 日历）；推送通知。
- **记忆与资料库**：分类型的记忆（永久、被提及、推断、临时），你可以查看、修改和删除；带 `[[维基链接]]` 的 Markdown 资料库，兼容 **Obsidian** 保险库格式；可复用的技能。
- **工具**：完整的 MCP 客户端（stdio、HTTP、OAuth）、Playwright 浏览器、语言服务器、子智能体、⌘K、生成式界面（A2UI），以及对话中的文件。
- **制品与设计**：智能体可创建**网页应用**或**设计**，带版本管理，可通过**链接发布**，无需账号。
- **安全第一**：智能体的所有操作都经过唯一的检查点 `authorize()`；审批卡片；AES-256-GCM **密钥库**（智能体只接触 `{{vault:名称}}` 引用，永远看不到真实值）；智能体绝不能修改自己的权限、模型或预算；通过密码登录，可选用**通行密钥**或 TOTP 作为第二重验证。
- **精心打磨**：界面支持法语和英语，浅色与深色主题，可安装的应用（PWA）。

## 快速开始

### 在 Mac 上，无需服务器

下载应用：[Apple 芯片 Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-arm64.dmg) 或 [Intel Mac](https://github.com/thx-42/felis/releases/latest/download/felis-mac-x64.dmg)。把 felis 拖到“应用程序”；首次启动时，在 系统设置 › 隐私与安全性 › “仍要打开” 中确认。然后选择“在这台 Mac 上使用 felis”：应用会自行下载并运行 felis。它也可以连接到托管在别处的实例。

### 在服务器上

前提：带 Compose 的 Docker。`ghcr.io` 上发布的镜像（`felis` 和 `felis-computer`，amd64 和 arm64）会在 `main` 每次更新和每次发版时由 GitHub 构建。每个版本还会在 [releases](https://github.com/thx-42/felis/releases) 中发布 `felis-node`（macOS 和 Linux）：`./felis-node pair <代码> --server <URL>`。

```sh
curl -fsSLO https://raw.githubusercontent.com/thx-42/felis/main/compose.yaml
docker compose up -d
```

打开 <http://localhost:8787>：安装界面会用密码创建你的账号。之后可在「设置 › 安全」中添加通行密钥作为第二重验证。

| 变量 | 作用 | 默认值 |
| --- | --- | --- |
| `FELIS_ORIGIN` | 公开 URL，不含路径（通行密钥的标识） | `http://localhost:8787` |
| `FELIS_TRUST_PROXY` | `none`、`cloudflare` 或 `x-forwarded-for:<n>` | `none` |
| `FELIS_TAG` | `latest`，或要固定的版本（`0.4.0`） | `latest` |
| `FELIS_OWNER` | 发布镜像的 GitHub 账号 | `thx-42` |

**Nightly 版本**由 `dev` 构建（Docker 镜像和 Mac 应用，可能存在问题）：运行 `docker compose -f compose.nightly.yaml up -d`，或在设置 › 更新中选择通道。

更新：侧边栏底部出现**更新**时在应用内进行，或在夜间自动完成（设置 › 更新）。手动更新：`docker compose pull && docker compose up -d`。固定 `FELIS_TAG` 会关闭更新。

#### 自行构建

```sh
git clone https://github.com/thx-42/felis.git && cd felis
docker compose -f compose.build.yaml up --build
```

### 使用你的实例

- **在外面使用**：felis 不附带隧道或代理；通行密钥要求 HTTPS。Cloudflare Tunnel 与 Caddy 示例见 [docs/exposer.md](../exposer.md)（法语）。
- **丢失通行密钥**：`docker compose exec felis pnpm admin:recovery-link`。
- **备份**：全部状态都在卷 `felis-data` 中。
- 服务器默认只监听 `127.0.0.1`。`spawner` 容器挂载 Docker 套接字：这就是只有它能创建电脑的原因。

## 架构

```
apps/server      Hono: API, auth, runs
apps/web         React, Vite, TanStack Router / Query, Tailwind
apps/spawner     唯一与 Docker 通信的进程
packages/shared  zod
docker/computer  智能体桌面镜像
data/            felis.db, agents/, vault.key
```

全栈 TypeScript（Node 26 直接运行 `.ts`）、Drizzle 驱动的 SQLite、Better Auth、Vercel AI SDK、每个边界都用 zod。核心决策见 [docs/charpente.md](../charpente.md)，其理由见 [docs/decisions.md](../decisions.md)（法语）。

## 开发

前提：Node ≥ 26、pnpm。

```sh
pnpm install
pnpm dev          # 服务器与前端
pnpm check        # 格式、lint、类型、文件大小、测试
pnpm test:browser # 在 Chromium 中跑完整流程
```

仓库规则见 [AGENTS.md](../../AGENTS.md)。

## 许可证

Felis 是采用 [GNU AGPL 第 3 版](../../LICENSE) 的自由软件：你可以使用（包括在工作中）、阅读和修改它。
如果你向他人提供修改后的版本，包括通过网络提供，就要以同一许可证公开其源代码。
Claude Agent SDK 保留其自身的许可证，由一项[附加许可](../../LICENSE-EXCEPTION.md)涵盖。
