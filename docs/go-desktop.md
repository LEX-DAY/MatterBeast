# MatterBeast desktop client

The Wails application is in `cmd/matterleast`. Its UI uses embedded HTML, CSS and JavaScript. The Go client in `internal/mattermost` owns the authenticated Mattermost API and WebSocket connections. [Mattermost API v4](https://github.com/mattermost/mattermost/blob/master/docs/api/index.mdx)

## Build and run

Use Go 1.26 and the Wails CLI version pinned in `go.mod`.

```sh
go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2
```

Add Go's binary directory to PATH or run the CLI by its full path. The frontend is embedded directly and needs no Node.js build step.

| Platform | Dependencies | Build from `cmd/matterleast` | Output under `build/wails/bin` |
| --- | --- | --- | --- |
| Windows | Microsoft Edge WebView2 Runtime, NSIS on PATH | `..\..\scripts\build-wails-windows.ps1 -Architecture amd64` or `-Architecture arm64` | `MatterBeast-<architecture>-installer.exe` |
| Linux | C compiler, pkg-config, GTK 3 and WebKitGTK 4.1 development libraries | `wails build -s -skipbindings -tags webkit2_41` | `MatterBeast` |
| macOS | Xcode Command Line Tools | `wails build -s -skipbindings -platform darwin/universal` | `MatterBeast.app` |

The Windows installer defaults to `%LOCALAPPDATA%\Programs\MatterBeast`. It installs for the current Windows user, adds shortcuts to the desktop and Start menu and registers `mattermost://` to the installed executable. Uninstall deletes the shortcuts and Go program files and only removes that protocol registration if it still points at this install. Linux downloads require GTK 3, WebKitGTK 4.1 and a desktop D-Bus session. Session restoration uses the desktop Secret Service on Linux. The CI macOS bundle is for testing and carries no Developer ID signature or notarization. [Wails installer](https://v2.wails.io/docs/next/guides/windows-installer/) · [Linux WebKit dependencies](https://v2.wails.io/docs/guides/linux-distro-support/)

Run `go test ./...` and `node --test tests/wails/*.test.mjs` from the repository root. Add `-tags webkit2_41` on Linux for Go tests. The [Wails desktop workflow](../.github/workflows/wails-desktop.yml) tests and packages Windows x64/ARM64, Linux x64/ARM64 and macOS Universal.

## Notifications, profiles and media

Only live posted events from the active account produce alerts. Own, deleted and system posts, replayed IDs, open conversations at the live edge in a focused window and DND status are suppressed. History and fallback polling do not issue notifications. Channel and category mutes, channel desktop preferences and their profile defaults come from Mattermost. Profile preferences are cached for up to 30 seconds between sidebar refreshes and invalidated on a profile update. Missing settings suppress alerts. For thread replies, the server's mentions and desktop follower lists determine eligibility. Local sound restrictions, mute deadlines and preview settings apply after server settings. Local mutes leave unread counts unchanged. Native alerts use WinRT, the macOS notification center and Linux desktop notification hints. The system controls sound volume and permission. Click navigation uses opaque IDs kept in memory on Windows and macOS.

The message menu can quote the full text or selection in the thread composer using Markdown. Bot and webhook cards render the text, titles, links and fields from Mattermost message attachments. Forwarding sends a permalink and optional comment between public channels on the active server. Mattermost controls whether each recipient can see the original preview. The client renders the server-supplied preview without recursively expanding linked posts.

Presence dots cover online, away, do not disturb and offline. Status tooltips display the server's customStatus emoji, text and optional local expiry. The shared emoji catalog resolves built-in shortcodes. Server emoji resolution is cached per session. A user_updated event replaces the cached status and the local expiry timer removes it even when the user is offline.

The channel header opens a profile with pins, members and attachments. File pages scan up to three uncollapsed history pages per request to include thread replies and keep sparse searches bounded. The image preview endpoint falls back to original files on missing previews. Only the preview shown in the timeline omits the download label. Right-click and viewer actions still allow saving. Reactions are keyed by user and emoji and reconciled with server data. The reaction picker shares lazy pages with the composer. Its quick list is stored by server and user. Only explicit saves replace the list. Standard emoji names and server emoji IDs are validated before reuse. An empty list still leaves the full picker accessible. Cyrillic people searches merge exact and transliterated results by user ID.

The Windows installer starts the app after success and migrates a registered default Go installation. The existing credential namespace, protocol ID, single-instance lock and WebView2 profile are retained to preserve user state. The runtime uses the system Evergreen installation. To prepare a macOS icon for a local build, copy `cmd/matterleast/frontend/logo.png` to `build/wails/appicon.png` first.

## Calls

The chat header reads call availability and active call state from the active account's Mattermost Calls plugin. It refreshes on call events, reconnect and periodically while a conversation is selected. An active call post opens the same controls. Starting or joining happens in the official web app in the system browser and uses that browser's Mattermost session. MatterBeast never sends its token to the browser or opens media devices. Active calls with a server-provided post ID open the call post. Otherwise the button opens the corresponding channel.

The Calls plugin and server control media, channel access and any group limits. Screen sharing uses the browser's capture picker when enabled on the server. A camera is available in direct messages with Calls 1.12.0 or later and the administrator's video option enabled. See [Mattermost Calls](https://docs.mattermost.com/end-user-guide/collaborate/make-calls).

## Versioning

`cmd/matterleast/wails.json` supplies the product version for Settings, Windows executable and installer metadata, and CI artifact names. Run `./scripts/bump-version.ps1 -Part patch` from PowerShell to advance the patch number. The other supported increments are `minor` and `major`. Update [the changelog](../CHANGELOG.md) with the change. Git tags follow `vMAJOR.MINOR.PATCH`. The script only edits the local version file.

The Go-only repository uses the Wails desktop workflow. After green master CI, create a release/vX.Y.Z branch on that exact commit, verify the five packages and collect them in a clean distribution directory. The maintainer runs `go run ./cmd/sign-release -version X.Y.Z -dir <directory>` with the original signing key in the system keyring. The init option is for provisioning the original key only. Keep the release credential backed up securely. The public verification key is pinned in `internal/update/channel.go`. Publish the packages and signed stable.json together after verifying their hashes, then verify the latest pointer before removing the request branch. Never retarget an existing release.

At startup and every six hours, the desktop checks the public latest release for a signed Ed25519 manifest. Downloads use a version-specific HTTPS path with a fixed platform filename. The app checks SHA-256 and a size limit before using the package. No Mattermost credentials are sent.

On Windows, the **Update** button applies to the per-user NSIS install recorded in the uninstall registry key. It downloads the installer to the user cache and starts it only after verification. The installer waits for the old process to exit before writing to the registered installation directory and starts the new build on success. A download or launch failure leaves the running app open. The next update attempt removes cached installers older than one day. Portable Windows builds and other platforms keep the download option. Upgrading from a build older than 0.3.3 requires the original manual install once.

The macOS build checks both slices of the universal executable. Pass the binary path before `-verify_arch arm64 x86_64` because Apple lipo treats every subsequent argument as an architecture.

## Desktop layout

The settings gear below the chat list opens Appearance. The dark, light and system themes, accent color, message size and compact chat rows take effect immediately. The WebView stores only these preferences under `matterleast.appearance.v1` for the local app profile, independently of the signed-in account. Reset restores the dark theme, blue accent, 15 px text and regular row spacing.

The workspace row is constrained to the window height. The chat list and message history own separate scroll ranges so long lists cannot push the account footer or composer offscreen. A sidebar refresh preserves the first visible chat and its offset while that row remains in the list. Changing the search or filter returns the list to the top.

The Chats section contains direct and group conversations. The Channels section contains public and private channels. Conversations with unread messages appear above favorites in each section. The Unread section combines both kinds of conversations. A failed membership request preserves the last known unread counts. Presence uses batched status requests for the visible direct chats and the open conversation, with WebSocket updates between refreshes. [Mattermost user status API](https://docs.mattermost.com/api/reference/status)

Tab badges sum message counts across the full list before name filtering, including mention-only rules. The Unread badge combines both sections. Zero hides the badge. Counts above 99 show 99+ with the exact total in the tooltip and accessible label. Viewing the latest messages immediately hides the conversation's unread count while the server acknowledges the read. The sidebar retains the server count underneath and restores it if the read fails. Sidebar refreshes cannot revive the count for the same root activity. New root activity and explicit mark-unread events can show it again. Root activity and root mentions match the collapsed history. Sorting and previews still follow overall conversation activity.

The history fetches older pages when the viewport approaches the first loaded message. It keeps the reading position on prepend and stops requesting pages when the server returns no older messages.

To check the layout, open an account with enough chats to overflow the sidebar and select a conversation with a full page of history. Scroll both panes and resize to the compact view. Verify that the account footer and composer stay in view when their panes are active.

## Clipboard and media picker

Drop local files on an open conversation, a thread reply area or the attachment editor. The WebView supplies file objects to the same selection and validation path as the attachment picker. Files remain local until the user sends or saves the message. Directories are ignored. The client accepts up to ten files of 50 MiB each and preserves the original bytes unless an image is edited.

After sign-in the picker prepares the first 60 Unicode tiles during idle time. Reopening preserves the unfiltered grid and scroll offset. Unicode tiles insert into the currently active composer. Server results stay bound to the exact draft and can be reused for 45 seconds. Switching drafts, changing the query or signing out prevents stale server results from being inserted. The idle task never requests server media.

The composer and thread reply field accept text and raster images through the standard paste shortcut and the editor's context menu. Pasting an image opens a preview with a caption and an option to add files. Hover or focus a preview to edit it. Cancelling restores the previous composer draft. The full-window editor works locally and applies the result as a PNG. The pencil, arrow, square, circle and line can use a preset or the custom RGB color. Every mark retains its selected color. The crop frame and annotations keep their positions relative to the image when it is rotated or mirrored. Arrow keys move the crop frame and Shift with the arrows resizes it. GIFs keep their original animation. If file upload succeeds but posting fails, a retry reuses the uploaded file ID. Clipboard images and files reused from the picker have a 10 MiB limit each. The editor supports up to 32 megapixels and applies the normal 50 MiB upload limit to the output.

The picker opens at the right edge of the conversation. Its size is independent of the selected tab or result count. The picker appends results near the bottom of its scroll area and requests the next server page when needed. A repeated page ends the fetch for servers without file search pagination. The embedded `emoji-catalog.json` contains each entry's `unified` code points and its space-joined `short_names` from the repository's `tools/emoji.json` in the same order. Selecting a custom emoji inserts its Mattermost shortcode. The timeline resolves shortcodes from post metadata and leaves literal shortcodes in code blocks and links. [Custom emoji API](https://github.com/mattermost/mattermost/blob/master/api/v4/source/emoji.yaml)

The GIF and Stickers tabs search GIF and WebP files respectively in conversations the configured Mattermost server allows the account to search. On older servers the picker uses the current channel's team search. A selected file is uploaded to the destination conversation with its own file ID so the original post and attachment remain intact. The picker shows only files returned by Mattermost search. A private sticker-pack plugin would need its own catalog integration. [Mattermost file search](https://docs.mattermost.com/api/reference/files)

Click an image attachment to open it at a larger size. GIF attachments start automatically and have a pause control.

Editing a sent message can change its text and add, remove, or replace attachments in the same post. The client uploads replacement files to the post's channel and includes the resulting file IDs in the post patch. Text-only edits omit `file_ids`. Attachment edits check the IDs returned by the server before reporting success. [Mattermost post patch API](https://github.com/mattermost/mattermost/blob/master/api/v4/source/posts.yaml)

## Formatting and read indicators

The composer and message editor share Markdown controls for bold, italics, strikethrough, quotes, inline code and fenced code blocks. Enter inserts a line break in a fenced block. Ctrl+Enter or Cmd+Enter sends the message. Code blocks in the timeline keep their whitespace and can be copied independently.

A single check indicates server acceptance. In direct conversations a double check can indicate a shared last-viewed timestamp or a chat marked read. The tooltip identifies the evidence. When Mattermost omits the peer's timestamp, equal positive root counters for the channel and that peer cover root posts up to the channel snapshot's last post. Legacy channels use total message counts. Partial counters, online status and replies in threads never establish a read. Read progress is retained per conversation for the signed-in session and survives network errors. [Mattermost channel member fields](https://github.com/mattermost/mattermost/blob/master/server/public/model/channel_member.go)

Only an explicit acknowledgement confirms a particular message. A receipt request marks a root post as Important and appears in the formatting controls when the server enables acknowledgements. Recipients can acknowledge the post in MatterBeast or another Mattermost client that supports acknowledgements. [Mattermost acknowledgements](https://docs.mattermost.com/end-user-guide/collaborate/message-priority)

## Search messages in a conversation

Use the search button in the chat header or press Ctrl+F. The client sends the query to Mattermost scoped to the current channel ID, discards results outside that channel, and displays up to 60 results. Select a result to load its place in history or the matching reply in its thread. [Mattermost post search](https://github.com/mattermost/mattermost/blob/master/api/v4/source/posts.yaml)

## Browser links

- **Windows.** The installer registers links. If Windows has a saved default for `mattermost`, select MatterBeast under Default apps.
- **Linux.** Put the executable in a stable location, then select the Mattermost link option in settings or run the executable with `--register-protocol`. The command writes a user-level desktop entry and selects it using `xdg-mime`.
- **macOS.** Move the app bundle to Applications and open it once. Launch Services reads its `mattermost` handler from the bundle metadata.
- For a direct message use `mattermost://mattermost.example.org/team/messages/@alex.d`. The app also accepts channel names in `/team/channels/name`, channel IDs in `/team/messages/id` and post permalinks in `/pl/id` or `/team/pl/id`. Include the server base path when Mattermost is hosted in a subdirectory.

Wails delivers a second launch to the running window. A pending link can select a saved server by matching the full host, port and base path. The app verifies the saved identity before switching. Unknown links cannot create accounts or supply API origins. Inside messages and on the command line the client also accepts `https://chat.example.org/team/messages/@alex.d` and `chat.example.org/team/messages/@alex.d`. The system-wide handler remains limited to `mattermost://`. Other web links use the default browser.

## Session and parity

The server menu above the sidebar and in Settings manages one saved account per normalized server URL. HTTPS is the default when the scheme is omitted. Each token lives in a separate system keyring record. On upgrade the original session is copied to its server-specific entry before the old record becomes the index. The index lists the most recently selected server first. Only the active account owns a WebSocket and live notifications. The app verifies the saved user ID before replacing that session, cancels the previous session and issues a new bridge key. Drafts are held in memory per server and user. Logout affects only the active server. Forgetting an inactive server removes its local credentials and drafts. HTTP uses system TLS trust, with plaintext HTTP allowed for loopback fixtures, and does not forward credentials on redirects.

The Go build supports channels, direct and group messages, sidebar filters and favorites, history pagination, threads, pinned messages, editing and deleting messages, and upload/download. Live updates reconnect over WebSocket and use periodic HTTP refresh while disconnected. Attachments are selected and saved through the platform dialog. The send action leaves the draft in place when the server does not confirm the request.

The Go client uses a separate login and does not migrate Qt settings.
