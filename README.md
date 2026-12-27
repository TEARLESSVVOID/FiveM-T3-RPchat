# T3-Chat

A chat box for FiveM roleplay servers. It runs on its own: no ESX, QBCore, ox_lib or database.

![T3-Chat showcase](showcase/showcase.png)

## Features

- **Six channels.** Nearby chat, `/say`, `/civ`, `/me`, `/do`, global `/gooc` and `/radio`. Each has its own text color, and `/say` reaches twice as far as normal speech.
- **Image messages.** Up to 3 images per message. Chat shows 640px thumbnails; clicking one loads the 1920px original from the server cache on demand.
- **Multiline input.** `Shift+Enter` starts a new line. The input grows to 5 rows, then scrolls inside the field.
- **Command completion.** Type `/` to list commands, `Tab` to complete, `↑`/`↓` for history. Suggestions show 7 per page so the list stays clear of the chat log.
- **Emoji and unread badge.** The smiley button opens an emoji picker. When new messages arrive while you are scrolled up, a badge above the input counts them.
- **Display modes.** Press `L` while the chat is closed to switch between always visible and messages only. Messages hide after 4 seconds by default.
- **Works with or without a framework.** Character names are read from `qbx_core`, `qb-core`, `es_extended` or `ox_core` when present; otherwise the player nickname is used.
- **Drop-in events.** Other resources can still call `chat:addMessage` and `chat:addSuggestion`, and their registered commands appear in completion.

## Install

1. Copy `T3-Chat` into your server's `resources` directory.
2. Stop or remove the default `chat` resource so there is only one input.
3. Add `ensure T3-Chat` to `server.cfg`.
4. Restart the server.

## Controls

| Key | Action |
| --- | --- |
| `T` | Open chat (rebindable in GTA settings) |
| `Enter` | Send |
| `Shift+Enter` | New line |
| `Esc` | Close chat |
| `/` | Command suggestions |
| `Tab` | Complete suggestion |
| `↑` `↓` | Command history |
| `Ctrl+V` | Paste image |
| `L` | Toggle always visible / messages only, chat closed |

## Commands

| Command | Sent as | Who sees it | Default color |
| --- | --- | --- | --- |
| `/say <message>` | Shout | Nearby, 40 m | `#ffb74d` |
| `/civ <message>` | Civilian chat | Nearby, 20 m | `#b0c4de` |
| `/me <action>` | Action | Nearby, 20 m | `#c8a2da` |
| `/do <description>` | Scene description | Nearby, 20 m | `#e1bee7` |
| `/gooc <message>` | Global OOC | Server-wide | `#a7c5e8` |
| `/radio <message>` | Radio, `[Radio]` prefix | Server-wide | `#66bb6a` |

Text without a command is nearby chat at 20 m in `#ffffff`.

## Configuration

All options are in [`config.lua`](config.lua).

| Area | Keys | What they set |
| --- | --- | --- |
| Commands | `Command`, `CommandDesc` | Command names and the descriptions shown in completion |
| Keys | `Keybind`, `DisplayModeKey`, `DisplayModeDefault`, `MultilineRows` | Open key, display-mode key and default mode, input row limit |
| Chat | `SayDistance`, `ShoutDistance`, `MessageTime`, `MaxVisibleMessages`, `AntiSpamInterval`, `ShowTimestamps` | Ranges in meters, hide delay, visible lines, send cooldown, timestamps |
| Colors | `KindColors` | Text color per message type |
| Completion | `MaxSuggestions`, `SuggestionBlacklist` | Candidate cap and command names to skip |
| Images | `Image` | Per-message limit, thumbnail and original size, cache lifetime, chunk size |
| Hints | `Hint` | Tips that rotate in the empty input |
| Join / leave | `JoinLeave` | Enable flag and message formats |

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
