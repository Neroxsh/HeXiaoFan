# 河小饭产品路线

从河南大学起步，帮助学生查校园食堂的窗口、菜品和价格，整理个人饮食记录，再逐步开放由学生与认证食堂工作人员共同维护的菜单。核心入口固定为食堂、记餐、共建、我的。

## 当前阶段

- 微信原生小程序，使用 WXML、WXSS 和 JavaScript。页面通过 `services/catalog.js` 读取结构化的校区、食堂、楼层、窗口和菜品演示数据。本机记录通过 `services/local.js` 读写。
- 默认浏览明伦校区示例，切换后记住选择。菜单和共建草稿按校区隔离，饮食记录和收藏保留原校区。菜单内价格以分存储，记餐查询和汇总按北京时间日期。
- 当前为本地开发预览。后续公开试点前替换演示菜单，确认数据来源和更新责任，再用真实 AppID 完成微信真机检查和提审。

## 后续交付顺序

1. 核实并录入首批菜单，接入微信登录和托管后端，配置数据权限，逐步扩充窗口详情、菜单原图和分享。
2. 开放学生评价和榜单。保留 10 分制、合格对象榜单仅公开前 50%、窗口评分低于 3.0 隐藏的规则。由后端统一执行聚合和可见性规则。
3. 开放共建提交和版本核验。可信度、证据、回滚和积分采用可审计的流程。商户使用同一小程序，经认证后只维护其授权窗口。补充活动、举报与管理入口。
4. 接入菜单图片识别，校对后提交。接入 AI 拍照记餐后，计划按北京时间每人每天最多 6 次有效识别。服务端管理模型密钥、额度和总预算。结果由用户确认后再保存，照片默认私有。手动记餐继续可用。
5. 真实校区试点后完善运营、备份恢复和多校扩展。

## 界面依据

- 使用暖白与自然绿的语义色、系统字体、系统深色外观、原生底部导航和成组列表。关键按钮至少 44 像素高。用文字注明演示数据、选中状态和 AI 的开放状态。
- 首页在同一张卡片内完成随机选饭和重新选择。餐食图仅用于此卡片，菜单列表使用实际字段和清晰的价格层级。
- 参考 Apple Design Skill 中的可访问性、布局、排版、色彩、列表、按钮、搜索与标签栏章节，并以微信原生控件实现。 [Apple Design Skill](https://github.com/dickwu/apple-design-skill)
- `apps/miniprogram/assets/noodle-bowl.png` 为内置 ImageGen 生成的原创配图。提示词为 “Original editorial still-life artwork for the right side of a warm, restrained Chinese university dining mini-program's feature card. A top-down view of a simple ivory ceramic bowl of broad wheat noodles with bok choy and a little chili oil, with two dark wooden chopsticks at an angle. Hand-painted gouache illustration with subtle paper grain, natural appetizing color, minimal contemporary Chinese cookbook style. Compact fully visible centered composition, comfortably surrounded by space, separate with clear transparent background. Forest green, cream and amber accents. No words, numbers, branding, lettering, people, or frame.”
