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

## Agent 调用速查

用 `nexttodo plugins --json` 获取当前安装的完整插件 ID 和动作 ID。GitHub 和文件安装的 ID 不同；遇到 `no action named` 先核对这两项，不要猜短名。用 `nexttodo plugin-run <完整插件ID> add_entries '<参数 JSON>'` 直接调用；空库也一样，不读存储、不解压安装包。以下分别为单条、批量的参数 JSON：

```json
{"entries":[{"type":"birthday","name":"小林","date":"1998-05-20","remind":[0,7]}]}
```

```json
{"confirmCount":3,"entries":[{"type":"birthday","name":"同事","date":"05-20"},{"type":"birthday","name":"妈妈","calendar":"lunar","date":"08-15","remind":[0,3]},{"type":"birthday","name":"朋友","calendar":"lunar_leap","date":"06-01","remind":[]}]}
```

- `date` 按指定历法填写，默认公历。生日不知道年直接用 `MM-DD`，不猜年份。`remind` 从 0、1、3、7 选择，默认 `[0]`，空数组关闭。无年份生日的 `age`、`nextAge`、`daysSinceStart`、`solarDate` 为 `null`；看下次公历日期用 `nextDate`。补年份用 `update_entry`，改农历或历法同时传 `calendar` 和 `date`。
- 多条先让用户核对完整清单和总数。按输入顺序自动切成最多 50 项的批次（例如 121 项拆成 50、50、21），串行调用，`confirmCount` 是本批输入条数，含重复项。满批有新增时按返回的 `nextBatchAfterSeconds` 间隔再发下一批，不在单次动作内等待。`reminders.syncPending` 表示设备还有提醒待同步。
- 整批校验通过才开始逐条保存。`too_fast` 时按提示等待 60 秒，从报错行（从 1 起算）开始续传，重新计算本批条数。结果不明先查 `list_entries`；重试跳过同类型、同名、同起始日的记录，无年份生日比较历法（含闰月）和月日。
- 永久删除之前用 `get_entry` 查询并请用户确认，将 `entry.id`、`entry.name`、`entry.confirmSolarDate` 原样传到 `id`、`confirmName`、`confirmSolarDate`。无年份生日用 `solar:05-20`、`lunar:08-15` 等稳定值，不用每年变化的 `nextDate`。

## 发布

推送带版本号的 tag 后，GitHub Actions 会构建并发布 `plugin.zip` 到 Release；tag 的消息作为更新说明。`plugin.json` 的 `version` 与 `api` 需与 tag 一致，发布前先 `npm i -D @nexttodo/plugin@latest`。
