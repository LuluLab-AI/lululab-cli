# LuluLab CLI

```sh
npx @lululab/cli init
```

## English

Requires Node.js 20+. `init` detects local AI agents, installs **LuluLab-Remix-Video**,
opens browser authorization when needed, and checks credits, FFmpeg, and Skill
installation. It uses `~/.agents/skills` when no supported agent is detected.
After setup, open or restart your agent and ask it to use **LuluLab-Remix-Video**.

Install all official Skills with `npx @lululab/cli init --all`. Select agents
explicitly with `--agent claude-code,codex` or repeat `--agent`. Supported IDs
are `claude-code`, `codex`, `openclaw`, `cursor`, `antigravity`, and `agents`.

Browser authorization requires the LuluLab `/cli-auth` page. If it is unavailable,
run `npx @lululab/cli init --manual` and enter a key from the LuluLab API Keys page.
Add `--force` to `init` to sign in again. The CLI saves the key in
`~/.lululab/config.json`. An existing `LULULAB_API_KEY` takes precedence.

## 简体中文

需要 Node.js 20 或更高版本。`init` 自动识别本机 AI Agent、安装主推技能
**LuluLab-Remix-Video**，按需打开浏览器授权，并检查积分、FFmpeg 和技能安装状态。
未检测到支持的 Agent 时，技能会安装到 `~/.agents/skills`。
配置完成后打开或重启 Agent，并请它使用 **LuluLab-Remix-Video**。

加 `--all` 可安装全部官方技能。`--agent claude-code,codex` 可指定 Agent，
也可多次传入 `--agent`。支持的 ID 见英文说明。

浏览器授权依赖 LuluLab 的 `/cli-auth` 页面。页面不可用时，运行
`npx @lululab/cli init --manual`，输入在 LuluLab API Keys 页面获取的 Key。
`init --force` 会重新登录。Key 保存在 `~/.lululab/config.json`，
环境变量 `LULULAB_API_KEY` 优先生效。

## Commands / 命令

| Command | English | 中文 |
| --- | --- | --- |
| `npx @lululab/cli init` | Install, sign in, and diagnose | 安装、登录并体检 |
| `npx @lululab/cli login [--manual]` | Sign in or enter a key | 登录或手动输入 Key |
| `npx @lululab/cli logout` | Clear the saved local key | 清除本地保存的 Key |
| `npx @lululab/cli whoami` | Show masked key, source, and credits | 查看脱敏 Key、来源和积分 |
| `npx @lululab/cli skills list` | List official and installed Skills | 查看官方及已安装技能 |
| `npx @lululab/cli skills add [name\|--all]` | Install one Skill or all Skills | 安装单个或全部技能 |
| `npx @lululab/cli skills update` | Reinstall recorded Skills from GitHub | 从 GitHub 更新已记录的技能 |
| `npx @lululab/cli doctor` | Check the local environment | 检查本地环境 |
| `npx @lululab/cli --help` / `--version` | Show help or version | 查看帮助或版本 |
