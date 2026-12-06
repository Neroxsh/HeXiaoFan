# 河小饭

河小饭是河南大学的校园菜单与记餐微信小程序。金明校区从北苑餐厅、教苑餐厅一楼开始录入。浏览可按校区、食堂、楼层和窗口下钻，搜索和菜品列表按游标加载。菜品名称、价格和照片来自通过审核的投稿。

| 页面 | 功能 |
| --- | --- |
| 食堂 | 餐厅和小吃街、楼层和窗口、菜品搜索、随机选饭、菜品旁补图 |
| 记餐 | 手动记餐、从菜品快捷记餐、按日期查看和编辑 |
| 共建 | 拍菜单、识别文字、校对、提交、上传历史、贡献排行榜、新建场所 |
| 我的 | 登录、收藏、校区设置、商家认证、管理员审核入口 |

## 本机预览

双击仓库根目录的 `打开河小饭预览.cmd`，或者运行 `npm run preview` 后打开 [本机预览](http://127.0.0.1:4317/)。需要 Node.js 22 或更新版本。预览直接读取项目源码并自动刷新。

在「我的」中可以切换本机调试身份。提交并切换到管理员身份审核后，再切到学生查看审核结果和菜品。浏览器调试数据存放在用户目录，默认与微信云端数据独立。

在仓库根目录运行 `npm ci` 安装本机 OCR。中文模型随依赖安装，照片由本机进程识别。

`npm test` 可检查小程序入口、校对提交、审核权限、菜品发布和贡献榜。

## 微信真机

在[微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)中导入仓库根目录。正式微信登录、多人共享审核和真机 OCR 需要为小程序绑定微信云开发环境，并部署 `cloudfunctions/campus`。无需自购服务器或部署独立域名。云服务按选用的套餐与用量计费。

### 部署配置

1. 创建或绑定小程序的云环境，通过微信开发者工具把 `campus` 部署为普通 Node.js 云函数，使用 Node.js 18 或更新版本。小程序使用其关联的默认云环境。多环境的项目在 `apps/miniprogram/app.js` 的 `wx.cloud.init` 明确指定所用环境。
2. 创建 `hxf_accounts`、`hxf_venues`、`hxf_windows`、`hxf_dishes`、`hxf_submissions`、`hxf_ranking`、`hxf_uploads`、`hxf_ocrQuota`。各集合使用仅管理端可读写，普通用户统一调用云函数。存储中的 `incoming/` 使用仅上传者读写策略。菜品及审核详情通过云函数发放临时访问链接。云函数仅允许绑定的小程序调用。
3. 设置云函数变量 `HXF_APP_ID` 与 `HXF_ENV_ID`。管理员账号首次在小程序登录后，在数据库控制台找到自己的 `hxf_accounts` 文档，将其 `_id` 加入 `HXF_ADMIN_ACCOUNT_IDS`（多项以逗号分隔）。也可用 `HXF_ADMIN_OPENIDS` 配置已知的微信身份。商家权限由管理员审核认证后赋予。
4. 在云函数配置 `OCR_SECRET_ID`、`OCR_SECRET_KEY`。这些凭证只保存在云函数环境变量中。需要启用腾讯云高精度通用印刷体 OCR，可用 `OCR_REGION` 设置地域。缺少 OCR 配置时仍可上传照片并手动补录；可按账号每日最多识别 12 次。
5. 为分页查询按云开发提示建立组合索引。菜品使用 `campusId, venueId, floor, windowName, _id` 按查询范围组合。窗口使用 `campusId, venueId, floor, _id`，历史和审核分别使用 `owner, _id` 与 `status, _id`，排行榜使用 `campusId, count, _id`。

真实菜单来源、版式与后续范围见 [项目路线](docs/product.md)。[微信云函数接入](https://docs.cloudbase.net/recipes/add-cloud-function-wechat-miniprogram) · [腾讯云 OCR](https://cloud.tencent.com/document/product/866/33526)
