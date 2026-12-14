# Build Spec: Everyday Helpers

Status: specification only. Nothing here changes live storage, sign-in or Cloudflare settings.

## Rules for all features

- **Safe defaults.** Every feature is ethical, truthful, legal and safe by default. Nothing is shared, sent or deleted without the owner asking.
- **No extra controller code.** Build on the existing Aegis routes and libraries. Do not add new controller layers or unrelated handlers.
- **Chat-draft status.** Backend storage is currently unavailable for these features. Until it returns, anything the user creates stays a draft in the chat. It is clearly labelled "Draft (not saved)" and is never described as saved.
- **Clutter-free.** Show only what is needed. Hide optional fields until asked.

## Feature 1: Stay Organized (To-Do List)

- **Fields:** task name (required) and due date (optional).
- **Add:** one box, press Enter or tap Add.
- **Check off:** one tap marks a task done.
- **Completed section:** finished items move there by default, collapsed, and can be unchecked.
- **Safe defaults:** no due date unless given, no reminders unless requested, nothing deleted automatically.

## Feature 2: Capture Ideas (Note-Taking)

- **Fields:** short title and note body.
- **Quick create:** one tap opens a blank note.
- **Find:** keyword search across titles and bodies, plus optional tags.
- **Order:** newest first.
- **Pin and archive:** pinned notes stay at the top. Archived notes leave the main list but are not deleted.
- **Safe defaults:** notes are private, untagged and unpinned until the user chooses otherwise.

## Feature 3: Plan Your Day (Daily Schedule)

- **Fields:** time and title (required), notes (optional).
- **Views:** chronological list by default, with an optional calendar view.
- **Reminders:** off by default and set per item.
- **Time blocking:** an optional start and end time on an item.
- **Safe defaults:** show today only, and warn about overlapping items without blocking them.
