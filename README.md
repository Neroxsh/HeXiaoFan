# 星饭团 · HeXiaoFan

[星饭团官网](https://xingfantuan.xingshihao.site/) · [观看《北苑见》](https://xingfantuan.xingshihao.site/media/film.mp4) · [管理台操作手册](docs/ADMIN.md) · [工具定义](docs/tools.json)

<img src="site/media/fan-wave.png" width="105" alt="饭团挥手">

从学校、校区、食堂到楼层与窗口，学生可以查菜单、比较价格、读评价，也可以拍照更新食堂信息。图片审核和菜单录入在管理员侧完成。仓库名沿用早期项目名，桌面安装包沿用「饭小团管理台」。

## 在哪里改

| 目录 | 用途 |
| --- | --- |
| [apps/miniprogram](apps/miniprogram) | 微信小程序，使用项目根目录的 project.config.json 打开 |
| [cloudfunctions/campus](cloudfunctions/campus) | CloudBase 业务、审核、校区权限与签名管理接口 |
| [apps/admin](apps/admin) | Windows 管理台、本地任务队列、CLI 和 MCP stdio 服务 |
| [.agents/skills](.agents/skills) | 菜单识别、投稿审核、目录维护、运营操作四套工作说明 |
| [site](site) | 独立官网和雾蓝原声版宣传片，静态文件可单独部署 |
| [test](test) | 本地回归测试，使用隔离数据 |

## 先在本地验证

推荐 Windows x64、Node.js 24、Chrome 或 Edge。安装包构建还需 PowerShell 7、.NET Framework 4.8 和 WebView2。

~~~powershell
npm ci --ignore-scripts
npm ci --ignore-scripts --prefix cloudfunctions/campus
npm test
node apps/admin/agent.cjs tools
~~~

公开版的 AppID、环境、网关、联系邮箱和验签公钥都是占位值，示例公钥没有保留私钥。自行部署时，在私有副本中配置 project.config.json、apps/miniprogram/services/config.js、cloudfunctions/campus/cloud-config.js 和 identity.js，以及 apps/admin/server.cjs 的 HTTPS 地址。使用自己的随机盐和 apps/admin/auth.cjs 的 keyOf、publicOf 派生公钥。云端设置 HXF_ADMIN_ACCOUNT_IDS 或 HXF_ADMIN_OPENIDS，配置自己的存储与签名入口。不要提交真实账号、密码、密钥或任务图片。配置后可用 npm run build:admin 构建桌面安装包。微信提审只上传小程序代码目录。

## 接入可看图的助手

1. 打开管理台，登录并选择授权校区。在照片工作台勾选投稿，点击「交给 AI」。
2. 支持 MCP stdio 的客户端可合并 [示例](apps/admin/mcp.example.json)，把 agent.cjs 改成本机绝对路径。支持终端的客户端也可直接调用 CLI。助手和管理台需在同一 Windows 用户下运行。
3. 让助手读取 [菜单 Skill](.agents/skills/fantuan-menu/SKILL.md)。首次建议明确说「只识别已选菜单，检查边角小菜和纸牌，价格存疑请标记，只交草稿」。通过 menu_list、menu_image、menu_draft 完成，管理员核对后发布。
4. 如需自动审核，在管理台明确授权直接上架并指定范围。助手用 menu_next 逐张取图，核对后用 menu_publish 发布或 menu_reject 退回。两者都可能清理原图，拿不准时留给人工。常驻 Agent 授权用完请关闭。

Skill 提供操作步骤，模型由客户端提供。自动收件仅刷新队列，持续无人值守还需外部助手运行。工具定义可用 CLI 的 tools 或 MCP 的 tools/list 查询。各客户端能否完成识别取决于图片输入、工具调用能力和授权。

宣传片及配乐仅供观看，公开展示不代表授予再分发许可。
