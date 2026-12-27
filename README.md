# T3-Chat

A lightweight, standalone NUI chat box for FiveM RP servers. No ESX, QBCore, ox_lib or database required.

![T3-Chat showcase](showcase/showcase.png)

## Features

- **Six RP channels** — `/me`, `/do`, `/say`, `/civ`, `/gooc` and `/radio`, each with automatic text coloring and configurable ranges.
- **Image messages** — up to 3 images per message, compressed thumbnails in chat and on-demand full-size lightbox (1920px JPEG) that never bloats the broadcast.
- **Multiline input** — `Shift+Enter` inserts a new line, the input grows automatically up to 5 rows, and scrolls internally beyond that.
- **Smart autocomplete** — type `/` to list commands, `Tab` to complete, `↑`/`↓` for history, with pagination so the chat does not get pushed off screen.
- **Emoji picker & unread badge** — click the smiley to insert emojis; a capsule badge appears when new messages arrive while you are scrolled up.
- **Display modes** — toggle between *Always* and *Messages only* with `L`; timestamps, nearby distances and message lifetimes are configurable.
- **Framework agnostic** — works on ESX, QBCore, Qbox, ox_core or a completely standalone server; character names are resolved automatically when a framework is detected.
- **Compatibility** — handles standard `chat:addMessage`, `chat:addSuggestion` and command registration from other resources.

## Installation

1. Copy the `T3-Chat` folder into your server's `resources` directory.
2. Make sure the default `chat` resource is stopped or removed to avoid conflicts.
3. Add `ensure T3-Chat` to your `server.cfg`.
4. Restart your server.

## Controls

| Key | Action |
| --- | --- |
| `T` | Open chat (rebindable in GTA key bindings) |
| `Enter` | Send message |
| `Shift+Enter` | New line |
| `Esc` | Close chat |
| `/` | Show command suggestions |
| `Tab` | Complete suggestion |
| `↑` / `↓` | Browse command history |
| `Ctrl+V` | Paste an image |
| `L` | Toggle Always / Messages only (while chat is closed) |

## Commands

| Command | Type | Visibility |
| --- | --- | --- |
| `/say <message>` | Shout | Nearby, longer range |
| `/civ <message>` | Civilian chat | Nearby |
| `/me <action>` | Action | Nearby, italic |
| `/do <description>` | Scene description | Nearby |
| `/gooc <message>` | Global OOC | Server-wide |
| `/radio <message>` | Radio | Server-wide, `[Radio]` prefix |

Typing without a command sends a normal nearby message.

## Configuration

All settings live in [`config.lua`](config.lua):

- `Config.Command` / `Config.CommandDesc` — command names and descriptions shown in autocomplete.
- `Config.Keybind`, `Config.DisplayModeKey`, `Config.DisplayModeDefault` — keys and default display mode.
- `Config.SayDistance`, `Config.ShoutDistance`, `Config.MessageTime`, `Config.MaxVisibleMessages`, `Config.AntiSpamInterval`, `Config.ShowTimestamps` — chat behavior.
- `Config.KindColors` — text color for each message type.
- `Config.MaxSuggestions`, `Config.SuggestionBlacklist` — autocomplete limits and filtering.
- `Config.Image` — image limits, compression quality, cache lifetime and chunk size.
- `Config.Hint` — rotating tips shown in the empty input.
- `Config.JoinLeave` — join/leave system messages.

## Project Structure

```
T3-Chat/
├── client.lua          # Chat input, NUI bridge, nearby/global routing
├── server.lua          # Validation, routing, image cache, join/leave notices
├── config.lua          # All configuration
├── fxmanifest.lua
├── html/
│   ├── index.html      # NUI layout
│   ├── style.css       # Chat panel styles
│   ├── script.js       # Rendering, input, autocomplete, images, emoji
│   └── fonts/          # Bundled Lato font files
└── showcase/
    ├── showcase.png    # Feature showcase
    ├── showcase.html   # Showcase source
    └── sent-image.png  # Image used in the showcase
```

## License

[MIT](LICENSE) © 2026 TEARLESSVVOID
