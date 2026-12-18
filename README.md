# Izanagi Time Tracker

**A self-hosted, local-first work time tracker with calendar, night-shift pay and manual monthly payroll closures.**

English | [Español](README.es.md)

Izanagi Time Tracker is a real tool built to solve a real problem: keeping track of worked days, night hours and the salary generated in each payroll period without depending on a third-party service. It is intentionally adjusted to a specific way of working, and every detail — from the calendar to the payroll calculation — exists because it was needed in practice.

Version **1.1.0** replaces fixed 15-to-15 periods with **manual monthly closures**. Each payroll period starts on the day after the previous closure and ends on the date chosen by the user, so the app adapts to how payroll is actually settled instead of forcing a calendar split.

It is also part of my journey learning to develop software more efficiently with AI. I used **OpenCode** as the AI-assisted development environment and **DeepSeek** as the model, iterating on the app through real requirements, tests and refinements.

> **Example rates:** the default values of **€10.00/hour** and **€0.50/hour** for the night premium are sample values only. They are **not real pay**. They are included so the app works out of the box and can be changed to whatever rate the user needs.

## Features

- Monthly calendar with previous/next navigation.
- Add multiple shifts per day: event name, place, start time and end time.
- Worked days are highlighted in green and show the total hours for the day.
- Shifts that cross midnight are supported (for example, 22:00 → 06:00).
- Night premium calculated automatically for hours between 22:00 and 06:00.
- Manual monthly closure with a dedicated **Close month** button: close the period today or pick a date and confirm it.
- Payroll period defined by closures: from the day after the previous closure to the chosen closure date.
- Salary forecast for the current open period, calculated up to today and updated as shifts change.
- Salary history with the 10 most recent closed periods, including period start and end dates.
- Closure days are highlighted on the calendar.
- Light and dark themes with a remembered preference.
- Responsive layout for desktop and mobile.
- Local JSON storage with no database and no external services.
- Custom confirmation dialog for deleting shifts.
- No runtime dependencies: the server uses only the Node.js standard library.

## Tech stack

- JavaScript (vanilla, no frontend framework)
- HTML5 and CSS3
- Node.js HTTP server
- JSON files for persistence
- Node.js 18 or newer

## Getting started

```bash
git clone https://github.com/<your-user>/izanagi-time-tracker.git
cd izanagi-time-tracker
npm start
```

There are no dependencies to install. Then open:

```text
http://localhost:3000
```

You can also run it directly:

```bash
node server.js
```

To use a different port:

```bash
PORT=8080 npm start
```

## Usage

1. Open the app and click any day in the calendar.
2. Add one or more shifts with a name, place, start time and end time.
3. The day is marked in green and the worked hours are shown on the calendar.
4. Set your hourly rate and night premium below the calendar.
5. Check the dashboard for monthly hours, current period hours and the salary forecast.
6. Edit or delete shifts at any time by opening the day again.
7. When a payroll period ends, click **Cerrar mes**:
   - **Cerrar a hoy** closes the period with today's date.
   - Or choose another date and confirm. The date must be after the last closure and cannot be in the future.
8. The closed period is saved in the salary history and the next period starts the following day.

The interface is currently in Spanish.

## Payroll logic

- **Hourly pay:** worked hours × hourly rate.
- **Night premium:** hours worked between 22:00 and 06:00 × night premium, prorated by minutes.
- **Payroll period:** runs from the day after the previous closure to the chosen closure date.
- **First period:** if there are no closures yet, the period starts on the date of the earliest recorded shift; if there are no shifts, it starts today.
- **Forecast:** the current open period is calculated from its start date up to today, so it updates as new shifts are recorded or edited.
- **Closing a period:** the period's salary is saved to the history for the selected closure date. The next period begins on the following day, and the calendar marks the closure date.
- **History:** shows the 10 most recent closed periods with their month, start and end dates, and salary.

## Data and privacy

All data stays on your machine:

- `data/eventos.json` — shifts grouped by day.
- `data/ajustes.json` — hourly rate and night premium.
- `data/cierres.json` — closure dates for each payroll period.
- `data/sueldos.json` — salary history for closed periods.

The data directory is excluded from Git through `.gitignore`, because it can contain personal working and salary information. The server creates the JSON files automatically on first run. The repository ships with an empty `data/` directory, so no real shifts or salaries are published.

The app makes no external requests, includes no analytics and binds to `127.0.0.1` by default. To reset the application, stop the server and remove the contents of `data/`; the files will be recreated on the next start.

## Configuration

The hourly rate and night premium can be changed directly in the app. They are saved to `data/ajustes.json` with this shape:

```json
{
  "hourlyRate": 10,
  "nightPlus": 0.5
}
```

Remember that these are example values, not real compensation. Set the amounts that apply to you.

If you need to access the app from another device on your local network:

```bash
HOST=0.0.0.0 npm start
```

## Security notes

This is a local personal tool and does **not** include authentication or multi-user support. Do not expose it directly to the public internet. If you need remote access, place it behind a trusted reverse proxy with authentication and HTTPS.

Security measures included in this version:

- Localhost binding by default.
- Strict Content Security Policy and common security headers.
- Same-origin checks on write requests.
- Path traversal protection on static files.
- Input validation and request body limits on the API.
- Atomic JSON writes.
- Runtime data excluded from version control.
- No third-party scripts, fonts, analytics or tracking.

## Project structure

```text
.
├── server.js
├── package.json
├── README.md
├── README.es.md
├── LICENSE
├── .gitignore
├── data/
│   └── .gitkeep
└── public/
    ├── index.html
    ├── styles.css
    ├── app.js
    ├── theme-init.js
    └── favicon.svg
```

## License

This project is released under the MIT License. See [LICENSE](LICENSE).
