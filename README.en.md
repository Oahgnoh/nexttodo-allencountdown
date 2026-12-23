Countdown & Anniversary keeps the days that matter in one page — countdowns, anniversaries and birthdays, showing at a glance how many days are left or how many have passed.

![Countdown & Anniversary: home page, pinned cards, twelve zodiac colour pills and dual-calendar notes](docs/preview.jpg)

Main features:

- **Countdown**: days left until a date, with daily / weekly / monthly / yearly repeats.
- **Anniversary**: days passed and which anniversary it is, optionally shown as a countdown; count-up anniversaries can turn on Count start day as day 1, showing day 1 on the start date and day 2 the next day.
- **Birthday**: days until the next birthday and the age they will turn.
- **Zodiac badge**: birthdays automatically show a zodiac pill in the sign's own colour on pinned cards and the detail page, hidden together with the Use badges switch.
- **Lunar calendar**: birthdays and yearly anniversaries can follow the lunar calendar (leap months included); both Gregorian and lunar dates use scroll wheels and ages / anniversaries are computed on the lunar calendar.
- **Manage**: browse by All / Anniversary / Countdown / Birthday, pin up to 3, edit, archive and delete; undo within 6 seconds after deleting or archiving.
- **Sort**: switch between Custom, Time ascending and Time descending from the button beside the category bar; in Custom, drag the handle on each card (or press ↑ ↓ on it) to reorder and the order is remembered. Pinned and unpinned dates always stay in separate groups, and the order applies to the Up next panel and the All list too.
- **Reminders**: turn Date reminders on or off in plugin Settings and set the default reminder time (09:00 by default); each date can pick any of On the day / 1 day before / 3 days before / 7 days before, or no reminder (new dates default to the day itself). Upcoming reminders are scheduled on a rolling 30-day window (up to 20 per device on phones; repeating and lunar dates roll forward automatically). Tapping a notification or its View button opens that date's details; the web host cannot send notifications, and the phone app catches up when reopened after being closed.
- **Plugin card**: publishes the nearest day as a system plugin card, with the date name and `In` / `For` / `Today` on top, the day count in large text (e.g. `3 days`), and two lines below — the full date with weekday (lunar dates also show the Gregorian equivalent, and anniversaries show the year count) plus the note, falling back to the repeat cycle when no note is set; shown in the phone's Plugin card widget, the desktop menu bar panel and desktop widgets' Plugin cards view. Tapping it opens this plugin's home page. Can be turned off in Settings.
- **Style**: pick from 60 line icons, 10 colours (including black & white) and circle / rounded-square shapes; follows the host's light / dark theme automatically.
- **More**: tap a card for details, tap New to add; archived items live in the plugin's Settings page with batch delete.
- **Up next panel**: the top of Up next shows the 3 nearest upcoming days, switchable between a hairline list and horizontal pills in plugin Settings; a Show header switch hides the title and the All button, and when hidden a light arrow at the top right of the list / right of the pills still opens every day whenever there is more to see.
- **Data**: stored in the plugin's own space and synced to the account's devices; only Reminders uses the notification permission and no other data is read.

### Zodiac badge

Birthdays show their zodiac sign automatically, with nothing extra to fill in:

- Each of the 12 signs has its own colour; pinned cards and the detail page show a gradient pill with a hand-drawn line symbol and the sign name, while list cards stay clean.
- The sign follows the entry date: Gregorian birthdays use the date itself; lunar birthdays keep the sign of the Gregorian date they were entered with; Feb 29 and the year-crossing Capricorn range (Dec 22 – Jan 19) are handled.
- Zodiac badges follow the Use badges switch and hide together with age / year badges when it is off; names switch with the interface language.

## How to use

1. Open the Countdown & Anniversary plugin in NextTodo and tap New to add a countdown, anniversary or birthday. Fill in a name and date, optionally pick an icon, colour, shape, repeat, lunar calendar and reminder offsets, then save.
2. Tap a card for details; long-press or right-click a card to pin, edit, archive or delete it. Use the category bar to switch between All / Anniversary / Countdown / Birthday, and the button beside it to change the sort order.
3. The Up next panel at the top shows the 3 nearest days; tap All to see every day. The phone's Plugin card widget and the desktop menu bar's Plugin cards view show the nearest day — tap it to jump straight to this plugin's home page.
4. Undo within 6 seconds after deleting or archiving with the bar at the bottom; archived items are managed at the bottom of the plugin's Settings page.

## Settings

From top to bottom in plugin Settings:

- **Up next panel**: Show header switch (hides the title and All button, leaving a light arrow); List / Pills display style.
- **Plugin card**: Publish plugin card switch, controlling whether the nearest day is published to system widgets; the current card content or status is shown below.
- **Date reminders**: Enable reminders switch, Default reminder time picker (09:00 by default), and the scheduled count plus next reminder below.
- **Use badges**: whether age, anniversary and zodiac badges are shown.
- **Backup**: export all days to a JSON file, or import from a backup.
- **Archive**: view archived days and restore or permanently delete them.
- **Batch delete**: select several entries to delete at once.

## Permissions

- **Notifications (notify)**: used only for date reminders — sends notifications on this device at the chosen offsets and default time, and lets tapping a notification open that date's details. It does not read tasks, folders or other plugins' data. Turning Date reminders off schedules no notifications.
