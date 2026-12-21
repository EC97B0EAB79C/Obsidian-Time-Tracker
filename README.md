# Obsidian Time Tracker

An Obsidian plugin that records the time you use on each note. A note is a task.

## Features

- Start and stop a timer on the open note. Only one timer runs at a time.
- Each note keeps its own time records in the frontmatter property `time-log`. There is no other data file.
- The status bar shows the note with the timer that runs.
- A side view shows the time of each note for each of the last 7 days, for the last 7 days and for all time.
- Click a note name to open the note. Ctrl-click (Cmd-click on macOS) opens it in a new tab.
- A code block in a note shows the time of each note for a day or a week.
- A code block in a task note shows the time of the note: a live clock, totals, a chart with 7 days, 30 days or all time, and a **Start** or **Stop** button.
- A code block shows the same for all notes, and the time of each note.
- When you rename a note, its time records stay with it. When you delete a note, its time records are deleted too.
- If Obsidian Sync changes a note from a different device, the plugin shows the new data.

## Time log

The timer writes one line in `time-log` each time it starts, and adds the end when it stops:

```yaml
---
time-log:
  - 2026-12-20 09:00 - 10:30
  - 2026-12-20 23:00 - 01:00
  - 2026-12-21 09:00 - 2026-12-22 11:00
  - 2026-12-22 14:00 -
---
```

- `09:00 - 10:30`: The end is on the same day.
- `23:00 - 01:00`: The end time is earlier than the start time, so the end is on the next day.
- `2026-12-21 09:00 - 2026-12-22 11:00`: The end has a date.
- `14:00 -`: No end. The timer runs.

The time of a record counts on the day when it starts. A record of less than 1 minute is not kept.

To add, change or delete a record, edit the `time-log` property of the note (for example in the **Properties** panel). If you forget to stop the timer, write the correct end time.

## Commands

- **Start or stop timer on this note**: Start the timer on the open note. If the timer runs on a different note, the plugin stops it first. If the timer runs on this note, the plugin stops it.
- **Stop timer**: Stop the timer that runs.
- **Open view**: Open the side view. You can also click the timer icon in the ribbon.

In the side view, **Start** starts the timer on the open note, and **Stop** stops the timer.

## Code block

Put this code block in a note:

````
```work-timer
day
```
````

- `day` shows the time of each note for one day. `week` shows the time of each note for 7 days that end on that day.
- To set the day, add a date: `week 2026-10-31`.
- If you do not add a date, the plugin uses the note name (for example, a daily note `2026-10-31.md`). If the note name is not a date, the plugin uses today.

### Time of a task

Put this code block in a task note:

````
```work-timer
task
```
````

- If the timer runs on the note, a clock shows the time since the start. The clock changes each second.
- Click **Start** to start the timer on the note. Click **Stop** to stop it. If the timer runs on a different note, **Start** stops it first.
- 3 boxes show the time of the note for today, for the last 7 days and for all time.
- Click **7d**, **30d** or **All** to select the range of the chart. The text next to the tabs shows the total and the average for each day of the range.
- The chart has a column for each day. The highest column is the day with the most time. Put the pointer on a column to see its day and time. If the range is longer than 60 days, a column shows more than 1 day.

### Time of all notes

Put this code block in a note:

````
```work-timer
usage
```
````

- The block is the same as the `task` block, but it uses the time of all notes.
- If the timer runs, the clock shows the note name. Click **Stop** to stop the timer. The block has no **Start** button.
- Under the chart, a list shows the time of each note in the range. Click a note name to open the note.
- To add a heatmap, write `usage heatmap`. The heatmap shows the last 16 weeks. It has a row for each day of the week and a column for each week. A darker cell is more time. Put the pointer on a cell to see its day and time.

## Upgrade from 0.4

Version 0.5 does not use projects and works, and does not read `data.json`. The old time records do not show. You can delete `data.json` in the plugin folder.

## Install

### From a release

1. Open the [latest release](https://github.com/EC97B0EAB79C/Obsidian-Time-Tracker/releases/latest).
2. Download `work-timer-<version>.zip`, for example `work-timer-0.6.0.zip`.
3. Extract the zip into `<vault>/.obsidian/plugins/`. This makes the folder `work-timer` with 3 files. The `.obsidian` folder is hidden. Show hidden files to see it.
4. Restart Obsidian.
5. Open **Settings > Community plugins**. If **Restricted mode** is on, turn it off.
6. Enable **Work Timer**.

To update the plugin, extract the zip from a newer release into the same location. Your time records are in your notes, so they stay.

### With BRAT

[BRAT](https://github.com/TfTHacker/obsidian42-brat) installs the plugin and gets the updates for you.

1. Install and enable the **BRAT** community plugin.
2. In the BRAT settings, click **Add beta plugin**.
3. Write `EC97B0EAB79C/Obsidian-Time-Tracker` and click **Add plugin**.
4. Enable **Work Timer** in **Settings > Community plugins**.

## Build

```bash
npm install
```

```bash
npm run build
```

This makes `main.js`. Use `npm run dev` to build again each time you change `main.ts`.

## Release

1. Set the new version in `manifest.json`, `package.json` and `versions.json`.
2. Push the changes.
3. Push a tag with the same version, for example `0.6.1`. Do not use a `v` before the number.

GitHub Actions then builds the plugin and makes a release with `main.js`, `manifest.json`, `styles.css` and `work-timer-<version>.zip`. Obsidian and BRAT use the 3 files. The zip is for manual install. If the tag and the version in `manifest.json` are different, the workflow stops and makes no release.
