# Kern

Kern turns content (notes, a document, data, a draft) into a designed, interactive single web page: an
explainer, a report, a guide or an essay, with figures that play, sidenotes, stats and code. An AI agent writes
the page; Kern supplies the theme, a kit of blocks, and checks that look at the result in a browser.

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

## If you are an AI agent

Asked to make a page with Kern on a machine that may not have it? Do this, in order:

1. Run `kern --version`. If the command is not found, Kern is not installed: give the user
   `brew install zeyrie/tap/kern` (macOS with Homebrew) and install it only if they ask you to.
2. In an empty folder for the page, run `kern init --format <essay|explainer|report|guide> --title "…"`.
3. Read `.agents/skills/kern/SKILL.md`, which `init` has just written (the same file is in `.claude/skills/kern/`).
   It is the full guide to writing the page; follow it from there.
4. Run `kern doctor` if any command says something is missing: each blocked line names what unblocks it.

A step-by-step guide for people is in `pages/getting-started`.

## Commands

| Command | What it does |
|---|---|
| `kern init [dir]` | Start a project. In an existing one, refresh its skill to the installed Kern's. |
| `kern check` | Lint, build, look at the page in a browser on desktop and phone, in light and dark; weigh it. |
| `kern shot --at <selector> …` | One screenshot of one state: a hover, a click, a figure mid-play. |
| `kern serve` | Serve the built page and reload it on every save. |
| `kern build` | Write the page to `dist/`. |
| `kern catalog [block]` | The blocks, or one block's props and an example. |
| `kern doctor` | What Kern can do on this machine, and what unblocks the rest. |

`kern --help` lists the rest.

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
