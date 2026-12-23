// The check that no private word reaches the repository (AGENTS.md: nothing personal in the repository). It
// reads each file as git holds it for the next commit, not only as it is on disk, and, before a push, every
// commit the push sends.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Images, fonts and PDFs: no text to read. */
const BINARY = /\.(png|jpe?g|gif|webp|ico|woff2?|pdf)$/i;

/**
 * The videos on the landing page, by path, with the SHA-256 of the copy a person watched and whose metadata was
 * read. A video has no text to search, so only these exact bytes pass: a changed or new video is reviewed first.
 */
const REVIEWED: Record<string, string> = {
  'site/media/animate.mp4': '2834904a75167e3374b321fc679918ce5de8c25810e165250ab5a4589d7db58f',
  'site/media/cite.mp4': '534b968fca4c1bab4061999635d551cb55dc9bd9e11c35d6cf11e341025c36db',
  'site/media/draw.mp4': 'e38781f53bd518ce82afa0282288ab3a4a5311c04e7cadf085200b18950b2882',
  'site/media/film.mp4': 'a7dfa0c2396db7812afdf37c68112e92ae5e511a9f26de8dd499f8a6b3bc72ea',
  'site/media/hero.mp4': '38b0807a3f7926642ca0dbf135e39165f2429ef50b9217d01a418e95180572a5',
  'site/media/present.mp4': '6c889a2521f3800ef01bcb98675370ef7d5e4a18c6f347e22b661412b6552890',
};

/** The index entry of a submodule names a commit, not a file. */
const SUBMODULE = '160000';

/** An object id of zeros names nothing: a deleted file, or a deleted ref. */
const NONE = /^0+$/;

/**
 * Text as both checks compare it, words and what they look in alike: in lower case, and with each accented
 * letter in one form (NFC), so é written as one character or as e and a combining accent is the same letter.
 */
const fold = (text: string): string => text.normalize('NFC').toLowerCase().normalize('NFC');

/**
 * The variables that tie git to one repository, whatever folder it runs in, as git lists them
 * (`git rev-parse --local-env-vars`): GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE and the like. Git gives a hook in
 * a linked worktree GIT_DIR, as a full path (from the main checkout it gives none), so with them a check of
 * another repository run from that hook, such as the tests in `npm run verify:fast`, would read the hook's
 * own. Settings given with `git -c` (GIT_CONFIG_PARAMETERS, GIT_CONFIG_COUNT) are kept, as git keeps them when
 * it runs in another repository (a submodule), so `git ls-remote` reaches the same place as the push.
 *
 * They are dropped only for another folder than the one this process runs in. The hook's own check reads its
 * own checkout, with every variable the push gave it: a push can keep its objects outside the repository
 * (GIT_OBJECT_DIRECTORY, GIT_ALTERNATE_OBJECT_DIRECTORIES), and the check reads them where the push does.
 */
let bound: Set<string> | undefined;

/** This process's variables, without those that tie git to one repository. */
function unbound(): Record<string, string | undefined> {
  if (bound === undefined) {
    bound = new Set(
      execFileSync('git', ['rev-parse', '--local-env-vars'], { encoding: 'utf8', stdio: 'pipe' })
        .split('\n')
        .map((name) => name.trim())
        .filter((name) => name !== '' && name !== 'GIT_CONFIG_PARAMETERS' && name !== 'GIT_CONFIG_COUNT'),
    );
  }
  const names = bound;
  // Windows reads a variable's name in any letter case.
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => !names.has(name.toUpperCase())));
}

/** A folder as the file system names it: in full, links followed, in its own letter case. */
const canonical = (folder: string): string => realpathSync.native(resolve(folder));

/**
 * Git, in the repository at `root` (found from that folder, whatever repository a hook runs in, unless it is
 * the folder this process runs in), reading each object itself, never a local replacement for it
 * (`git replace`), as a push does.
 */
