# Feature Linking Plan for LAURENCE1977/Aegis-

## Feature Slugs
- `todo-list` (Stay Organized): task name, optional due date, check-off, completed section default
- `note-taking` (Capture Ideas): title, body, search/tags, newest-first, pin/archive
- `daily-schedule` (Plan Your Day): time, title, optional notes, list/calendar view, reminders/time blocking
- `chat-footer`: timestamp, one-tap Copy button at bottom, daily usage percentage indicator

## Linking Order (Once Backend Storage Is Ready)
1. Wire `todo-list` with safe defaults and verify no regressions.
2. Wire `note-taking` with safe defaults and verify no regressions.
3. Wire `daily-schedule` with safe defaults and verify no regressions.
4. Add `chat-footer` to chat replies cleanly with no extra clutter.

## Guardrails
- Keep safe defaults enabled.
- Do not include extra/unrelated controller code.
- Keep Forge, Security grants, Sentinel, and Project Spaces steps separate until backend storage is confirmed healthy.
