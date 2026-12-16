# Chat UI Spec

Status: specification only.

Every chat reply shows:

- **Timestamp.** The time the reply finished, in the user's local time.
- **Copy button.** One tap, at the bottom of the reply. It copies the reply text and briefly shows "Copied" as confirmation.
- **Daily usage indicator.** A percentage of the day's allowance used.
  - Show only a percentage, never costs or account details.
  - If usage is unknown, show nothing rather than a guess.

Safe defaults:

- Keep the layout clean: small, muted text, no extra panels.
- Copy only the reply text, never hidden data.
- Do not change sign-in, passkey or storage behaviour.
