# MSBA Coursebook

港科大 MSBA 2026–27 全日制一年级选课社区。课程目录包含秋季 10 条开课记录、25 个班次，以及春季 18 条开课记录、25 个班次。跨学期同课号有各自的班次和点评。

## 直接使用

打开 [MSBA Coursebook](https://ustmsba.com)，可直接查看入学导览和 2026–27 参考课表。选择「进入选课社区」，用港科大邮箱验证码登录后，可使用课程目录、个人排课、课程对比和同学点评。

使用 `node scripts/preview.mjs ./Coursebook.offline.html` 可在本机生成单文件离线版。排课、对比和离线点评保存在当前浏览器。

## 本地数据库版

需要 Node.js 24 或更高版本，无第三方依赖。解压后，在项目目录执行：

```sh
npm run dev
```

在浏览器打开终端显示的本机 URL。这个版本使用项目下 `.dev/reviews.sqlite`，启动时会补齐数据库迁移。登录后可以读取共享点评。测试注册或登录时，验证码显示在运行服务的终端里，邮件发送由本机模拟。

`npm run build` 生成 Cloudflare Worker。构建完成后运行 `npm run check`，可以验证课程数据、冲突检测和点评读写。托管版使用 `DB` D1 数据库和 `drizzle` 迁移。Site 的访问范围由托管平台单独管理。

## UST 邮箱账号

托管版用 `@connect.ust.hk` 邮箱收取一次性验证码。首次验证后设置唯一个人 ID，可填写显示名称。邮箱、个人 ID 和显示名称仅在自己的账号面板显示，公开点评仍以匿名同学显示。已验证的账号可以发布、管理和举报点评。原先在同一网址发布过匿名点评的浏览器，可以在登录后主动绑定这些点评。已有同课点评时，原点评会保留，绑定结果会列出跳过的数量。

本机 HTML 版继续使用浏览器本地数据。真实邮件登录需要在部署的 Worker 上完成以下配置。

1. 绑定名为 `DB` 的 D1 数据库。按编号顺序应用 `drizzle/` 下尚未执行的 SQL 迁移。`0002_review_grade.sql` 为点评新增可选成绩字段，适用于已有账号和点评的数据库。
2. 使用 `openssl rand -hex 32` 生成 `AUTH_CODE_SECRET`，保存为 Worker secret，并在后续部署保留原值。
3. 选择并配置发信服务。将 `AUTH_MAIL_PROVIDER` 设为 `resend` 或 `brevo` 可固定发信服务。未指定时，Worker 优先使用配置完整的 Resend。固定服务的配置缺失或发信失败时，Worker 不会切换服务。
   - **Brevo** 支持通过邮箱验证码验证单独的发件地址。启用 Transactional email，生成只授予 Transactional email 权限的 API Key，并将 `BREVO_API_KEY` 保存为 Worker secret。把 `BREVO_FROM` 设为验证过的纯邮箱地址，不带显示名称。使用 Gmail 等免费邮箱时，Brevo 会临时改用 `t-sender-sib.com` 下的地址发信。新账号可能需要向 Brevo 申请启用事务邮件。
   - **Resend** 使用你在 Resend 验证的发件域名。把 `AUTH_FROM` 设为该域名下的地址，例如 `MSBA Coursebook <verify@mail.example.com>`，并将 `RESEND_API_KEY` 保存为 Worker secret。
4. 部署配置后，用自己的学校邮箱测试收信、注册、换浏览器登录和退出。

[Brevo 发件地址验证](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email) · [Brevo 发件域名替换](https://help.brevo.com/hc/en-us/articles/14925263522578-Comply-with-Gmail-Yahoo-and-Microsoft-s-requirements-for-email-senders) · [Brevo 发信启用](https://help.brevo.com/hc/en-us/articles/115000188150-Troubleshooting-Issues-with-Brevo-SMTP) · [Resend 发件域名](https://resend.com/docs/dashboard/domains/introduction) · [Cloudflare Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) · [Cloudflare D1 配置](https://developers.cloudflare.com/d1/get-started/)

## 数据与封面

课程数据见 `src/catalog.mjs` 和 `src/spring.mjs`。春季使用项目办公室截至 2026 年 10 月 27 日的课程名单。站内「数据来源与社区规则」记录了时间、待定地点和相关选课规则。

首页封面 `public/cover.jpg` 是李兆基商学大楼的实景照片，由 HKUST Commteam 摄制，经缩放并转换为 sRGB，网页按屏幕尺寸裁切。照片使用 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 许可。[Wikimedia Commons 原图与署名](https://commons.wikimedia.org/wiki/File:2018-HKUST-BS-105_R.jpg)