const git = (root: string, args: string[], input?: string): Buffer =>
  execFileSync('git', args, {
    cwd: root,
    input,
    maxBuffer: 2 ** 30,
    env: {
      ...(canonical(root) === canonical(process.cwd()) ? process.env : unbound()),
      GIT_NO_REPLACE_OBJECTS: '1',
    },
    stdio: 'pipe',
  });

/** Git's output split at each `separator` byte, without the empty pieces. */
function split(out: Buffer, separator: number): Buffer[] {
  const found: Buffer[] = [];
  for (let at = 0; at < out.length; ) {
    const next = out.indexOf(separator, at);
    const end = next < 0 ? out.length : next;
    if (end > at) found.push(out.subarray(at, end));
    at = end + 1;
  }
  return found;
}

/**
 * A name git gives as bytes, such as a file's or a ref's, read as UTF-8. One that is not UTF-8 throws, shown
 * as near as it can be, rather than lose a word to a replacement character.
 */
function utf8(name: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(name);
  } catch {
    throw new Error(
      `${JSON.stringify(name.toString('utf8'))} is not valid UTF-8, so this check cannot read it.`,
    );
  }
}

/** File names as git lists them with `-z`: ended by NUL and never quoted, so every character stays as it is. */
const names = (out: Buffer): string[] => split(out, 0x00).map(utf8);

/** The contents of git objects by id, from one `git cat-file --batch`. */
function objects(root: string, ids: string[]): Map<string, Buffer> {
  const contents = new Map<string, Buffer>();
  const wanted = [...new Set(ids)];
  if (wanted.length === 0) return contents;
  const out = git(root, ['cat-file', '--batch'], `${wanted.join('\n')}\n`);
  let at = 0;
  for (const id of wanted) {
    // Each object comes as "<id> <type> <size>", a newline, its contents and another newline.
    const eol = out.indexOf(0x0a, at);
    const size = Number(out.toString('latin1', at, eol).split(' ')[2]);
    if (!Number.isInteger(size)) throw new Error(`git cannot read object ${id}`);
    contents.set(id, out.subarray(eol + 1, eol + 1 + size));
    at = eol + 1 + size + 1;
  }
  return contents;
}

/** The type of each object git has, by id, from one `git cat-file --batch-check`. */
function types(root: string, ids: string[]): Map<string, string> {
  const found = new Map<string, string>();
  const wanted = [...new Set(ids)].filter(Boolean);
  if (wanted.length === 0) return found;
  // Each line: "<id> <type> <size>", or "<id> missing".
  const out = git(root, ['cat-file', '--batch-check'], `${wanted.join('\n')}\n`).toString('latin1');
  for (const line of out.split('\n')) {
    const [id = '', type = ''] = line.split(' ');
    if (['blob', 'tree', 'commit', 'tag'].includes(type)) found.set(id, type);
  }
  return found;
}

/**
 * The text of a file, to look for words in: UTF-8, or UTF-16 where the file starts with UTF-16's byte order
 * mark. Bytes that are not valid text in that encoding throw, naming `what`, so no word hides behind them. A
 * video in REVIEWED has no text, and throws unless it is the copy that was reviewed.
 */
function readable(file: string, content: Buffer, what: string): string {
  const reviewed = REVIEWED[file];
  if (reviewed !== undefined) {
    if (createHash('sha256').update(content).digest('hex') === reviewed) return '';
    throw new Error(
      `${what} is not the video that was reviewed. Watch it, read its metadata, then update REVIEWED.`,
    );
  }
  const encoding =
    content[0] === 0xff && content[1] === 0xfe
      ? 'utf-16le'
      : content[0] === 0xfe && content[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(content);
  } catch {
    const name = encoding === 'utf-8' ? 'UTF-8' : 'UTF-16';
    throw new Error(`${what} is not ${name} text, nor an image, font or PDF, so this check cannot read it.`);
  }
}

