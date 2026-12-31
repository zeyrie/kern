# A Kern page

This folder is one web page made with [Kern](https://github.com/zeyrie/kern): a designed, interactive single
page (an explainer, report, guide or essay) built from a shared kit of blocks and a theme.

**Before writing or changing the page, read the skill:** `.agents/skills/kern/SKILL.md` (the same file is in
`.claude/skills/kern/`). It says how to choose blocks, what the check enforces and when the page is done.

- `src/content.mdx` is the page. `src/scenes.ts` holds the data of its figures; the page's own components sit
  beside them in `src/`.
- `kern check` lints, builds and looks at the page in a browser. A page is done when it passes and its
  screenshots (`.kern/shots/`) have been looked at.
- `kern catalog` lists the blocks; `kern catalog <block>` gives one block's props and an example.
- `kern serve` shows the built page and reloads it on every save. `kern build` writes the deliverable to `dist/`.
- `kern doctor` says what Kern can and cannot do on this machine, and how to unblock the rest.
- If the `kern` command is missing, it is installed with Homebrew on macOS: `brew install zeyrie/tap/kern`. After
  upgrading it (`brew upgrade kern`), run `kern init` here to refresh the skill and this file.

Kern's own files are in `.kern/` (a copy of the kit and the theme tokens, to read, not to edit: it is replaced
when Kern is upgraded) and `node_modules` (a link to Kern's packages). Neither is committed.
