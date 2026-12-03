# NewLife.Cube.MUI - 魔方 React 19 + MUI 6 + Vite 6 皮肤

![Nuget](https://img.shields.io/nuget/v/newlife.cube.mui?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.mui?label=dev%20nuget&logo=nuget)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.MUI?logo=github)

<!-- lang:start -->
🌐 [English](README.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

魔方（NewLife.Cube）第三代 WebAPI 前端的 **MUI 皮肤**，独立 NuGet 包 + 独立仓库。基于 **React 19 + MUI 6 + Vite 6**，由后端字段元数据驱动列表与表单，符合魔方皮肤设计规范。

## 亮点

- 开箱即用：引用 NuGet 包，`AddCube` + `UseCube` 后即可获得完整管理后台，构建产物嵌入 DLL，无物理文件依赖。
- 字段元数据驱动：列表、表单、搜索与详情全部由后端 `meta` 动态渲染，新增实体无需前端开发。
- 共享 npm 核心：基于 `@newlifex/cube` 的 API、页面逻辑、字段映射与认证，多皮肤共享框架无关核心。
- 多皮肤切换：魔方自动发现已引用的皮肤包，通过 `SpaSkin` 设置切换。
- 功能对齐 Cube.Vue / Cube.React：登录（验证码、MFA、租户、OAuth）、注册、找回密码、账号激活、工作台、账号中心（资料/安全）、树形表格、列设置、导入导出、开发操作、菜单搜索、多标签页、主题与界面语言。
- 双层测试：Vitest 覆盖工具模块，Playwright 覆盖登录、导航与菜单搜索、工作台、列表增强（列设置/树形/导入导出）、账号中心、界面语言与主题、AI 助手面板。

## 文档索引

- [需求文档](Doc/需求文档.md)
- [功能清单](Doc/功能清单.md)
- [架构设计](Doc/架构设计.md)
- [多语言 README 规范](Doc/README多语言规范.md)

## 快速开始

引用 `NewLife.Cube` 与 `NewLife.Cube.MUI`，启动宿主即可：

```bash
dotnet add package NewLife.Cube
dotnet add package NewLife.Cube.MUI
```

```csharp
services.AddCube();

var app = builder.Build();
app.UseCube(app.Environment);
app.MapControllers();
app.Run();
```

## 本地开发

同时启动演示后端与 Vite 开发服务器：

```bash
# backend (SQLite, http://localhost:7123)
dotnet run --project CubeDemo/MUICubeDemo.csproj

# frontend (http://localhost:5181)
cd NewLife.Cube.MUI/web
pnpm install
pnpm dev
```

### 本地边界通道

.NET：`dotnet build 魔方MUI.slnx -p:UseLocalNewLifeSource=true` 切到同级 `../NewLife.Cube` 源码。npm：`pnpm link:local` / `pnpm unlink:local` 在 `../NewLife.Cube/packages/cube` 与发布版之间切换。

## 构建与测试

构建前端、运行检查并打包 NuGet：

```bash
cd NewLife.Cube.MUI/web
pnpm build
pnpm test:unit

dotnet build 魔方MUI.slnx -c Release
dotnet pack NewLife.Cube.MUI/NewLife.Cube.MUI.csproj -c Release -o out
```

### E2E 测试

`E2ETest/` 下的 Playwright 套件覆盖登录、导航与菜单搜索、工作台、列表增强（列设置/树形/导入导出）、账号中心、界面语言与主题、AI 助手面板：

```bash
# 演示站点（SQLite，http://localhost:7123）
dotnet run --project CubeDemo/MUICubeDemo.csproj

cd E2ETest
pnpm install
pnpm exec playwright install chromium
pnpm test
```

站点端口不同可设置 `E2E_BASE_URL`（如 `http://localhost:7117`）；站点已在运行时设置 `E2E_NO_WEBSERVER=1`。管理员账号通过 `ADMIN_USER` / `ADMIN_PASS` 指定，默认 `admin` / `admin`。

## 发布

CI 先构建前端并把 `wwwroot` 嵌入 DLL，再打包发布 `NewLife.Cube.MUI` 到 NuGet。

## 相关仓库

| 仓库 | 说明 |
| --- | --- |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | 魔方核心、共享 npm 包 `@newlifex/cube` 与皮肤设计规范。 |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | React 皮肤（React 19 + Ant Design）。 |
| [NewLife.Cube.MUI](https://github.com/NewLifeX/NewLife.Cube.MUI) | MUI 6 皮肤。 |
| [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) | Soybean Admin 皮肤。 |

## License

MIT
