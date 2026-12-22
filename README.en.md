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
- **Style**: pick from 60 line icons, 10 colours (including black & white) and circle / rounded-square shapes; follows the host's light / dark theme automatically.
- **More**: tap a card for details, tap New to add; archived items live in the plugin's Settings page with batch delete.
- **Up next panel**: the top of Up next shows the 3 nearest upcoming days, switchable between a hairline list and horizontal pills in plugin Settings; a Show header switch hides the title and the All button, and when hidden a light arrow at the top right of the list / right of the pills still opens every day whenever there is more to see.
- **Data**: stored in the plugin's own space; only Reminders uses the notification permission and no other data is read.

### Zodiac badge

Birthdays show their zodiac sign automatically, with nothing extra to fill in:

- Each of the 12 signs has its own colour; pinned cards and the detail page show a gradient pill with a hand-drawn line symbol and the sign name, while list cards stay clean.
- The sign follows the entry date: Gregorian birthdays use the date itself; lunar birthdays keep the sign of the Gregorian date they were entered with; Feb 29 and the year-crossing Capricorn range (Dec 22 – Jan 19) are handled.
- Zodiac badges follow the Use badges switch and hide together with age / year badges when it is off; names switch with the interface language.

## Install

Run `npm run build` to get `dist/plugin.zip`, then pick it in NextTodo under Settings → Plugins → Add plugin → Install from file. On a phone, rebuild and install from file after every change.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds on changes for NextTodo's developer mode |
| `npm run build` | Type-checks and makes `dist/plugin.zip` |
| `npm run check` | Checks the package; add `-- --strict` for the plugin rules |
| `npm test` | Runs unit tests for dates, anniversaries, birthdays and data migration |
