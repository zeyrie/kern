// A page in more than one language. `src/content.mdx` is the main language (its frontmatter may
// say which: `lang: en`); `src/content.<code>.mdx` is the same page in another, e.g.
// `content.de.mdx`. Each is built to its own folder: the main one at the page's address, the
// others at `<code>/`. Used by a page's `src/pages/[...lang].astro`.

export interface Language {
  code: string;
  /** The language's own name for itself: "Deutsch", "தமிழ்". */
  name: string;
  /** Address of this version, relative to the version being shown. */
  href: string;
  current: boolean;
}

interface Version {
  Content: unknown;
  frontmatter: Record<string, any>;
}
type Files = Record<string, Version>;

const codeOf = (file: string) => file.match(/content(?:\.([A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*))?\.mdx$/)?.[1];

function nameOf(code: string) {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code);
    return name && name !== code ? name[0].toUpperCase() + name.slice(1) : code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

/** For `getStaticPaths`: one page per content file. */
export function paths(files: Files) {
  return Object.keys(files).map((file) => ({ params: { lang: codeOf(file) } }));
}

/** The version to show for an address, and the list of all of them for the language menu. */
export function version(files: Files, param: string | undefined) {
  const all = Object.entries(files).map(([file, mod]) => ({ code: codeOf(file), mod }));
  const main = all.find((v) => !v.code);
  if (!main) throw new Error('A page needs src/content.mdx: the main language.');
  const shown = param ? all.find((v) => v.code === param) : main;
  if (!shown) throw new Error(`No src/content.${param}.mdx.`);
  const mainCode: string = main.mod.frontmatter.lang ?? 'en';
  const up = shown === main ? './' : '../';
  const languages: Language[] = [main, ...all.filter((v) => v !== main).sort((a, b) => a.code!.localeCompare(b.code!))].map((v) => {
    const code = v.code ?? mainCode;
    return { code, name: nameOf(code), href: v === main ? up : `${up}${v.code}/`, current: v === shown };
  });
  return { ...shown.mod, lang: shown.code ?? mainCode, languages };
}
