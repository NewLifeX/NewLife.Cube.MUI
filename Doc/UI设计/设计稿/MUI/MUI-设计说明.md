# MUI 皮肤设计说明

> 版本：v1.1 | 日期：2026-12-20
> 设计稿：[MUI-设计稿.html](MUI-设计稿.html)
> 基线：《魔方皮肤 HTML 设计稿基线》（NewLife.Cube 仓库 `Doc/UI设计/设计稿/README.md`）、[皮肤功能清单](https://github.com/NewLifeX/NewLife.Cube/blob/master/Doc/UI设计/皮肤功能清单.md)
> 现状依据：[功能清单](../../../功能清单.md)、[架构设计](../../../架构设计.md)


> **版本更新（2026-12-20）**：新增第 10 屏「用户导航（UserNav）」，定义本人账户与系统管理员查看用户两种上下文、目标 ID 与隐私规则、溢出渐隐、移动端、加载 / 无目标 / 无权限 / 长用户名状态、键盘与 ARIA、主题令牌映射。详见 §4.2。
> **细节对齐（2026-12-21）**：按最新 Vue 皮肤补齐登录页租户提示/切换、自动续期凭据、403 租户提示、安全评分与改密密码强度、个人数据导出、页签右键菜单、列表 queryName/多选参数归一及快捷入口历史根路径。
> **版本更新（2026-12-04）**：仓库已升级 @mui/material 与 @mui/icons-material **6.4 → 9.6.0**、react/react-dom **19.3.1**、vite **8.4.1**、@vitejs/plugin-react **6.3.1**、TypeScript **6.0.3**、echarts **6.1.0**、vitest **5.1.2**。设计稿为手写 Material 视觉层（无组件 CSS CDN），令牌与组件形态保持不变。
> - 迁移要点：Grid v1 → size 属性、system props 并入 sx、TransitionProps → slotProps.transition、图标统一 Outlined 命名。
> - 验证：	sc -b + ite build 通过，74 个单测通过，登录/注册页运行时冒烟通过。

## 1. 概述与定位

本设计稿是 NewLife 魔方 **MUI 皮肤**（React 19 + MUI 6.4）的 UI 规格，不是可运行页面。九屏一一对应 `功能编号`，HTML 中的结构、字段、状态与交互可直接拆成 React 组件。

视觉方向取 Material Design 的“克制版”：白色 AppBar + 浅色 Drawer（与 `Layout.tsx` 现状一致），主色 `#1976d2`，紧凑表格（`size="small"`），描边卡片，elevation 1/3 只用于 AppBar 与浮层。设计稿手写 CSS 仅用于离线评审，注释逐段标注对应的 MUI 组件。

### 1.1 现状缺口优先

`Doc/功能清单.md` 标注 FE-1 ~ FE-17 已实现；按《皮肤功能清单》逐条对照后，以下编号在本皮肤**没有对应页面或组件**，本稿优先补齐并在九屏中给出完整结构：

| 缺口 | 现状证据（代码） | 本稿位置 | 设计要点 |
| --- | --- | --- | --- |
| **D-05 附件** | `components/FieldInput.tsx` 的 `image` / `file` 分支只渲染“图片地址/附件地址”文本框，无上传、预览、下载 | 表单屏「附件与备注」 | 拖拽区、进度、文件列表、缩略图、预览 Dialog、下载、删除、路径回填 |
| **H-02 角色权限树** | 无角色权限页面；后端已有 `/api/Admin/Role/PermissionTree`、`SavePermission` | 系统管理屏「角色权限」 | 左角色列表 + 右菜单树 × 6 权限位；`资源Id#权限位` 保存格式 |
| **H-03 用户角色分配** | 无主角色/角色组编辑入口 | 系统管理屏「用户角色」 | 主角色单选 + 角色组多选 + 生效权限预览 |
| **H-05 文件管理** | 无文件管理页面；后端 `/api/Admin/File/*` 已具备 | 系统管理屏「文件管理」 | 路径面包屑、上传、下载、删除、压缩/解压、复制/移动、剪贴板 |
| **F 通知域** | 无 `/Notify/*` 调用；`stores/notice.ts` 只是页面轻提示（Snackbar），不是消息中心 | 通知屏 | 铃铛未读、消息中心、偏好、SSE 实时流、设备注册/注销 |
| **H-07 无 meta 降级** | `DynamicPage` 在 `/meta` 缺失时只弹“页面暂不支持”，没有专用说明页 | 系统管理屏「特殊页降级」 | 说明原因、期望 `/meta` 结构、返回/重试/打开原页面 |
| **E-03 AI 诊断** | 无诊断入口；AI 助手（I-01）已有 | 工作台屏「AI 诊断」 | 管理员触发、SSE 报告、失败降级 |
| **B-08 状态页** | 已有 403/404；401/429/500/503/离线没有页面 | 状态屏 | 8 种状态 + 骨架 + 状态矩阵 |
| H-06 特殊功能 | 无数据库/模型/值集/定时作业/部件/通知发送入口 | 系统管理屏「特殊功能」 | P2，先给入口磁贴与空态策略 |

> 设计取舍：本稿**只描述 UI 与交互**，不新增后端接口。文中的 `/Admin/Student` 是当前 MUI 演示站点（`Doc/screenshots/zh-CN/*`）的示例实体路径，落地时替换为真实 `{type}`。缺口落地时优先复用共享包：上传用 `api.page.uploadFile`，列表/详情用 `api.page.*`，配置用 `ConfigPage`，权限串用 `hasPermissionAction` / `parsePermissionString`。

### 1.2 设计原则

1. **字段名、列头、枚举不写死**：实体字段与显示名由后端 `/meta` 按 `Accept-Language` 下发（J-01）；设计稿中文只用于演示。
2. **权限先于渲染**：无权限按钮不渲染，不是 disabled（B-08、J-02）。
3. **危险操作都可撤回或需二次确认**：删除全部、删除文件、解绑、关闭 MFA、注销账号统一 Dialog。
4. **窄屏不破版**：≤992px 抽屉改临时、表单单列、表格横滚；390 宽度单独抽检。
5. **错误不吞**：所有失败都有原因、traceId 或下一步动作；空态给清除条件/新增入口。

## 2. 技术栈与版本

| 层 | 当前仓库 | 说明 |
| --- | --- | --- |
| UI 框架 | React `^19.0.0` | `main.tsx` 使用 `createRoot`；无 SSR |
| 组件库 | `@mui/material` `^6.4.0` | 主题在 `src/theme.ts` 的 `createAppTheme(darkMode)` |
| 图标 | `@mui/icons-material` `^6.4.0` | 必须与 `@mui/material` 同大版本 |
| 样式引擎 | `@emotion/react` / `@emotion/styled` `^11.14.0` | CSS-in-JS，运行时注入 |
| 状态 | `zustand` `^5.0.0` | `stores/app.ts`、`user.ts`、`tabs.ts`、`notice.ts` |
| 路由 | `react-router-dom` `^7.0.0` | `App.tsx` 的 Routes；`*` 走 `DynamicPage` |
| 图表 | `echarts` `^5.6.0` | `DynamicPage` 的图表视图，切回表格需 `dispose` |
| 共享包 | `@newlifex/cube` `0.3.0-beta.20261219164719` | 精确版本 + lockfile；认证、字段、列表、工作台、标签、词表 |
| 构建 | Vite `^6.4.3` + TypeScript `^5.7.0` | `pnpm build` 输出到 `../wwwroot` |

### 2.1 MUI 6.4 与上游 9.x

| 维度 | 6.4（当前锁定） | 9.x（任务口径，细节以官方迁移指南为准） | 对本仓库的影响 |
| --- | --- | --- | --- |
| React | 19 可用 | 预计仅支持较新 React | 升级时同步核对 peerDependencies |
| 主题 | `createTheme({ palette })` | CSS 变量 / `theme.vars` 更常见 | 暗色切换可减少重复渲染，但要重做主题文件 |
| Grid | `Grid item xs` | `Grid size` / 合并后的 Grid | `Home.tsx`、`Profile.tsx` 等需 codemod |
| 组件 API | `componentsProps` 与 `slotProps` 混用 | `slots` / `slotProps` 统一 | 已有大量 `slotProps`，仍需清理旧属性 |
| 样式引擎 | Emotion | 上游可能提供 Pigment CSS 选项 | 本仓库继续用 Emotion，避免双引擎 |
| 图标 | 与主包同版本 | 必须同版本升级 | 不能只升 `@mui/material` |

- **当前不升级**。MUI 6.4 与 React 19 已能支撑本皮肤；升级会牵动 `@mui/material`、`@mui/icons-material`、Emotion 与所有 `sx` 写法，属于独立改造批次。
- 任务口径的上游最新为 **9.x**；本文**不联网断言具体小版本**，升级前先执行 `npm view @mui/material version` 核对。
- 已知迁移风险（6 → 7 已发生，7 → 9 需按官方指南再核对）：
  - `Grid item xs` 在新版本改为 `Grid size={{ xs: 12 }}`；
  - `components` / `componentsProps` 逐步收敛到 `slots` / `slotProps`（本仓库已大量使用 `slotProps`，风险较低）；
  - 主题 CSS 变量与 `theme.vars` 成为主路径，可减少暗色切换的重复渲染；
  - `@mui/icons-material` 与主包必须同版本升级，不能混装。
- **建议顺序**：先补齐本稿功能（6.4 内完成）→ 再单独做 MUI 9 升级分支 → Playwright 视觉回归 → 合并。升级前先跑 `pnpm build`（内含 `tsc -b`）、`pnpm test:unit`、`E2ETest` 目录的 `pnpm test`，记录基线。

### 2.2 为什么设计稿不用组件 CDN

MUI 的样式是 Emotion 运行时 CSS，没有官方“组件 CSS 文件”可引。为保证单文件离线可看，HTML 手写 Material 视觉层：

- 字体：`Roboto, -apple-system, … "PingFang SC", "Microsoft YaHei"`；
- 组件外观：AppBar（白底 + elevation 1）、Drawer（248 / 64）、List（选中主色 8% 底）、Table（40px 行高、sticky header）、TextField（outlined + 浮动标签）、Select（outlined + chevron）、Dialog（scrim + elevation 16）、Snackbar（#323232）、Tabs（2px 主色下划线）、Card（1px 描边）；
- 颜色、圆角、阴影全部走 `:root` 令牌，暗色由 `html[data-theme="dark"]` 覆盖。

## 3. 设计令牌

| 类别 | 令牌 | 取值（浅色） | MUI 映射 |
| --- | --- | --- | --- |
| 字体 | `--font-sans` | Roboto / 系统字体栈 | `typography.fontFamily` |
| 字号 | `--fs-page-title` / `--fs-card-title` / `--fs-body` / `--fs-caption` | 20 / 16 / 14 / 12 px | `h5` / `subtitle1` / `body2` / `caption` |
| 间距 | `--sp-1` ~ `--sp-6` | 4 / 8 / 12 / 16 / 24 / 32 | `theme.spacing(1…8)` |
| 圆角 | `--radius` / `--radius-lg` / `--radius-pill` | 4 / 8 / 16 px | `shape.borderRadius`（当前 8，见 §6.2） |
| 阴影 | `--shadow-1` / `--shadow-3` / `--shadow-8` / `--shadow-16` | Material elevation | `theme.shadows[1/3/8/16]` |
| 主色 | `--mui-primary` | `#1976d2` | `palette.primary.main` |
| 辅色 | `--mui-secondary` | `#9c27b0` | `palette.secondary.main` |
| 错误 | `--mui-error` | `#d32f2f` | `palette.error.main` |
| 警告 | `--mui-warning` | `#ed6c02` | `palette.warning.main` |
| 信息 | `--mui-info` | `#0288d1` | `palette.info.main` |
| 成功 | `--mui-success` | `#2e7d32` | `palette.success.main` |
| 页面底 | `--bg-page` | `#f5f6f8` | `palette.background.default` |
| 纸面 | `--bg-paper` | `#ffffff` | `palette.background.paper` |
| 分割线 | `--divider` | `rgba(0,0,0,.12)` | `palette.divider` |
| 轮廓 | `--outline` | `rgba(0,0,0,.23)` | outlined input 边框 |
| 文字 | `--text-primary` / `--text-secondary` / `--text-disabled` | `.87` / `.60` / `.38` 黑 | `palette.text.*` |
| AppBar | `--appbar-h` | 48 px（Toolbar dense） | `Toolbar variant="dense"` |
| Drawer | `--drawer-w` / `--drawer-collapsed` | 248 / 64 px | `Drawer` permanent / mini |
| 多标签 | `--tabs-h` | 40 px | `stores/tabs.ts` |
| 内容宽 | `--content-max` | 1560 px（2560 下 2240） | `maxWidth` + `mx: auto` |

暗色覆盖：

| 令牌 | 暗色取值 | 说明 |
| --- | --- | --- |
| `--mui-primary` | `#90caf9` | MUI 暗色下主色提亮；品牌基色仍是 `#1976d2` |
| `--bg-page` / `--bg-paper` | `#121212` / `#1e1e1e` | 与 `theme.ts` 的 `background.*` 一致 |
| `--text-primary` | `rgba(255,255,255,.87)` | — |
| `--divider` | `rgba(255,255,255,.12)` | — |

## 4. 十屏说明

| # | 屏幕 | 锚点 | 覆盖 | 关键内容 |
| --- | --- | --- | --- | --- |
| 1 | 登录与账号 | `#screen-login` | A-01 ~ A-08、J-01、J-03 | 三栏：品牌叙事 / 登录卡 / 账号流程卡；密码/短信/邮箱 Tabs、图片验证码、429 错误、MFA 第二步、注册、找回、激活、OAuth/SSO |
| 2 | 壳层与导航 | `#screen-shell` | B-01 ~ B-10、F-01、J-01、J-02 | 白 AppBar + 248 Drawer、面包屑、多标签、Ctrl+K 菜单搜索、租户/用户菜单、64 折叠态、390 抽屉示意 |
| 3 | 列表页 | `#screen-list` | C-01 ~ C-13、J-02、J-04 | 4 列查询区、17 列表格、批量条、统计行、列设置抽屉、表格/图表切换、树表、三态、删除全部 Dialog、Snackbar |
| 4 | 表单与详情 | `#screen-form` | D-01 ~ D-06、J-02、J-04 | 分组栅格、20+ 控件、校验汇总、未保存确认、详情预览、附件上传/预览/下载/回填、ConfigController 页 |
| 5 | 工作台 | `#screen-workbench` | E-01 ~ E-03、I-01、J-02 | 6 KPI、监控曲线、系统信息、登录/在线、个人信息、快捷入口、AI 诊断、布局编辑、AI 助手会话 |
| 6 | 通知 | `#screen-notify` | F-01 ~ F-04、J-02、J-03 | 铃铛 Popover、消息中心三栏（分类/列表/详情）、通知偏好、SSE ticket/退避/轮询、推送设备 |
| 7 | 个人中心与安全 | `#screen-account` | G-01 ~ G-03、J-02、J-04 | 资料卡、登录统计、第三方绑定、改密、换绑、MFA/备用码、注销；解绑/关闭 MFA/注销三 Dialog |
| 8 | 系统管理 | `#screen-admin` | H-01 ~ H-07、J-02 | 角色权限树、用户角色分配、设置中心（5+4）、文件管理、特殊功能磁贴、无 `/meta` 降级、恢复默认/文件删除 Dialog |
| 9 | 状态页 | `#screen-status` | B-08、J-02、J-03、H-07、C-01 | 403/404/401/429/500/离线/503/空态、加载骨架、状态矩阵 |
| 10 | 用户导航 | `#screen-usernav` | G-04、B-11、J-02、J-04 | 本人账户三项与管理员六项两种上下文、目标姓名省略、横向溢出渐隐、加载/无目标/无权限状态、键盘与 ARIA、令牌映射 |

### 4.1 每屏演示态

- 登录：密码登录报错 + MFA 第二步同时展示；390 宽度隐藏品牌左栏。
- 壳层：学生页激活；菜单搜索、租户切换、用户菜单三个浮层并排；侧栏折叠与手机抽屉。
- 列表：已选 3 项、高级菜单展开、列设置抽屉打开、删除全部确认。
- 表单：手机号校验失败、附件上传 68%、未保存确认、附件预览。
- 工作台：布局编辑 + 快捷入口已隐藏 + AI 会话展开。
- 通知：铃铛展开、未读消息选中、删除确认、SSE 已连接。
- 账号：MFA 已开启、换邮箱面板展开、三个危险 Dialog。
- 系统：运营主管权限修改 4 项高亮、文件已选、无 meta 降级。
- 状态：8 种状态 + 骨架，所有卡片都有下一步动作。

### 4.2 用户导航（UserNav，v1.1 新增）

**目标**：把「本人账户切换」与「系统管理员查看某个用户」统一成一条可预测的横向导航；它只负责导航与上下文提示，不新增业务接口，也不改变用户列表 / 详情 / 关联数据页的既有能力。

**两种上下文（互斥，不混用）**

| 上下文 | 出现位置 | 导航项 | 激活规则 |
| --- | --- | --- | --- |
| A. 本人账户 | `/profile`、`/profile/security`、`/profile/tenants` | 资料 `/profile`、账号安全 `/profile/security`、我的租户 `/profile/tenants` | 按路径激活；`/profile/security` 只激活账号安全 |
| B. 系统管理员查看用户 | `/Admin/User/Detail`、`/Admin/User/Edit`、`/Admin/UserConnect`、`/Admin/UserToken`、`/Admin/OAuthLog`、`/Admin/Log`、`/Admin/NotificationRecord` 且 `isSystemAdmin === true` 且能解析出正整数目标 | 资料详情 `/Admin/User/Detail?Id={id}`、关联账号 `/Admin/UserConnect?userId={id}`、令牌 `/Admin/UserToken?userId={id}`、OAuth 日志 `/Admin/OAuthLog?userId={id}`、操作日志 `/Admin/Log?userId={id}`、通知记录 `/Admin/NotificationRecord?userId={id}&channel=InApp` | 按路径激活；Edit 也激活「资料详情」；目标 ID 变化时整条导航同步换目标 |

- 「我的租户」只在 `enableTenant === true` 时出现；已经位于 `/profile/tenants` 时该项必须固定保留，避免开关读取瞬间闪隐。
- 管理员上下文的目标 ID 优先级：路由参数（`/Detail/{id}`、`/Edit/{id}` 等）→ 查询 `userId` → 仅在 Detail / Edit 下回退 `Id` / `id`。只接受正整数；无目标、0、负数、小数、科学计数法或非数字均视为无目标，UserNav 整块不渲染。
- 非系统管理员永远看不到管理员上下文，`?userId=` 被忽略，不生成指向他人的链接；不因目标 ID 额外调用用户详情接口，显示名字拿不到时用「用户 #{{id}}」，不显示敏感字段，不把目标写入 localStorage。目标 404/403 由页面给出错误态与返回用户列表的出口。

**入口、布局与间距**

- 入口：主内容区顶部，紧接多标签栏之后、页头 / 主内容之前；放在 Outlet 外层的布局中统一渲染。不同时在侧栏、用户头像菜单或页面内重复出现第二套。
- 桌面：单行横条 48px（含 1px 底线），导航项高 44px（满足 ≥36px 触摸目标，理想 40–44），左右内边距 12px、列间距 2px、图标 17px、文字 13px。横条上方 8px 与多标签栏分隔，下方 12px 与页头 / 卡片分隔；宽度与主内容容器对齐。
- 上下文提示行（仅管理员上下文需要）：位于横条上方 10px / 下 6px 内边距内，含「系统管理员视图」胶囊、目标姓名（单行省略，最长 260px，title 与 aria-label 给全名）、`用户 ID {id}` 与「只读查看」标记；本人账户上下文只显示「我的账户」。
- 横向溢出：横条为 `overflow-x: auto` 单行、不换行，隐藏滚动条，两端各 20px 的 `--bg-paper → transparent` 渐隐提示还有内容；支持触摸惯性滚动。导航自身和页面均不得产生页面级横向滚动条。
- 移动端（≤390）：仍为单行滚动，项内边距收至 10px，目标姓名最大 190px 后省略，上下文行可换行，字号不缩小到 12px 以下；绝不让导航撑宽页面。

**状态与可访问性**

| 状态 | 行为 |
| --- | --- |
| 默认 / 悬停 | 次文颜色；悬停 `--bg-hover` 且文字转主文；鼠标离开恢复 |
| 激活 | 主色浅底 + 2px 主色底线 + 600 字重，图标与文字同为主色，并写 `aria-current="page"` |
| 键盘聚焦 | `:focus-visible` 2px 主色 outline，`outline-offset: -2px`，不被滚动容器裁掉；Tab 可达当前项与相邻项，Enter 激活原生链接 |
| 加载 | 保留 44px 导航高度与 3 个骨架条，避免名字加载前后跳动；目标姓名迟到时仍显示「用户 #id」占位 |
| 无目标 | 整块不渲染（不留下空导航或空白边框），页面照常加载其列表 |
| 无权限 | 非系统管理员不渲染管理员导航；页面级 403 显示说明和返回入口 |
| 目标不存在 | 页面显示 404 状态与「返回用户列表」；导航不伪造姓名，不显示敏感字段 |
| 长用户名 | 单行省略，title + aria-label 完整值；极长无空格字符串也不撑破容器 |

ARIA 约定：外层 `<nav aria-label="用户导航">`，当前项 `aria-current="page"`；上下文提示行可加 `role="region"` 与 `aria-label`；装饰图标 `aria-hidden="true"`；禁用项用 `aria-disabled` 并保持键盘可见。文字全部进本皮肤词表（zh-CN / zh-TW / en-US）：用户导航、资料详情、关联账号、令牌、OAuth 日志、操作日志、通知记录、系统管理员视图、我的账户、用户 #{{id}} 等。

**主题令牌映射（只用本皮肤令牌，不写新色值）**

| 用途 | 设计令牌 | MUI 映射 |
| --- | --- | --- |
| 横条底 / 分隔线 | `--bg-paper` / `--divider`、`--divider-light` | `background.paper` / `divider` |
| 主色、浅底、对比文字 | `--mui-primary` / `--mui-primary-soft` / `--mui-primary-contrast` | `primary.main` / `action.selected` / `primary.contrastText` |
| 悬停与正文 | `--bg-hover` / `--text-primary` / `--text-secondary` | `action.hover` / `text.primary` / `text.secondary` |
| 错误与警告 | `--mui-error`、`--mui-error-soft`、`--mui-warning`、`--mui-warning-soft` | `error.*` / `warning.*` |
| 焦点环 | `--mui-primary` 2px outline | `outline` focus-visible |

**保留 / 改进 / 新增**

- **保留**：Material 的克制单行信息密度、主色浅底 + 底线激活语义、44px 触摸高度、读取路径的激活判断与 Edit → 资料详情的兼容。
- **改进**：把原本散落在页头按钮 / 用户菜单的入口收敛成一条稳定导航；管理员上下文加入目标提示与只读标记；长用户名从硬撑改为省略 + 完整 title；激活与悬停对比度统一到主题令牌；支持暗色与 RTL（逻辑属性）。
- **新增**：两种上下文互斥规则、正整数 ID 解析与优先级、`enableTenant` 开关与租户页防闪隐、URL 必要参数（`lang`）保留、横向滚动渐隐、390px 移动端、加载 / 无目标 / 无权限 / 404 状态、`:focus-visible` 与 ARIA 规格、完整词表键。

**验收点**

1. 本人从资料 → 安全 → 我的租户（开启多租户）逐项切换，激活态正确、链接用客户端路由不整页刷新；关闭多租户时租户项不出现（已在租户页则不闪隐）。
2. 系统管理员从用户列表进入带 `userId` 的关联账号页，依次切到令牌、OAuth 日志、操作日志、通知记录与资料详情；目标 ID 始终保持，刷新后仍可用，Edit 激活资料详情。
3. 非系统管理员 / 无 `isSystemAdmin` 字段 / 无目标 / 目标非法（0、负数、非数字）时绝不渲染指向他人的链接。
4. 390px 宽度下导航可横向滚动、页面不横向溢出；Tab 可走遍各项，Enter 生效，`aria-current` 与焦点环可见。
5. 普通工作台、列表、无关后台页不显示 UserNav；界面上没有第二套用户导航。

## 5. 落地映射

> 路径均相对仓库根目录。设计稿中的类名是 CSS 参考，落地时用 MUI `sx`、`styled` 或组件 props，不要复制整段 CSS。

| 设计区块 | 现有实现文件 | 落地动作 |
| --- | --- | --- |
| AppBar / Drawer / 面包屑 / 标签 | `NewLife.Cube.MUI/web/src/layouts/Layout.tsx` | 保留现有结构；补通知铃铛（F-01）与租户/用户菜单的空态；标签操作菜单已具备；在 Outlet 前接 `<UserNav />` |
| 用户导航 UserNav | **新增** `utils/userNav.ts`（纯逻辑）与 `components/UserNav.tsx`（横向条）；资料页 / 安全页 / 租户页与管理员用户相关页共用 | 目标 ID 解析、上下文选择、激活项、链接与隐私规则放纯函数并单测；组件只负责滚动、焦点与令牌；管理员资料详情页为新增路由 `/Admin/User/Detail` |
| 菜单搜索 | `components/MenuSearch.tsx`、`utils/menuSearch.ts` | 已实现拼音/首字母；设计稿只补 Ctrl+K 提示与无结果文案 |
| 列表 / 表单 / 详情 / 图表 | `pages/dynamic/DynamicPage.tsx` | 按 C/D 屏拆出工具栏、批量条、删除 Dialog、三态；删除全部必须携带当前查询参数 |
| 字段控件 | `components/FieldInput.tsx` | **D-05**：新增 `AttachmentField`，上传 `api.page.uploadFile(type, file, { id })`，返回 `{ attId, filePath }`；预览 `/Cube/Image/{attId}` / `/Cube/File/{attId}`；字段只回填 `filePath` |
| 列设置 | `components/ColumnSetting.tsx`、`utils/columnPrefs.ts` | 现有 Popover 可保留；设计稿展示“抽屉化”形态，窄屏可升级为 Drawer |
| 树表 | `utils/treeData.ts`、`DynamicPage.tsx` | 现有 `detectTreeField` / `buildTreeRows`；设计稿补展开/收起与层级视觉 |
| 配置页 | `pages/config/ConfigPage.tsx` | D-06 映射；按 `category` 分 Tabs，保存走 `api.client.put(type, form)` |
| 工作台 | `pages/home/Home.tsx` | E-01/E-02 已有；补 E-03 诊断卡片（管理员可见） |
| AI 助手 | `components/ai/AiAssistant.tsx` | I-01 已有；设计稿补页面上下文、Markdown 表格、工具调用状态与断线态 |
| 通知铃铛/消息中心 | **新增** `components/NotificationBell.tsx`、`pages/notify/NotifyCenter.tsx` | 按 `/Notify/*` 对接；`stores/notice.ts` 是轻提示，不复用为消息中心 |
| 角色权限树 | **新增** `pages/admin/RolePermission.tsx` | `GET /api/Admin/Role/PermissionTree?roleId=`；保存 `POST /api/Admin/Role/SavePermission`，body `{ roleId, permission: "1#3,2#8" }` |
| 用户角色分配 | **新增** `pages/admin/UserRole.tsx` | `api.page.update('/api/Admin/User', { roleId, roleIds }, userId)`；主角色 + 角色组 |
| 文件管理 | **新增** `pages/admin/FileManager.tsx` | `/api/Admin/File/*`：`Upload`、`Delete`、`Download`、`Compress`、`Decompress`、`Copy/Paste`、`Move`；受 `CubeSetting.EnableFileManager` 控制 |
| 设置中心 | `pages/config/ConfigPage.tsx` + 菜单配置路由 | 5 个单对象配置复用 ConfigPage；4 个列表型走通用 DynamicPage |
| 无 meta 降级 | `pages/error/ErrorPage.tsx`、`DynamicPage.tsx` | 将当前 toast 升级为独立说明页；区分 403/404/无 meta/接口型控制器 |
| 主题/语言/宽度 | `theme.ts`、`i18n/index.ts`、`stores/app.ts` | 令牌映射到 `createAppTheme`；暗色持久化已有；宽度示意仅设计稿工具条 |

### 5.1 路由建议

| 路由 | 页面 | 说明 |
| --- | --- | --- |
| `/login`、`/register`、`/forgot-password`、`/activate` | 已有 | 登录屏覆盖 |
| `/home` | 已有 `Home` | 工作台屏 |
| `/profile`、`/profile/security` | 已有 | 账号屏 |
| `/notify` | 新增 `NotifyCenter` | 通知屏；铃铛入口在 Layout |
| `/admin/roles` | 新增 `RolePermission` | H-02；也可挂在通用菜单 `/Admin/Role` 下 |
| `/admin/users/roles` | 新增 `UserRole` | H-03 |
| `/admin/files` | 新增 `FileManager` | H-05；菜单按开关显示 |
| `/403`、`/404` | 已有 | 状态屏 |
| 其它实体路径 | `DynamicPage` | H-01；无 `/meta` 时进入 H-07 降级 |

> 路由只是设计建议，**不改代码**；实际以菜单库 `Menu.Url` 与权限位为准。

## 6. 迁移与风险

### 6.1 Emotion / CSS-in-JS

- 设计稿 CSS 不是可直接拷贝的样式表：MUI 组件样式由 Emotion 运行时生成。落地用 `sx` + `theme` 令牌，或抽 `styled()` 组件；避免全局 class 覆盖。
- Emotion 运行时样式需要 CSP `style-src 'unsafe-inline'` 或 nonce；若后续启用严格 CSP，需要给 `createCache` 配 nonce。
- 无 SSR，不存在首屏样式闪烁；但暗色切换会重建主题，图表/Canvas 需要重新 `setOption`/`resize`。
- 2,560 宽度下设计稿把 `--content-max` 提到 2240；落地时用容器最大宽而不是媒体查询放大字号，避免 4K 下“字太大”。

### 6.2 圆角不一致（必读）

- 设计令牌按 Material 基础取 **4px**；当前 `theme.ts` 的 `shape.borderRadius` 是 **8px**，卡片使用 `elevation=0 + 1px 描边`。
- 两个选择：
  1. 把 `shape.borderRadius` 调为 4，全站统一 Material 默认（推荐，和本稿一致）；
  2. 保留 8px，同时把本稿 `--radius` 改成 8，避免“设计/实现两张皮”。
- 本稿暂按任务要求取 4px；落地前必须先拍板，否则按钮、输入框、卡片圆角会不一致。该取舍不改代码，仅记录。

### 6.3 MUI 9 升级风险

- **Grid**：现有 `Grid item xs/sm/md`（`Home.tsx`、`Profile.tsx` 等）在 7+ 需要迁移到 `Grid size`；`Grid2` 已合并。
- **slots**：本仓库已用 `slotProps`，但仍有 `TransitionProps` 等旧 API；升级时按 codemod 清理。
- **主题**：暗色主色由 `#1976d2` 提亮为 `#90caf9`；图表、KPI 边线、自定义色不能写死，必须走 `theme.palette`。
- **图标**：`@mui/icons-material` 与主包强绑定；升级时一次到位，不混版本。
- **回归面**：登录、列表列设置、树表、图表 dispose、AI Markdown、E2E 7 个 spec 全部要重跑。

### 6.4 功能风险

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| 文件管理路径穿越 | 越权读写服务器文件 | 后端规范化路径 + 根目录白名单；前端只展示相对路径，不拼绝对路径 |
| 上传类型/大小伪造 | 恶意文件、存储打满 | 前后端双重校验 MIME + 扩展名 + 大小；单文件 ≤20MB、最多 5 个 |
| SSE 令牌泄漏 | URL 进入日志/Referer | 只用一次性 `StreamTicket`；`Stream` 用 ticket，不用 accessToken |
| 权限树越权 | 租户管理员授予自己没有的位 | 后端 `restricted` 模式已过滤；前端 `granted` 只渲染可用位 |
| 通知重复/丢消息 | 未读数不一致 | SSE `lastId` 游标 + 30s `/Notify/Count` 轮询；重连去重 |
| 无 meta 白屏 | 用户困在空白页 | H-07 说明页 + 返回/重试/打开原页面 |
| 暗色图表不可读 | 数据无法辨认 | 图表颜色全部走主题；设计稿已用 `currentColor` / CSS 变量 |
| 移动端表格溢出 | 横向滚动不可用 | `.table-wrap` 横滚 + 操作列图标化；390 抽检 |

## 7. 验收清单

### 7.1 设计稿自检（已在 2026-12-04 执行）

- [x] `<section` = `</section>` = 9，`.screen` = 9，`.spec-bar` = 9。
- [x] 9 个屏幕 id：`screen-login`、`screen-shell`、`screen-list`、`screen-form`、`screen-workbench`、`screen-notify`、`screen-account`、`screen-admin`、`screen-status`。
- [x] 无重复 `id`（88 个 id 全部唯一）；无占位文本或未完成标记。
- [x] 所有 `href="#screen-*"` 均指向存在的屏幕；无失效相对链接。
- [x] 顶部工具条 9 屏按钮、明/暗、1440/2560/390 宽度；切屏写入 `#screen-*`，刷新恢复；主题/宽度写 localStorage。
- [x] 无头 Chromium 抽检 1440、2560、390：页面无横向溢出，控制台 0 error、0 pageerror。
- [x] 1440 与 390 截图人工复核：AppBar/Drawer/表格/表单/AI/文件管理均无破版。
- [x] UTF-8 无 BOM；`lang="zh-CN"`；meta description；标题“MUI 皮肤设计稿 - 魔方”。

### 7.2 缺口验收点

| 编号 | 验收点 |
| --- | --- |
| D-05 | 上传区、进度 68%、文件列表、缩略图、预览 Dialog、下载、删除、路径回填字段全部可见 |
| H-02 | 6 个角色、权限树 8 行 × 6 位、部分选中/已选/脏标记、`资源Id#权限位` 说明、保存/恢复默认 |
| H-03 | 用户搜索、主角色、角色组多选、生效权限预览、`PUT /api/Admin/User/{id}` 说明 |
| H-05 | 路径面包屑、上传/新建/压缩/解压/复制/移动/删除、剪贴板、文件列表与操作 |
| F-01/F-02 | 铃铛未读 5、Popover 最近消息、消息中心三栏、已读/全部已读/处理/删除、偏好表 |
| F-03/F-04 | ticket/心跳/游标/退避/轮询兜底；3 台设备与注销 |
| H-07 | 说明页标题、原因（HTML 非 meta）、期望结构、返回/重试/打开原页面 |
| B-08/J-03 | 401/403/404/429/500/503/离线/空态 + 骨架 + 状态矩阵 |
| H-01/H-04/H-06 | 通用实体页在列表/表单屏；设置中心 5+4；特殊功能 6 个入口 |

### 7.3 交付边界

- 本批只写两个文件：`MUI-设计稿.html`、`MUI-设计说明.md`；未修改 `web/src`、未改 NuGet/npm 依赖、未提交 git。
- 设计稿不调用真实接口；所有端点均为仓库现有或共享包已有路径。
- 未联网核对 MUI 9.x 的具体小版本与 API 差异；升级前必须查官方迁移指南。
- H-06 仅给入口设计（P2），未展开每个特殊页的完整表单。
- AI 助手以现有 `AiAssistant.tsx` 为准；设计稿只补“诊断”与页面上下文展示。

## 8. 评审建议

1. 先评审 `登录 → 壳层 → 列表 → 表单` 四屏，确认布局、密度与令牌。
2. 再评审缺口四屏：`表单附件`、`通知`、`系统管理`、`状态`。
3. 确认圆角取舍（4 还是 8）与 MUI 9 升级窗口后，再拆实现切片。
4. 实现时按功能编号逐项回填《皮肤功能清单》§7 自查表，保持“设计稿即规格”。

---

*本设计说明与 HTML 同步维护；结构或交互变更时先改设计稿，再改代码。*
