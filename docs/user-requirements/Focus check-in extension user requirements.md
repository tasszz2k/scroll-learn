# Focus check-in extension: user requirements

Dec 10, 2026 · @Tass Dinh

## Problem and goal

The extension tells the user every N minutes how they used Chrome in that period. N is a setting, with a default of 15. The aim is to catch unconscious use of social media, video and chat sites within one check-in window, not hours later.

**Problem.** The user opens YouTube, social media and chat sites without a clear intent. They notice the lost time only when it is too late.

**Goals**

- G1: Make time on distracting sites visible within one check-in window.
- G2: Interrupt long, unbroken distracting sessions.
- G3: Show daily trends so the user can see if their habits change.

**Success measure.** Daily distracting time goes down over 4 weeks, compared with a 1-week baseline that has alerts off.

## Scope

The MVP covers Chrome on desktop only. All data stays on the device.

| Area | MVP | Later (v2) | Out of scope |
| --- | --- | --- | --- |
| Platform | Chrome desktop, Manifest V3 | Other Chromium browsers (Edge, Brave) | Firefox, Safari, mobile |
| Tracking | Focused tab domain, Chrome focus, idle state | Scroll activity on feed pages | Desktop apps (Slack, Messenger, Discord clients) |
| Alerts | System notifications: check-in every N minutes, hourly summary, escalation | Intention prompt when a distracting site opens | Push to phone |
| Interventions | None | Overlay, grayscale or blur on distracting pages | Hard blocking |
| Reports | Today view in the popup, day, week and month reports | Streaks, goals per category | Cloud dashboard |
| Data | Local storage, export, delete all | Optional encrypted backup file | Cloud sync, accounts, team features |

## User stories

There is one user: a person who works in Chrome and wants to notice distraction early.

| ID | As a user, I want to... | So that... |
| --- | --- | --- |
| US-1 | get a short summary of my last N minutes | I notice distraction before it becomes hours |
| US-2 | see an alert only when distracting time is high | I do not learn to ignore the alerts |
| US-3 | get a stronger alert when distraction continues | a long session is interrupted |
| US-4 | mark which sites are distracting and which are work | the summary matches my real work |
| US-5 | snooze alerts for a period | alerts do not interrupt a meeting or a planned break |
| US-6 | see today's totals and top sites in the popup | I can check my status at any time |
| US-7 | see reports by day, week and month | I can see if my habits improve |
| US-8 | keep all data on my device and delete it at any time | my browsing history stays private |
| US-9 | get an hourly summary | I see the overall picture, not only short windows |

## Functional requirements

The MVP is the 15 Must items. Should and Could items can move to v2.

| ID | Area | Requirement | Priority |
| --- | --- | --- | --- |
| FR-1 | Tracking | Track the active tab in every open Chrome window. Count the active tab of the focused window as focused time. Do not count tabs that are open but not active, to avoid noise. | Must |
| FR-2 | Tracking | Stop counting focused time when Chrome loses focus to another app. Audible tabs follow FR-4. | Must |
| FR-3 | Tracking | Stop counting when the user is idle for longer than the idle timeout, or when the screen locks. | Must |
| FR-4 | Tracking | Keep counting an active tab that plays audio, in any window, even when Chrome is not focused or the system reports idle. A screen lock still stops counting. When focused time and audible time overlap, both count. An audible tab that is not the active tab in its window is not counted. | Must |
| FR-5 | Tracking | Start a new time segment when the user switches tab, changes URL or changes window. | Must |
| FR-6 | Tracking | Do not track incognito tabs unless the user turns this on. | Should |
| FR-7 | Categories | Put each domain in one category: Distracting, Work or Neutral. An unknown domain is Neutral. | Must |
| FR-8 | Categories | Ship a default Distracting list: youtube.com, facebook.com, instagram.com, tiktok.com, x.com, reddit.com. Chat sites such as messenger.com and discord.com start as Neutral. | Must |
| FR-9 | Categories | Let the user add, remove and move domains between categories. The user can also label the current tab's domain as Distracting from the popup with one click. | Must |
| FR-10 | Categories | Support a rule by time of day, for example a chat site is Work from 09:00 to 18:00. | Could |
| FR-11 | Check-in | Every N minutes (Check-in interval setting), calculate the time per category and the top 3 domains for that window. Windows align to the clock, for example :00, :15, :30 and :45 when N is 15. | Must |
| FR-12 | Check-in | Show a system notification (chrome.notifications, visible also when Chrome is not focused) at the end of every window. Mark it as a warning when Distracting time in the window is equal to or more than the alert threshold (default 5 min). When Distracting time is zero, show a short positive note, for example "Good 15 minutes, 0 min distracted". | Must |
| FR-13 | Check-in | Do not show a notification when active time in the window is less than 1 minute. | Must |
| FR-14 | Check-in | Add two buttons to the notification: "Back to work" and "Snooze 30 min". | Should |
| FR-15 | Check-in | When 2 windows in sequence are above the threshold, show a notification that stays until the user clicks it. | Should |
| FR-16 | Check-in | Optionally ask "What did you do?" before the notification shows the real data. | Could |
| FR-21 | Check-in | Every hour, show a summary notification for the last hour: active time, time per category and top 3 domains. Show it even when Distracting time is below the alert threshold. Do not show it when active time in the hour is less than 1 minute. | Must |
| FR-17 | Reports | Show today in the popup: active time, time per category, top 5 domains and the longest Distracting session. Active time is clock time. Category totals can be higher because of overlap (FR-4). | Must |
| FR-18 | Reports | Show reports by day, week and month, like Apple Screen Time: active and Distracting time, a bar chart per hour (day view) or per day (week and month views), top domains and the change from the previous period. | Must |
| FR-19 | Data | Export all data as CSV or JSON. | Could |
| FR-20 | Data | Delete all data with one action and a confirm step. | Must |

