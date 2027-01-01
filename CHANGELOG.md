# Release notes

What changed in each version of Kern, newest first, written for the people who use it and the agents that write
pages with it. Versions before 0.1.7 are on the [releases page](https://github.com/zeyrie/kern/releases).

After upgrading (`brew upgrade kern`), run `kern init` once in each project to refresh its skill and instructions.

## 0.2.0

### Commands

- **`kern diff`** compares the pictures of the last check with a saved set, pixel by pixel, and writes a report
  with a before | after | diff picture for each change. Save a set with `kern check --baseline <name>`. The
  previous check is always kept as `previous`, so `kern diff previous` shows what your last edit changed.
  Baselines are kept in the project's `.kern/` (or in `KERN_BASELINES`) and never committed.
- **`kern check --all`** and **`kern diff --all <name>`** work on every page in the pages folder; the second
  writes one overview of all of them.

## 0.1.7

### The page

- **Contents rail.** The list of sections beside the text is now a short line for each section at the window's
  left edge, the current one longer and in the accent colour. A line turns into its section's name while the
  pointer or the keyboard is on it. It shows on desktop only: a window at least 1024 px wide with a pointer that
  hovers. Tablets and phones have no contents.
- **Wide figures and tables are centred.** They used to start at the text's left edge and reach into the right
  margin only; now they reach equally to both sides of the text.
- **Section rules and the title block keep to the text column**, so nothing leans right.
- **A table or wide figure after a margin note** starts below the note instead of running under it.
- **Table heads wrap on narrow screens.** Long column heads used to stay on one line and could push a table off a
  phone's screen.
- **For a page's own components at the wide width:** give the outer element the class `kern-wide`, or add
  `margin-left: var(--kern-wide-shift);` next to `width: var(--kern-wide);`. Without it they keep their width but
  are not centred.

### Commands

- **`kern gallery [--open]`**: one overview of the pages in the pages folder, each with its cover, title, format
  and when it was last edited and checked, linked to the built page. It uses each page's last build and check and
  builds nothing.
- **`kern custom --all`**: the components every page in the pages folder has added beyond the kit. Those that
  several pages share come first: they are the candidates for the kit.
- **`kern serve` and `kern check` at the same time.** While `kern serve` runs for a page, `kern check`,
  `kern shot` and `kern build` use the page as it built it instead of building the same folder beside it. They
  wait for a rebuild in progress, and a check looks again if the page is saved while it runs.

### Releases

- A release no longer runs the tests a second time: it waits for the test run of the same commit.
- Every release has release notes: this file, which is also the text of the GitHub release.