/**
 * A commit or a tag as git keeps it: a header on each line ("<name> <value>"), a blank line, the message. It
 * is UTF-8 unless an `encoding` header names another encoding, as git allows, and is then read in that one.
 * An encoding this check cannot read, or bytes not valid in it, stop the push rather than hide a word.
 */
function parse(
  raw: Buffer | undefined,
  id: string,
): {
  header: (name: string) => string;
  others: (known: readonly string[]) => [string, string][];
  message: string;
} {
  const bytes = raw ?? Buffer.alloc(0);
  // The header names are ASCII, so the encoding can be found before the object is read in it.
  const ascii = bytes.toString('latin1');
  const end = ascii.indexOf('\n\n');
  const declared = /^encoding (.*)$/m.exec(end < 0 ? ascii : ascii.slice(0, end))?.[1]?.trim();
  let text: string;
  try {
    text = new TextDecoder(declared || 'utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new Error(
      declared
        ? `${id} is written in ${declared}, which this check cannot read.`
        : `${id} is not valid UTF-8 and names no other encoding, so this check cannot read it.`,
    );
  }
  const blank = text.indexOf('\n\n');
  // A header can go on over further lines, each starting with a space, such as a merged tag (`mergetag`) or a
  // signature.
  const headers: [string, string][] = [];
  for (const line of (blank < 0 ? text : text.slice(0, blank)).split('\n')) {
    const last = headers.at(-1);
    if (line.startsWith(' ') && last) last[1] += `\n${line.slice(1)}`;
    else {
      const space = line.indexOf(' ');
      headers.push(space < 0 ? [line, ''] : [line.slice(0, space), line.slice(space + 1)]);
    }
  }
  return {
    header: (name) => headers.find(([n]) => n === name)?.[1] ?? '',
    others: (known) => headers.filter(([n]) => !known.includes(n)),
    message: blank < 0 ? '' : text.slice(blank + 2),
  };
}

/** The name and email of an identity, "<name> <<email>> <time> <zone>". */
function identity(value: string): { name: string; email: string } {
  const [, name = value, email = ''] = /^([^<]*)<([^>]*)>/.exec(value) ?? [];
  return { name, email };
}

/**
 * The commits that the refs of `destination` point to (`git ls-remote`), of those this repository has: what
 * the destination already holds, so a push sends none of them. None when it cannot be listed.
 */
function held(root: string, destination: string): string[] {
  let listing: string;
  try {
    listing = git(root, ['ls-remote', '--', destination]).toString('latin1');
  } catch {
    return [];
  }
  // Each line: "<id>", a tab and the ref; an annotated tag also comes peeled, as "<ref>^{}".
  const ids = listing.split('\n').map((line) => line.split('\t')[0] ?? '');
  return [...types(root, ids)].filter(([, kind]) => kind === 'commit').map(([id]) => id);
}

/**
 * Every place one of the words appears, in any letter case, as `<file> (<copy>): "<word>"`. Three copies are
 * read:
 * - staged: each file in git's index, as git holds it, which is what the next commit takes;
 * - working: each tracked file as it is on disk, with any change not yet staged;
 * - untracked: each file git neither tracks nor ignores, which `git add .` would take.
 * Files git ignores, such as `.local.json` where the words are kept, are not read.
 */