Example notification with the default N of 15: the title is "Distracted 14 of 15 min", and the body has one site per line: "youtube.com 11m", then "facebook.com 3m". The result is in the title, because a notification banner can cut the body after about two lines.

## Settings

All settings have safe defaults, so the extension works with no setup. A change applies from the next check-in window.

| Setting | Default | Allowed values |
| --- | --- | --- |
| Check-in interval (N) | 15 min | 5, 10, 15, 20, 30 or 60 min (divides the hour, for clock alignment) |
| Alert threshold (Distracting time per window) | 5 min | 0 to N min (0 = every window is a warning) |
| Idle timeout | 60 s | 15 to 300 s |
| Escalation (FR-15) | On | On, Off |
| Quiet hours | Off | One or more time ranges |
| Category lists | Default list (FR-8) | Any domains |
| Track incognito | Off | On, Off |
| Data retention | 90 days | 7 to 365 days |
| Hourly summary (FR-21) | On | On, Off |

## Non-functional requirements

Privacy comes first, because the data is a full record of the user's browsing.

| ID | Area | Requirement |
| --- | --- | --- |
| NFR-1 | Privacy | Store all data in local extension storage only. Send no network requests and use no analytics. |
| NFR-2 | Privacy | Store the domain only by default. Page titles can hold private data, such as email subjects. |
| NFR-3 | Privacy | Ask only for the permissions the features need: tabs, idle, alarms, notifications, storage. Ask for no host permissions in the MVP. |
| NFR-4 | Reliability | The MV3 service worker can stop at any time. Save the open time segment to storage on each event, and recover it when the worker starts again. |
| NFR-5 | Reliability | Lose no more than 1 minute of data when the worker restarts, Chrome restarts or the computer sleeps. |
| NFR-6 | Accuracy | Per-window totals are within 1 minute of a manual stopwatch check. |
| NFR-7 | Performance | No visible effect on browsing. Store data as totals per domain per minute, so storage stays small for 365 days. |
| NFR-8 | Usability | A new user gets a first useful check-in with no setup. The popup opens in under 1 second. |
| NFR-9 | Maintainability | Keep tracking, classification, check-in and UI in separate modules with unit tests for the time calculation. |

## Acceptance criteria for MVP

The MVP is done when all these manual tests pass on the latest stable Chrome.

- [ ] AC-1: Watch YouTube for 10 minutes in one window. The check-in shows YouTube at 10 min, within 1 minute (FR-1, FR-11, NFR-6).
- [ ] AC-2: Use another app for a full window with a paused YouTube tab open in Chrome. No Distracting time is counted and no notification shows (FR-2).
- [ ] AC-3: Leave a silent YouTube tab focused with no input for 5 minutes. That time is not counted (FR-3).
- [ ] AC-4: Play a video with no input for 5 minutes. That time is counted as Distracting (FR-4).
- [ ] AC-5: Lock the screen while a video plays. Counting stops at the lock (FR-3, FR-4).
- [ ] AC-6: Spend 4 minutes on a Distracting site in a window. A normal summary shows. Spend 6 minutes in the next window. A warning notification shows (FR-12).
- [ ] AC-7: Stay above the threshold for 2 windows in sequence. The second notification stays until clicked (FR-15).
- [ ] AC-8: Move a domain from Neutral to Distracting. The next window counts it as Distracting (FR-9).
- [ ] AC-9: Stop the service worker from chrome://serviceworker-internals during a session. Data loss is 1 minute or less (NFR-4, NFR-5).
- [ ] AC-10: Use the extension for 1 hour with the DevTools Network panel open for the service worker. There are no network requests (NFR-1).
- [ ] AC-11: Delete all data. The popup shows zero and storage is empty (FR-20).

