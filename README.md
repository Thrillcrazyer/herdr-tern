# Tern for Herdr

Claude Code, Codex and Antigravity as native chat panels inside [Herdr](https://herdr.dev), driven directly over the [Agent Client Protocol](https://agentclientprotocol.com) instead of through a terminal. A Herdr layout with two mods.

![Tern](preview.png)

The idea comes from [Tern](https://github.com/stencil-hq/tern); the code is new, and this project isn't affiliated with it, with Herdr, or with the makers of the agents.

## Install

You need Herdr 0.1.21 or later, Node.js 20 or later with npm, and each agent you want installed and signed in. Start Herdr once, then:

```sh
git clone https://github.com/Thrillcrazyer/herdr-tern.git
cd herdr-tern
node install.mjs --switch
```

`Ctrl+Shift+L` goes back to your own layout. To update, `git pull` and run `node install.mjs` again. What it replaces is kept in `~/.local/share/herdr-tern/backup`; a mod or layout of yours with the same name is never overwritten.

The first launch offers a button that installs the Claude and Codex adapters from npm (about 900 MB). Nothing is downloaded before you press it.

You can also ask an agent in Herdr: *"Add the layout github.com/Thrillcrazyer/herdr-tern"*.

**Remove it:** switch to another layout, then delete `mods/tern`, `mods/tern-tabs`, `mods/tern-pane` and `layouts/tern.json` from the Herdr home (`~/.config/herdr-app`) and the folder `~/.local/share/herdr-tern`.

## What is in it

- Chats with Claude Code, Codex and Antigravity: tools, diffs, permissions, questions with choices, pictures, `@` files, model and mode, past conversations you can search, rename and go back in, several chats on one screen.
- What the agents of an agent are doing, `/btw` for a side question, and bots you give a standing task.
- Web pages, HTML and PDF beside the chat.
- A TODO board (Todo, Doing, Done) over the panes, whose cards you can copy or send to an agent with a click, Git with a detailed diff view, and a Resource panel for every computer that has a space.

## Chats on another computer

In a space of another computer, a chat runs there: its files, its commands, its past conversations. Herdr has to know the computer (`hc machine ls`), and it needs Linux or macOS. When something is missing there, the first chat has an Install button: it puts the agent there with its maker's installer, and Node.js and the ACP adapter in `~/.local/share/herdr-tern`, all in your home on that computer (up to about 1.4 GB). Then the chat offers to sign in, in a terminal there. The chat has an ssh connection of its own, so ssh must work without a password.

`/resume` lists the conversations of the terminal too. One that Codex has open in a terminal is shown as a copy, which is deleted again unless you write in it.

## Keys in the chat

| Key | What it does |
|---|---|
| `Enter` | Send. While the agent works, put the message in the queue |
| `Ctrl+Enter` | Hand the message over now |
| `Shift+Enter` | New line |
| `↑` `↓` | Earlier messages, by agent and folder; they outlive the chat. In a text of several lines the cursor moves first |
| `↑` in an empty field | Take back the last queued message to change it |
| `/` then `↑` `↓` `Tab` | Choose one of the agent's commands |
| `Esc` | Close a list, leave the history, or stop the turn |

**The queue.** Claude Code and Codex take a queued message in as soon as the tool that is running ends, and otherwise when the turn does. Antigravity can't take one during a turn: there it is the next turn, and `Ctrl+Enter` stops the current one first. Stop holds what waits until you send it.

## What it can do on your computer

The mod starts a small bridge (Node, on 127.0.0.1 only, behind a random token) that runs the agents. An agent has the same powers as in a terminal; check the mode chip under the message field. What you send is kept as plain text in `~/.local/share/herdr-tern/history.json` for the `↑` key.

**Without questions.** Chats start in each agent's own mode, which asks. To start them with full access, write `{"modes": {"codex": "agent-full-access", "agy": "full"}}` into `~/.local/share/herdr-tern/settings.json`: they then run any command unasked, also in chats on other computers. The mode chip changes it for one chat; bots keep their own setting.

Built and tried on Windows 11. The macOS and Linux paths are written but not tried.

[RECIPE.md](RECIPE.md) describes the whole layout, for an agent that builds or changes it. Tests: `cd tests && node --test`.

## License

[MIT](LICENSE), except `mods/tern-tabs` and `mods/tern-pane`: modified copies of Herdr's `sheet-tabs`, `sheet-pane` and `menu` mods under the [Apache License 2.0](licenses/Apache-2.0.txt). See [NOTICE](NOTICE).
