# LuluLab CLI

```sh
npx lululab init
```

## English

Requires Node.js 20+. `npx lululab` and `npx lululab init` detect local AI agents,
install all 10 official LuluLab Skills by default, open browser authorization when
needed, and check credits, FFmpeg, and Skill installation. The CLI uses
`~/.agents/skills` when no supported agent is detected. After setup, open or restart
your agent and ask it to use any installed LuluLab Skill, such as **LuluLab-Remix-Video**.

`npx lululab skills add` also installs all 10 official Skills. Use
`npx lululab skills add <name>` to install a single Skill. Both `init` and
`skills add` still accept `--all` for compatibility. Select agents explicitly
with `--agent claude-code,codex` or repeat `--agent`. Supported IDs are
`claude-code`, `codex`, `openclaw`, `cursor`, `antigravity`, and `agents`.

Browser authorization requires the LuluLab `/cli-auth` page. If it is unavailable,
run `npx lululab init --manual` and enter a key from the LuluLab API Keys page.
Add `--force` to `init` to sign in again. The CLI saves the key in
`~/.lululab/config.json`. An existing `LULULAB_API_KEY` takes precedence.

## 简体中文

需要 Node.js 20 或更高版本。`npx lululab` 和 `npx lululab init` 会自动识别本机 AI Agent，
默认安装全部 10 个 LuluLab 官方技能，按需打开浏览器授权，并检查积分、FFmpeg 和技能安装状态。
未检测到支持的 Agent 时，技能会安装到 `~/.agents/skills`。配置完成后打开或重启 Agent，
即可请它使用任一已安装的 LuluLab 技能，例如 **LuluLab-Remix-Video**。

`npx lululab skills add` 也会安装全部 10 个官方技能。使用
`npx lululab skills add <name>` 安装单个技能。为兼容旧用法，`init` 和
`skills add` 均继续支持 `--all`。`--agent claude-code,codex` 可指定 Agent，
也可多次传入 `--agent`。支持的 ID 见英文说明。

浏览器授权依赖 LuluLab 的 `/cli-auth` 页面。页面不可用时，运行
`npx lululab init --manual`，输入在 LuluLab API Keys 页面获取的 Key。
`init --force` 会重新登录。Key 保存在 `~/.lululab/config.json`，
环境变量 `LULULAB_API_KEY` 优先生效。

## Commands / 命令

| Command | English | 中文 |
| --- | --- | --- |
| `npx lululab` / `npx lululab init` | Install all 10 official Skills, sign in, and diagnose | 安装全部 10 个官方技能、登录并检查环境 |
| `npx lululab login [--manual]` | Sign in or enter a key | 登录或手动输入 Key |
| `npx lululab logout` | Clear the saved local key | 清除本地保存的 Key |
| `npx lululab whoami` | Show masked key, source, and credits | 查看脱敏 Key、来源和积分 |
| `npx lululab skills list` | List official and installed Skills | 查看官方及已安装技能 |
| `npx lululab skills add [name\|--all]` | Install all official Skills by default, or install the named Skill | 默认安装全部官方技能，也可按名称安装单个技能 |
| `npx lululab skills update` | Reinstall recorded Skills from GitHub | 从 GitHub 更新已记录的技能 |
| `npx lululab doctor` | Check the local environment | 检查本地环境 |
| `npx lululab --help` / `--version` | Show help or version | 查看帮助或版本 |