* [ ] AC-12: Open 2 Chrome windows side by side. Play YouTube in window A and focus GitHub in window B, with 10 other tabs open. YouTube counts as audible time, GitHub counts as focused time and the 10 other tabs add no time (FR-1, FR-4).

- [ ] AC-13: Keep Chrome in the background for 1 hour. The hourly summary still shows as a system notification, also when Distracting time is below the threshold (FR-12, FR-21).
- [ ] AC-14: After 2 weeks of use, the week view shows a bar per day and the change from the previous week. The month view shows the same per day (FR-18).

## Decisions

These decisions are already applied to the requirements above.

| Topic | Decision | Requirements |
| --- | --- | --- |
| Check-in rule | Show a notification every window. The threshold marks a warning. | FR-12, AC-6 |
| Window alignment | Fixed clock windows. N divides the hour. | FR-11, Settings |
| Chat sites | Neutral by default. The user labels them. | FR-8, FR-9 |
| Overlap | Focused and audible time both count. | FR-4, FR-17 |
| Background audio | Not counted. Active tabs only. | FR-4 |
| Zero distraction | Show a short positive note. | FR-12 |
| Device | Personal laptop | None |

## Open questions

One item is still open. Close it before the build starts.

- [ ] Platform limits to confirm in the Chrome docs before the build: minimum idle detection interval, minimum alarm period, MV3 service worker lifetime and the local storage quota. These are not verified in this doc.

## Page titles for the personal report

The extension stores the page title of each tracked tab, so the personal report shows what the user watched or read, not only the domain. This section adds to the requirements above and changes NFR-2, which stores the domain only.

**Why titles.** A domain alone is too coarse. "youtube.com 40 min" does not show if it was one planned tutorial or 12 random videos.

**Privacy risk.** Titles can hold private data: email subjects, chat names, search queries and document names. The data stays on the device, so the main risk is a title that shows in a notification during a screen share.

| ID | Requirement | Priority |
| --- | --- | --- |
| PT-1 | Store the page title with each time segment, for all domains. | Must |
| PT-2 | Start a new segment when the page title changes, for example a new video in a single-page app such as YouTube. | Must |
| PT-3 | Clean each title before storage: remove unread counters such as "(3)" and cut it to 100 characters. | Must |
| PT-4 | In the day, week and month reports, let the user drill down from a domain to its titles, with time per title. | Must |
| PT-5 | Do not show titles in notifications by default. A setting turns them on. | Must |
| PT-6 | Never store titles from incognito tabs or from domains with a Hide rule (PT-9). | Must |
| PT-7 | Keep titles for a shorter time than domain totals. | Should |
| PT-8 | Apply redaction rules before a title is stored, so sensitive text never reaches storage. Time still counts under the domain. | Must |
| PT-9 | Support 3 rule types. Domain: hide the whole title and store "\[hidden\]"; wildcards such as \*.mybank.com are allowed. URL pattern: hide the whole title when the URL matches, for example mail.google.com/mail/\*. Title pattern: a regular expression; replace only the matched text with "\[redacted\]". | Must |
| PT-10 | Ship default rules: hide titles on mail domains (mail.google.com, outlook.office.com, outlook.live.com); redact email addresses and numbers with 6 or more digits; keep only "Google Search" from search result titles. The user can turn off or change each default rule. | Must |
| PT-11 | In the settings page, let the user test a rule on a sample title or URL and see the result before saving it. Reject a regular expression that is not valid. | Should |
| PT-12 | When the user saves a new rule, offer to apply it to the titles already stored. | Should |
| PT-13 | Import and export the rules as a JSON file. | Could |

**New settings**

| Setting | Default | Allowed values |
| --- | --- | --- |
| Titles in notifications | Off | On, Off |
| Redaction rules | Default rules (PT-10) | Domain, URL pattern and title pattern rules (PT-9) |
| Title retention | 30 days | 7 days up to the Data retention value |

**Acceptance test.** Watch 3 YouTube videos in one tab. The day report shows 3 titles under youtube.com, with time per title and no unread counters. The notifications show domains only. Open an email in Gmail: the report shows mail.google.com with the title "\[hidden\]". Open a page whose title has an email address: the address shows as "\[redacted\]".

**Implementation note.** The `tabs` permission already gives access to `title`, so no new permission is needed. Listen for `tabs.onUpdated` with a `title` change. Verify both points in the Chrome docs before the build.
