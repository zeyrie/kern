# Kern: a guide for the agent

You are an AI coding agent, and someone has asked you to make or change a web page with Kern. This file is
everything you need to get from a machine that may not have Kern to a finished page. Follow it in order. It is
short on purpose: the full instructions for writing a page are in a skill that Kern puts in the project, and
step 4 tells you to read it.

Kern turns content (notes, a document, data, a draft) into one designed, interactive web page: an explainer, a
report, a guide or an essay. You write the page as MDX; Kern supplies the theme, a kit of blocks, and a check that
builds the page and looks at it in a browser.

## 1. Is Kern here?

```
kern --version
```

- **It prints a version:** go to step 2.
- **Command not found:** Kern is not installed. It installs with Homebrew on macOS:
  `brew install zeyrie/tap/kern` (Node comes with it). Installing software is the user's decision: tell them the
  command and run it only if they say so. Without Homebrew or off macOS, stop and tell the user; there is no other
  supported install yet.

Then run `kern doctor`. Every line is `ready` or `BLOCKED`, and each blocked line names the command that
unblocks it. "Building pages" must be ready. If "Looking at pages" is blocked, Kern has no browser: you can still
write and build, but tell the user now that the page cannot be fully checked until they install Chrome (or
Chromium, Edge, Brave) or run `kern setup`. Do not run `kern setup` unasked: it downloads about 200 MB.

## 2. New page, or an existing one?

- **The folder has a `kern.json`** (here or in a folder above): it is an existing Kern project. Skip to step 4.
- **Otherwise** you are starting a page: step 3.

## 3. Start a project

One project is one page, in a folder of its own. Do not start one inside another project or among other files:
if the folder you are in holds anything (even only the user's notes), make a new folder inside it for the page
and leave the notes where they are. Use the folder you are in only when it is empty.

```
mkdir <name> && cd <name>
kern init --format <explainer|report|guide|essay> --title "<the page's title>"
```

If `kern pages` shows a pages folder, the user keeps their pages in one place: skip the `mkdir` and run
`kern init <name> --format … --title "…"` from anywhere. It makes the project in that folder and prints where;
work there. Later, any command finds it by name from any folder (`kern check <name>`).

Choose the format from what the user wants: `explainer` for how something works (with figures that play),
`report` for findings and numbers, `guide` for steps to follow, `essay` for an argument in prose. If you cannot
tell, ask.

`init` writes a starter page (`src/content.mdx`), the skill, and an `AGENTS.md`. It installs nothing.

## 4. Read the skill before you write anything

```
.agents/skills/kern/SKILL.md      (the same file is in .claude/skills/kern/)
```

Read all of it. It is the real manual: how to choose blocks, how to write figures, what the check enforces, what
to look for in the screenshots, and when a page is done. Do not write the page from this guide alone, and do not
guess at block names or props: `kern catalog` lists the blocks and `kern catalog <block>` gives one block's props
and an example.

If the skill is missing or `kern doctor` says it is outdated, run `kern init` in the project: it refreshes the
skill and leaves the page alone.

## 5. The work, in short

The skill has the detail. The shape of it:

1. Read the user's material. Decide what the page must make the reader understand.
2. Write `src/content.mdx` (and `src/scenes.ts` for the data of figures), replacing all the starter text.
3. Run `kern check`. Fix every error; read every warning and decide. If the check itself stops with
   `check/broke` or a stack trace instead of a list of issues, that is a fault in Kern, not in your page: run
   `kern check --no-browser` for the lint and build results, use `kern shot` to look at the page, and tell the
   user what broke.
4. **Look at the screenshots** it lists in `.kern/shots/`: open the image files. A passing check is not a finished
   page; a page nobody has looked at is not done.
5. Repeat 3 and 4 until the check passes as a full check and the page reads well.

Two commands help along the way. `kern shot --at '<selector>' --seek <mark>` photographs a played figure paused at
a moment (a mark name such as `step-2-send`, a time in ms, a share like `50%`, or `all`). `kern diff previous`
compares the last check's pictures with the check before it and writes a before | after | diff picture of each
change: after an edit that touches several parts of the page, it shows whether only the parts you meant changed.

For the user to watch while you work (you can keep running `kern check` and `kern shot` meanwhile), tell them to run `kern serve` in the project folder: it prints an address
and reloads the page on every save.

## 6. Finish

- The deliverable is the `dist/` folder, written by `kern check` and `kern build`: static files that can be
  uploaded to any host as they are.
- Report: where `dist/` is, what the page contains, anything you built beyond the kit, any limit you raised, and
  whether the check was a full one. If it said "NOT A FULL CHECK", say so plainly; do not call the page done.
- Do not publish or upload the page anywhere unless the user asks.

## Continuing a page later

Open the project folder. Read `AGENTS.md` and the skill again (the installed Kern may be newer than the one that
wrote them; `kern doctor` says, and `kern init` refreshes them). Read `src/content.mdx` as it stands before
changing it. Then the same loop: edit, `kern check`, look at the screenshots.

## Rules that hold throughout

- Never edit `.kern/` or `node_modules`: they are Kern's, and are replaced. Your files are in `src/`.
- Do not add a `package.json`, an Astro configuration or packages to the project. A project holds content only.
- Do not install anything (Kern, a browser, system packages) without the user's say-so.
- When a command fails, read its message: Kern's errors end with a `fix:` line saying what to do. Then
  `kern doctor`.
- `kern --help` and `man kern` list every command.
