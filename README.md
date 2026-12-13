# 涩图背景Fetcher（com.operit.bg_fetcher）

进入 Operit 即自动联网抓取图片并设为应用背景，支持 **模块总开关 / R18 开关 / 立即更换**，开关状态持久化，触发即时生效，内置多图片 API 轮换与 R18 分级过滤。

## 文件结构

```
bg_fetcher/
├── manifest.json              # 包清单（含子包 bg_fetcher）
├── main.js                    # main 上下文：注册钩子、IPC、UI 入口
├── packages/
│   └── bg_fetcher.js          # 子包工具（sandbox 上下文，持有 ctx，执行真实工具链）
└── ui/
    └── panel/
        └── index.ui.js        # UI 面板：开关 + 立即更换
```

## 架构（基于官方 ToolPkg 真实能力）

- **main 上下文无法直接调用宿主工具**（只有 register*/ipc/ui/wasm/readResource）。
- 宿主工具 `http_request` / `download_file` / `terminal` / `read_file` / `write_file` 只能通过 **UI 或 sandbox 上下文的 `ctx.callTool`** 调用。
- 因此核心抓图+设背景逻辑放在**子包工具 `bg_fetcher:fetch_bg`**（sandbox 上下文，持有 `ctx`）。
- **进入即生效**：`application_on_foreground` 钩子 → IPC 派发到 UI 上下文执行；UI 未打开时由 UI 面板首次加载自动补执行（双保险）。
- **立即更换**：UI 按钮直接 `ctx.callTool('bg_fetcher:fetch_bg')` 调用子包工具。
- **状态持久化**：经 IPC 委托子包工具用 `write_file` 落盘到 `runtime/data/bg_fetcher/state.json`。

## 设为背景的真实入口

通过 Operit 原生命令（在 Ubuntu PRoot 终端执行）：

```
operit2 theme appearance-patch <snapshot-json> <preference-values-json>
```

写入四个键并即时生效：

- `use_background_image`: true
- `background_media_type`: "image"
- `background_image_uri`: 工作区相对路径（如 `runtime/data/user_assets/theme/bg_xxx.png`）
- `background_image_opacity`: 0.45

## 内置图片源（多 API 防失效，自动轮换）

**SFW（默认/降级）**
- loreful safe
- nekos.best wallpaper
- waifu.im search
- princen.dev wallpaper

**R18（仅开启 R18 时启用，失败自动降级 SFW）**
- loreful nsfw
- kegel nsfw

> R18 分级过滤：R18 关闭时**绝不**请求 R18 源，仅用 SFW 源，保障内容等级。

## 安装

1. 将 `bg_fetcher` 目录打包为 ZIP，重命名为 `bg_fetcher.toolpkg`。
2. 在 Operit「包管理」导入该 `.toolpkg`。
3. 启用子包 `bg_fetcher`（默认已启用）。
4. 侧边栏出现「涩图背景」入口，打开面板：
   - 开启「模块总开关」→ 之后每次进入 Operit 自动更换背景。
   - 按需开启「R18 涩图源」。
   - 点「立即更换背景」可即时换一张。

## 验证要点

- 打开面板应显示当前状态与最近来源。
- 开启总开关后，重新进入 Operit，背景应自动变化。
- 关闭 R18 时仅用 SFW 源；开启 R18 后优先 R18，失败自动降级 SFW。
- 所有 API 失效时状态栏显示「更换失败：all sources failed」，不会崩溃。