export function findPrivateWords(root: string, words: readonly string[]): string[] {
  const wanted = words.map((w) => fold(w.trim())).filter(Boolean);
  if (wanted.length === 0) return [];
  const found: string[] = [];
  const read = (file: string, copy: 'staged' | 'working' | 'untracked', content: Buffer) => {
    const text = fold(readable(file, content, `${file} (${copy})`));
    for (const word of wanted) if (text.includes(word)) found.push(`${file} (${copy}): "${word}"`);
  };
  const onDisk = (file: string, copy: 'working' | 'untracked') => {
    // A path, never a URL: a name such as `draft#1.md` is a file, not a fragment. A file deleted but not yet
    // staged has no copy on disk; links and submodules are not files to read.
    const path = join(root, file);
    if (lstatSync(path, { throwIfNoEntry: false })?.isFile()) read(file, copy, readFileSync(path));
  };

  // Each entry: "<mode> <object> <stage>", a tab, then the name. A file in the middle of a merge has up to three.
  const staged = names(git(root, ['ls-files', '-z', '--stage']))
    .map((entry) => {
      const tab = entry.indexOf('\t');
      const [mode = '', id = ''] = entry.slice(0, tab).split(' ');
      return { mode, id, file: entry.slice(tab + 1) };
    })
    .filter((e) => e.mode !== SUBMODULE && !BINARY.test(e.file));
  const contents = objects(
    root,
    staged.map((e) => e.id),
  );
  for (const e of staged) read(e.file, 'staged', contents.get(e.id) ?? Buffer.alloc(0));
  for (const file of new Set(staged.map((e) => e.file))) onDisk(file, 'working');
  for (const file of names(git(root, ['ls-files', '-z', '--others', '--exclude-standard']))) {
    if (!BINARY.test(file)) onDisk(file, 'untracked');
  }
  return found;
}

/**
 * Every place one of the words appears, in any letter case, in what a push sends, as
 * `<id> <place>: "<word>"`. `pushed` is what git gives the pre-push hook on its standard input, one line for
 * each ref the push updates: `<local ref> <local id> <remote ref> <remote id>`. Given as bytes, a ref name
 * that is not UTF-8 stops the check, as a file name does. `destination` is where the
 * push goes (the hook's second argument, its URL). A deleted ref, whose local id is all zeros, sends nothing,
 * so deleting one is never stopped. For every other ref the places are:
 * - `ref <remote ref>`: the name the push gives it at the destination;
 * - for an annotated tag, and a tag of a tag: `tag name`, `tagger name`, `tagger email` and `tag message`, in
 *   each tag down to the commit;
 * - the commits the push sends: those the local ids reach and no ref of the destination does (as
 *   `git ls-remote` lists them). Without a destination, or where it cannot be listed, every commit they reach
 *   is read.
 * In each of those commits the places are:
 * - `message`, `author name`, `author email`, `committer name` and `committer email`;
 * - `header <name>`: every other header but the tree and the parents, such as a merged tag (`mergetag`) or a
 *   signature (and likewise in a tag);
 * - `path <name>`: the name of each file the commit adds or changes, with its folders;
 * - `file <name>`: the contents of each of those files, so a word that a later commit removes is still found.
 *   Like findPrivateWords, it reads no images, fonts, PDFs or submodules.
 * A merge is compared with all of its parents at once, so only what differs from each of them is its own;
 * what a branch brings is read in that branch's commits.
 */
