# Kern

Kern turns content (notes, a document, data, a draft) into a designed, interactive single web page: an
explainer, a report, a guide or an essay, with figures that play, sidenotes, stats and code. An AI agent writes
the page; Kern supplies the theme, a kit of blocks, and checks that look at the result in a browser.

## The quick way: hand it to your agent

Paste this to your AI coding agent (OpenCode, Claude Code, Codex, Cursor), in the folder that has your notes:

> Read https://raw.githubusercontent.com/zeyrie/kern/main/AGENT-GUIDE.md and follow it to make a page from notes.md.

[AGENT-GUIDE.md](AGENT-GUIDE.md) takes an agent from a machine that may not have Kern to a finished page. It asks
you before installing anything.

### If you are an AI agent

Follow [AGENT-GUIDE.md](AGENT-GUIDE.md). In short:

1. Run `kern --version`. If the command is not found, Kern is not installed: give the user
   `brew install zeyrie/tap/kern` (macOS with Homebrew) and run it only if they say so. Then run `kern doctor`.
2. A folder with a `kern.json` is an existing project: go to step 4. Otherwise make a new folder for the page and
   run `kern init --format <explainer|report|guide|essay> --title "…"` in it.
3. `init` writes the starter page (`src/content.mdx`), a skill and an `AGENTS.md`. It installs nothing.
4. **Read `.agents/skills/kern/SKILL.md` before writing anything** (the same file is in `.claude/skills/kern/`).
   It is the full manual. `kern catalog` lists the blocks a page can use.
5. Write the page, run `kern check`, and look at the screenshots it lists in `.kern/shots/`. Repeat until the
   check passes as a full check and the page reads well. A page nobody has looked at is not done.
6. The finished page is `dist/`. Report where it is; do not publish it unless asked.

To continue a page later: open its folder, read `AGENTS.md` and the skill again, read `src/content.mdx` as it
stands, then the same loop.

## Install

```
brew install zeyrie/tap/kern
```

Kern needs Node 22 or newer, which Homebrew installs with it.

## Make a page

```
mkdir cache-notes && cd cache-notes
kern init --format explainer --title "How the cache works"
```

A project is one page in a folder of its own. `init` writes a starter page (`src/content.mdx`) and what an agent
needs to write the real one: a skill and an `AGENTS.md`. Open the folder in OpenCode, Claude Code, Codex or
Cursor and ask for the page:

> Turn notes.md into this page.

The agent writes the content, then runs `kern check`, looks at the screenshots and fixes what reads badly. The
finished page is the `dist/` folder: static files that can be uploaded to any host.

## Commands

| Command | What it does |
|---|---|
| `kern init [dir]` | Start a project. In an existing one, refresh its skill to the installed Kern's. |
| `kern skill --global` | Put Kern's skill where agents find it in every folder, so an agent started anywhere can make a page. After an upgrade, the next `kern` command brings it up to date; `--remove` takes it away. |
| `kern gallery --open` | One overview of the pages in the pages folder, each with its cover, linked to the built page. |
| `kern pages [folder]` | Keep every page in one folder: `kern init <name>` then makes pages there, and commands find them by name from anywhere (`kern serve <name>`). Without an argument, list them. |
| `kern check` | Lint, build, look at the page in a browser on desktop and phone, in light and dark, and every played figure at the moments it names; weigh it. `--all` checks every page in the pages folder; `--baseline <name>` saves its pictures for `kern diff`. |
| `kern diff [name]` | Compare the last check's pictures with a saved set, pixel by pixel: a report and a before \| after \| diff picture per change. `kern diff previous` shows what the last edit changed. |
| `kern shot --at <selector> …` | One screenshot of one state: a hover, a click, a figure mid-play. `--seek <mark \| ms \| 50% \| all>` holds a played figure at a moment. |
| `kern serve` | Serve the built page and reload it on every save. |
| `kern build` | Write the page to `dist/`. |
| `kern catalog [block]` | The blocks, or one block's props and an example. |
| `kern doctor` | What Kern can do on this machine, and what unblocks the rest. |

`kern --help` and `man kern` list the rest. A step-by-step guide for people is in `pages/getting-started`.

## Nothing is installed up front

Building a page needs only what the install brought. Looking at one (the browser half of `kern check`, and
`kern shot`) needs a Chromium-family browser. Kern uses Chrome, Chromium, Edge or Brave if you have one; if not,
`kern setup` downloads one for Kern alone. `kern doctor` says which of these applies to you.

## What is in a project

```
kern.json          marks the project
src/content.mdx    the page
src/scenes.ts      the data of its figures
dist/              the built page
.kern/             Kern's working files: screenshots, and a copy of the kit to read
node_modules       a link to Kern's own packages; nothing is installed per project
```

`.kern/`, `dist/` and `node_modules` are not committed; `init` writes a `.gitignore` that says so.

## Licence

MIT; see `LICENSE`. The typefaces (Inter, IBM Plex Mono) are under the SIL Open Font License and are installed
as packages of their own.
