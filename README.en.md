Countdown & Anniversary keeps the days that matter in one page — countdowns, anniversaries and birthdays, showing at a glance how many days are left or how many have passed.

Main features:

- **Countdown**: days left until a date, with daily / weekly / monthly / yearly repeats.
- **Anniversary**: days passed and which anniversary it is, optionally shown as a countdown.
- **Birthday**: days until the next birthday and the age they will turn.
- **Manage**: browse by All / Anniversary / Countdown / Birthday, pin up to 3, edit, archive and delete; undo within 6 seconds after deleting or archiving.
- **Style**: pick from 60 line icons, 8 colours and circle / rounded-square shapes; follows the host's light / dark theme automatically.
- **Reminders**: set each date to remind you on the day, one day before, one week before, or never; turn on the single switch in the plugin's Settings and pick a reminder time (9:00 AM by default) to receive system notifications from NextTodo (not available in the web app).
- **More**: tap a card for details, tap New to add; archived items live in the plugin's Settings page with batch delete.
- **Data**: stored in the plugin's own space; only the "send notifications" permission is used for reminders.

## Install

Run `npm run build` to get `dist/plugin.zip`, then pick it in NextTodo under Settings → Plugins → Add plugin → Install from file. On a phone, rebuild and install from file after every change.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds on changes for NextTodo's developer mode |
| `npm run build` | Type-checks and makes `dist/plugin.zip` |
| `npm run check` | Checks the package; add `-- --strict` for the plugin rules |
| `npm test` | Runs unit tests for dates, anniversaries, birthdays and data migration |