export function findPrivateWordsInPush(
  root: string,
  words: readonly string[],
  pushed: string | Buffer,
  destination?: string,
): string[] {
  const wanted = words.map((w) => fold(w.trim())).filter(Boolean);
  if (wanted.length === 0) return [];
  const found: string[] = [];
  const read = (id: string, place: string, content: string) => {
    const lower = fold(content);
    for (const word of wanted) if (lower.includes(word)) found.push(`${id.slice(0, 7)} ${place}: "${word}"`);
  };

  const updates: { id: string; ref: string }[] = [];
  for (const line of split(typeof pushed === 'string' ? Buffer.from(pushed) : pushed, 0x0a)) {
    // The ids are ASCII. A deletion is let through unread, even of a ref whose name is not UTF-8.
    const [, id = ''] = line.toString('latin1').trim().split(' ');
    if (id === '' || NONE.test(id)) continue;
    const [, , ref = ''] = utf8(line).trim().split(' ');
    updates.push({ id, ref });
  }
  for (const { id, ref } of updates) read(id, `ref ${ref}`, ref);

  // Each local id names a commit, or an annotated tag of one, maybe through further tags.
  const tips: string[] = [];
  let level = [...new Set(updates.map((update) => update.id))];
  while (level.length > 0) {
    const kinds = types(root, level);
    for (const id of level) {
      const kind = kinds.get(id);
      if (kind === 'commit') tips.push(id);
      else if (kind !== 'tag') {
        const what = kind ? `a ${kind}` : 'which git does not have';
        throw new Error(`The push sends ${id}, ${what}: only commits and tags can be checked.`);
      }
    }
    const tags = level.filter((id) => kinds.get(id) === 'tag');
    const contents = objects(root, tags);
    level = [
      ...new Set(
        tags.map((id) => {
          const tag = parse(contents.get(id), id);
          const tagger = identity(tag.header('tagger'));
          read(id, 'tag name', tag.header('tag'));
          read(id, 'tagger name', tagger.name);
          read(id, 'tagger email', tagger.email);
          read(id, 'tag message', tag.message);
          for (const [name, value] of tag.others(['object', 'type', 'tag', 'tagger']))
            read(id, `header ${name}`, value);
          return tag.header('object');
        }),
      ),
    ];
  }
  if (tips.length === 0) return found;

  const sent = destination === undefined ? [] : held(root, destination);
  const commits = git(root, ['rev-list', '--stdin'], [...tips, ...sent.map((id) => `^${id}`), ''].join('\n'))
    .toString('latin1')
    .split('\n')
    .filter(Boolean);
  if (commits.length === 0) return found;

  // The files each commit adds or changes (-c: for a merge, those that differ from every parent): the
  // commit's id, then each file's entry and name, all ended by NUL. An entry starts with a colon per parent,
  // then gives the mode of each parent's copy and of the commit's own, then their object ids in that order.
  const changed = new Map(
    commits.map((commit) => [commit, [] as { file: string; id: string; text: boolean }[]]),
  );
  // The ids and entries are ASCII; a name is read as UTF-8 only once its file is known to be in the commit.
  const listing = split(
    git(root, ['diff-tree', '--stdin', '-r', '--root', '-c', '-z'], `${commits.join('\n')}\n`),
    0x00,
  );
  let current = '';
  for (let i = 0; i < listing.length; i++) {
    const entry = (listing[i] ?? Buffer.alloc(0)).toString('latin1');
    if (!entry.startsWith(':')) {
      current = entry;
      continue;
    }
    const parents = entry.length - entry.replace(/^:+/, '').length;
    const fields = entry.slice(parents).split(' ');
    const mode = fields[parents] ?? '';
    const id = fields[2 * parents + 1] ?? '';
    const name = listing[++i] ?? Buffer.alloc(0);
    // A deleted file sends nothing, not even its name, so removing a file whose name is not UTF-8 stays
    // possible. A submodule's entry names a commit of another repository: only its name is sent.
    if (NONE.test(id)) continue;
    const file = utf8(name);
    changed.get(current)?.push({ file, id, text: mode !== SUBMODULE && !BINARY.test(file) });
  }

  const files = [...changed.values()].flat();
  const contents = objects(root, [...commits, ...files.filter((f) => f.text).map((f) => f.id)]);
  for (const commit of commits) {
    const { header, others, message } = parse(contents.get(commit), commit);
    read(commit, 'message', message);
    for (const role of ['author', 'committer']) {
      const { name, email } = identity(header(role));
      read(commit, `${role} name`, name);
      read(commit, `${role} email`, email);
    }
    // Every other header, such as the tag a merge records (`mergetag`), which the push sends without the tag.
    for (const [name, value] of others(['tree', 'parent', 'author', 'committer'])) {
      read(commit, `header ${name}`, value);
    }
    for (const { file, id, text } of changed.get(commit) ?? []) {
      read(commit, `path ${file}`, file);
      const content = contents.get(id) ?? Buffer.alloc(0);
      if (text) read(commit, `file ${file}`, readable(file, content, `${commit.slice(0, 7)} file ${file}`));
    }
  }
  return found;
}
