# T3-Chat

A standalone NUI chat box for FiveM RP servers. It runs without ESX, QBCore, ox_lib or a database.

![T3-Chat showcase](showcase/showcase.png)

## Features

- **RP channels.** `/me`, `/do`, `/say`, `/civ`, `/gooc` and `/radio`, each with its own text color and visibility range.
- **Image messages.** Up to three images per message, with compressed thumbnails in chat and a full-size lightbox that loads the original only when opened.
- **Multiline input.** `Shift+Enter` adds a line, the input grows up to five rows, and longer messages scroll inside the field.
- **Command completion.** Type `/` for suggestions, `Tab` to complete, `↑`/`↓` for history. The list is paginated so it does not cover the chat.
- **Emoji and unread badge.** The smiley button inserts emojis. New messages arriving while you read older ones are counted in a badge above the input.
- **Display modes.** Press `L` while the chat is closed to switch between always visible and messages only.
- **No framework required.** Character names are read from ESX, QBCore, Qbox or ox_core when present; otherwise the player nickname is used.
- **Drop-in compatibility.** Handles `chat:addMessage`, `chat:addSuggestion` and commands registered by other resources.

## Install

1. Copy `T3-Chat` into your server's `resources` directory.
2. Stop or remove the default `chat` resource to avoid duplicate input and overlapping messages.
3. Add `ensure T3-Chat` to `server.cfg`.
4. Restart the server.

## Controls

| Key | Action |
| --- | --- |
| `T` | Open chat (rebindable in GTA key bindings) |
| `Enter` | Send |
| `Shift+Enter` | New line |
| `Esc` | Close chat |
| `/` | Show command suggestions |
| `Tab` | Complete suggestion |
| `↑` / `↓` | Command history |
| `Ctrl+V` | Paste an image |
| `L` | Toggle always visible / messages only (chat closed) |

## Commands

| Command | Type | Visibility |
| --- | --- | --- |
| `/say <message>` | Shout | Nearby, longer range |
| `/civ <message>` | Civilian chat | Nearby |
| `/me <action>` | Action | Nearby, italic |
| `/do <description>` | Scene description | Nearby |
| `/gooc <message>` | Global OOC | Server-wide |
| `/radio <message>` | Radio | Server-wide, `[Radio]` prefix |

Text without a command is sent as a normal nearby message.

## Configuration

All options are in [`config.lua`](config.lua).

| Section | Keys |
| --- | --- |
| Commands | `Command`, `CommandDesc` — command names and autocomplete descriptions |
| Input | `Keybind`, `MultilineRows`, `Hint` — open key, row limit, rotating placeholder tips |
| Display | `DisplayModeKey`, `DisplayModeDefault`, `MessageTime`, `MaxVisibleMessages`, `ShowTimestamps` |
| Range | `SayDistance`, `ShoutDistance` — nearby and shout distances in meters |
| Colors | `KindColors` — text color per message type |
| Anti-spam | `AntiSpamInterval` — send cooldown in milliseconds, `0` disables it |
| Suggestions | `MaxSuggestions`, `SuggestionBlacklist` — completion cap and filtered command names |
| Images | `Image` — per-message limit, compression, cache lifetime, chunk size |
| Join / leave | `JoinLeave` — enable flag and message formats |

## Files

```
T3-Chat/
├── client.lua          # Input, NUI bridge, nearby and global routing
├── server.lua          # Validation, routing, image cache, join/leave notices
├── config.lua          # Configuration
├── fxmanifest.lua
├── html/
│   ├── index.html      # NUI layout
│   ├── style.css       # Chat panel styles
│   ├── script.js       # Rendering, input, completion, images, emoji
│   └── fonts/          # Bundled Lato font files
└── showcase/
    ├── showcase.png    # Feature showcase
    ├── showcase.html   # Showcase source
    └── sent-image.png  # Image used in the showcase
```

## License

[MIT](LICENSE) © 2026 TEARLESSVVOID
