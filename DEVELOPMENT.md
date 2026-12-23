# 开发说明

## 命令

| 命令 | 做什么 |
|---|---|
| `npm run dev` | 改了文件就重新打包，供 NextTodo 开发者模式热重载 |
| `npm run build` | 检查类型并打出 `dist/plugin.zip` |
| `npm run check` | 检查插件包；加 `-- --strict` 会额外检查开发规范 |
| `npm test` | 运行日期、周年、生日、提醒、卡片与数据迁移的单元测试 |

## 安装测试包

执行 `npm run build` 得到 `dist/plugin.zip`，在 NextTodo 的「设置 → 插件 → 添加插件 → 从文件安装」中选中它即可。手机端每次改动都需重新打包并从文件安装。

## 发布

推送带版本号的 tag 后，GitHub Actions 会构建并发布 `plugin.zip` 到 Release；tag 的消息作为更新说明。`plugin.json` 的 `version` 与 `api` 需与 tag 一致，发布前先 `npm i -D @nexttodo/plugin@latest`。
