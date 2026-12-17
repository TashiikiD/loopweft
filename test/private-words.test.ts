import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findPrivateWords, findPrivateWordsInPush } from './private-words.ts';

// A made-up word: the real ones are set only on the machines that keep them (see repo.test.ts).
const WORD = 'quokkatoast';
/** A made-up word with a letter outside ASCII, as a name can have. */
const ACCENTED = 'quokkajosé';

/** Text as a UTF-16 file holds it: little-endian, after a byte order mark. */
const UTF16 = (text: string) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]);

/** A name with the accented word in Latin-1 bytes, which are not valid UTF-8. */
const LATIN1 = Buffer.from(`dr-${ACCENTED}-notes.txt`, 'latin1');
const NL = Buffer.from('\n');
const SAFE = 'Nothing personal here.\n';

/** The pre-push hook's check (.githooks/pre-push). */
const CHECK = fileURLToPath(new URL('../scripts/check-push.ts', import.meta.url));

/**
 * Git in the throwaway repositories: none of this machine's git settings (`/dev/null`, which Git for Windows
 * understands too, holds none) or variables, since these tests also run inside the pre-push hook, and a
 * made-up identity, as CI has none.
 */
const ENV = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: 'Someone',
  GIT_AUTHOR_EMAIL: 'someone@example.com',
  GIT_COMMITTER_NAME: 'Someone',
  GIT_COMMITTER_EMAIL: 'someone@example.com',
};

const made: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of made.splice(0))
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

/** A new, empty folder, removed after the test. */
function folder(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  made.push(dir);
  return dir;
}

/** A new, empty bare repository to push to. */
function remote(): string {
  const dir = folder('loopweft-remote-');
  execFileSync('git', ['init', '--quiet', '--bare'], { cwd: dir, env: ENV, stdio: 'pipe' });
  return dir;
}

/**
 * A new, empty git repository to write files into, run git in, commit, push from, and check; or, given `at`,
 * the checkout already there, such as a linked worktree.
 */
function repository(at?: string) {
  const dir = at ?? folder('loopweft-words-');
  /** Git, with `env` (such as another identity) and `input` where given. */
  const run = (args: string[], env: Record<string, string> = {}, input?: string | Buffer) =>
    execFileSync('git', args, {
      cwd: dir,
      env: { ...ENV, ...env },
      input,
      encoding: 'utf8',
      stdio: 'pipe',
    }).trim();
  const git = (...args: string[]) => run(args);
  /** A real `git push`, which runs the hook, with the made-up words set as the private ones, and `env`. */
  const push = (env: Record<string, string>, args: string[]) =>
    spawnSync('git', ['push', '--quiet', ...args], {
      cwd: dir,
      env: { ...ENV, ...env, LOOPWEFT_PRIVATE_WORDS: `${WORD},${ACCENTED}` },
      encoding: 'utf8',
    });
  if (at === undefined) git('init', '--quiet');
  return {
    dir,
    git,
    run,
    write: (file: string, text: string | Buffer) => {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    },
    /** Commits every change, by `identity` where given, and gives the new commit's id. */
    commit: (message: string, identity: Record<string, string> = {}) => {
      git('add', '--all');
      run(['commit', '--quiet', '--allow-empty', `--message=${message}`], identity);
      return git('rev-parse', 'HEAD');
    },
    /**
     * Makes the push check this repository's pre-push hook, alone and on the made-up word: .githooks/pre-push
     * then runs the whole fast gate.
     */
    guard: () => {
      const hook = join(dir, '.git', 'hooks', 'pre-push');
      const quoted = (path: string) => `"${path.replaceAll('\\', '/')}"`;
      mkdirSync(dirname(hook), { recursive: true });
      writeFileSync(hook, `#!/bin/sh\nexec ${quoted(process.execPath)} ${quoted(CHECK)} "$@"\n`);
      chmodSync(hook, 0o755);
    },
    /** Adds a linked worktree of this repository, on a new branch, and gives its folder. */
    worktree: (branch: string) => {
      const tree = folder('loopweft-worktree-');
      git('worktree', 'add', '--quiet', '-b', branch, tree);
      return tree;
    },
    /** A real `git push`, which runs the hook, with the made-up words set as the private ones. */
    push: (...args: string[]) => push({}, args),
    /** The same, with `env` too, which git passes on to the hook. */
    pushWith: (env: Record<string, string>, ...args: string[]) => push(env, args),
    /**
     * A real `git push` with no private words given (no LOOPWEFT_PRIVATE_WORDS), so the hook finds them in
     * `.local.json`, as on this machine.
     */
    pushWithSettings: (...args: string[]) =>
      spawnSync('git', ['push', '--quiet', ...args], {
        cwd: dir,
        env: Object.fromEntries(
          Object.entries(ENV).filter(([name]) => name.toUpperCase() !== 'LOOPWEFT_PRIVATE_WORDS'),
        ),
        encoding: 'utf8',
      }),
    found: () => findPrivateWords(dir, [WORD]).sort(),
  };
}

describe('the private-word check', () => {
  it('reads the staged copy, which the next commit takes, even when the copy on disk no longer has the word', () => {
    const repo = repository();
    repo.write('notes.md', `Written by ${WORD}.\n`);
    repo.git('add', 'notes.md');
    repo.write('notes.md', SAFE);
    expect(repo.found()).toEqual([`notes.md (staged): "${WORD}"`]);
  });

  it('reads the copy on disk, whose change is not staged yet', () => {
    const repo = repository();
    repo.write('notes.md', SAFE);
    repo.git('add', 'notes.md');
    repo.write('notes.md', `Written by ${WORD}.\n`);
    expect(repo.found()).toEqual([`notes.md (working): "${WORD}"`]);
  });

  it('reads untracked files in any letter case, but none that git ignores', () => {
    const repo = repository();
    repo.write('.gitignore', '.local.json\n');
    repo.write('.local.json', `{ "privateWords": ["${WORD}"] }\n`);
    repo.write('draft.md', `${WORD.toUpperCase()} wrote this.\n`);
    expect(repo.found()).toEqual([`draft.md (untracked): "${WORD}"`]);
  });

  // Names that read as URL syntax (# and ?), or that git quotes or splits unless asked for -z, are files like any
  // other. Windows allows neither ? nor a line break in a name.
  const unusual = [
    'draft#1.md',
    'café notes.md',
    ...(process.platform === 'win32' ? [] : ['why?.md', 'two\nlines.md']),
  ];
  it.each(unusual)('reads a file named %j', (name) => {
    const repo = repository();
    repo.write(name, `${WORD}\n`);
    repo.git('add', '--', name);
    expect(repo.found()).toEqual([`${name} (staged): "${WORD}"`, `${name} (working): "${WORD}"`]);
  });

  it('finds nothing where the word is nowhere', () => {
    const repo = repository();
    repo.write('notes.md', SAFE);
    repo.git('add', 'notes.md');
    expect(repo.found()).toEqual([]);
  });

  it('finds an accented word written as one character or as a letter and a mark', () => {
    const [composed, decomposed] = [ACCENTED.normalize('NFC'), ACCENTED.normalize('NFD')];
    expect(decomposed).not.toBe(composed);
    const repo = repository();
    repo.write('notes.md', `Written by ${decomposed}.\n`);
    repo.git('add', 'notes.md');
    expect(findPrivateWords(repo.dir, [composed]).sort()).toEqual([
      `notes.md (staged): "${composed}"`,
      `notes.md (working): "${composed}"`,
    ]);
    // A word set in the other form finds the same letters.
    repo.write('notes.md', `Written by ${composed}.\n`);
    repo.git('add', 'notes.md');
    expect(findPrivateWords(repo.dir, [decomposed])).toHaveLength(2);
  });

  it('reads a UTF-16 text file, by its byte order mark', () => {
    const repo = repository();
    repo.write('notes.txt', UTF16(`private${WORD}\n`));
    repo.git('add', 'notes.txt');
    expect(repo.found()).toEqual([`notes.txt (staged): "${WORD}"`, `notes.txt (working): "${WORD}"`]);
  });

  it('stops at a file that is not UTF-8 or UTF-16 text, rather than miss a word in it', () => {
    const repo = repository();
    repo.write('notes.txt', Buffer.from(`Written by ${ACCENTED}.\n`, 'latin1'));
    repo.git('add', 'notes.txt');
    expect(() => repo.found()).toThrow('notes.txt (staged) is not UTF-8 text');
  });

  it('stops at a file whose name is not valid UTF-8, rather than miss a word in it', () => {
    const repo = repository();
    const blob = repo.run(['hash-object', '-w', '--stdin'], {}, SAFE);
    // Staged by git's own command, which takes the name's bytes as they are: Windows allows no such file.
    repo.run(
      ['update-index', '--add', '--index-info'],
      {},
      Buffer.concat([Buffer.from(`100644 ${blob} 0\t`), LATIN1, NL]),
    );
    expect(() => repo.found()).toThrow('is not valid UTF-8');
  });
});

/** The id git gives for a ref that one side does not have. */
const ZERO = '0'.repeat(40);

/** What the pre-push hook gets for pushing `id` to `ref`, which the remote has at `remote` (or lacks). */
const pushing = (id: string, ref = 'refs/heads/main', remote = ZERO) =>
  `refs/heads/main ${id} ${ref} ${remote}\n`;

/** An object's id as the push check names it. */
const short = (id: string) => id.slice(0, 7);

describe('the push check', () => {
  const inPush = (dir: string, pushed: string | Buffer, destination?: string) =>
    findPrivateWordsInPush(dir, [WORD], pushed, destination).sort();

  it('accepts the reviewed film but rejects a change to its bytes on disk, staged or in history', () => {
    const repo = repository();
    const file = 'site/fossil-lock-in.mp4';
    const film = readFileSync(new URL(`../${file}`, import.meta.url));
    repo.write(file, film);
    const approved = repo.commit('Add the film');
    expect(repo.found()).toEqual([]);
    expect(inPush(repo.dir, pushing(approved))).toEqual([]);

    repo.write(file, film.subarray(0, -1));
    expect(() => repo.found()).toThrow(`${file} (working) differs from the reviewed film`);
    repo.git('add', file);
    repo.write(file, film);
    expect(() => repo.found()).toThrow(`${file} (staged) differs from the reviewed film`);
    repo.git('commit', '-m', 'Change the film');
    const tip = repo.commit('Restore the reviewed film');
    expect(() => inPush(repo.dir, pushing(tip))).toThrow(`file ${file} differs from the reviewed film`);
  });

  it('does not exempt the same bytes at another path', () => {
    const repo = repository();
    repo.write('other.mp4', readFileSync(new URL('../site/fossil-lock-in.mp4', import.meta.url)));
    expect(() => repo.found()).toThrow('other.mp4 (untracked) is not UTF-8 text');
    const tip = repo.commit('Add a copy');
    expect(() => inPush(repo.dir, pushing(tip))).toThrow('file other.mp4 is not UTF-8 text');
  });

  it('stops a commit whose message has the word, in any letter case', () => {
    const repo = repository();
    repo.write('notes.md', SAFE);
    const id = repo.commit(`Add the notes ${WORD.toUpperCase()} asked for`);
    expect(inPush(repo.dir, pushing(id))).toEqual([`${short(id)} message: "${WORD}"`]);
  });

  it("reads the author's and the committer's names and emails", () => {
    const repo = repository();
    const id = repo.commit('Add nothing', {
      GIT_AUTHOR_NAME: `Dr ${WORD}`,
      GIT_COMMITTER_EMAIL: `${WORD}@example.com`,
    });
    expect(inPush(repo.dir, pushing(id))).toEqual([
      `${short(id)} author name: "${WORD}"`,
      `${short(id)} committer email: "${WORD}"`,
    ]);
  });

  it('stops a word that one commit adds and a later one removes', () => {
    const repo = repository();
    repo.write('notes.md', `Written by ${WORD}.\n`);
    const added = repo.commit('Add the notes');
    repo.write('notes.md', SAFE);
    const tip = repo.commit('Edit the notes');
    // No file holds the word any more, but the push still sends the commit that added it.
    expect(repo.found()).toEqual([]);
    expect(inPush(repo.dir, pushing(tip))).toEqual([`${short(added)} file notes.md: "${WORD}"`]);
  });

  it('reads the names of files and folders, even of a file whose contents it skips', () => {
    const repo = repository();
    repo.write(`private-${WORD}.md`, SAFE);
    repo.write(`docs/${WORD}/notes.md`, SAFE);
    repo.write(`${WORD}.png`, `${WORD}\n`);
    const id = repo.commit('Add the notes');
    expect(inPush(repo.dir, pushing(id))).toEqual(
      [
        `${short(id)} path docs/${WORD}/notes.md: "${WORD}"`,
        `${short(id)} path private-${WORD}.md: "${WORD}"`,
        `${short(id)} path ${WORD}.png: "${WORD}"`,
      ].sort(),
    );
  });

  it('passes a clean range, even where commits the destination already holds have the word', () => {
    const repo = repository();
    const origin = remote();
    const sent = repo.commit(`Notes by ${WORD}`);
    repo.git('push', '--quiet', origin, 'HEAD:refs/heads/main');
    repo.write('notes.md', SAFE);
    const tip = repo.commit('Add the notes');
    expect(inPush(repo.dir, pushing(tip, 'refs/heads/main', sent), origin)).toEqual([]);
  });

  it('reads a commit that only another remote holds', () => {
    const repo = repository();
    const [upstream, origin] = [remote(), remote()];
    repo.git('remote', 'add', 'upstream', upstream);
    const id = repo.commit(`Notes by ${WORD}`);
    // This leaves upstream's remote-tracking branch at the commit, which says nothing of what origin holds.
    repo.git('push', '--quiet', 'upstream', 'HEAD:refs/heads/main');
    expect(inPush(repo.dir, pushing(id), origin)).toEqual([`${short(id)} message: "${WORD}"`]);
    expect(inPush(repo.dir, pushing(id), upstream)).toEqual([]);
  });

  it('reads the names of the refs it pushes to, but lets a deletion through', () => {
    const repo = repository();
    const origin = remote();
    const id = repo.commit('Add nothing');
    repo.git('push', '--quiet', origin, 'HEAD:refs/heads/main');
    const refs = pushing(id, `refs/heads/${WORD}`) + pushing(id, `refs/tags/v1-${WORD}`);
    expect(inPush(repo.dir, refs, origin)).toEqual([
      `${short(id)} ref refs/heads/${WORD}: "${WORD}"`,
      `${short(id)} ref refs/tags/v1-${WORD}: "${WORD}"`,
    ]);
    // Deleting a ref sends nothing, and must stay possible for one whose name already shows the word.
    expect(inPush(repo.dir, `(delete) ${ZERO} refs/heads/${WORD} ${id}\n`, origin)).toEqual([]);
  });

  it('reads annotated tags, a tag of a tag too: their names, taggers and messages', () => {
    const repo = repository();
    const origin = remote();
    repo.commit('Add nothing');
    repo.git('push', '--quiet', origin, 'HEAD:refs/heads/main');
    repo.run(['tag', '--annotate', '--message=First release', 'v1'], {
      GIT_COMMITTER_EMAIL: `${WORD}@example.com`,
    });
    repo.git('tag', '--annotate', `--message=Notes by ${WORD}`, 'v1-notes', 'v1');
    const [inner, outer] = [repo.git('rev-parse', 'v1'), repo.git('rev-parse', 'v1-notes')];
    expect(inPush(repo.dir, pushing(outer, 'refs/tags/v1-notes'), origin)).toEqual(
      [`${short(inner)} tagger email: "${WORD}"`, `${short(outer)} tag message: "${WORD}"`].sort(),
    );
  });

  it('reads what a merge changes from all of its parents, and what each branch brings in its own commits', () => {
    const repo = repository();
    repo.write('notes.md', SAFE);
    repo.commit('Add the notes');
    repo.git('switch', '--quiet', '--create', 'side');
    repo.write('side.md', `${WORD}\n`);
    const side = repo.commit('Add a side note');
    repo.git('switch', '--quiet', '-');
    repo.write('more.md', SAFE);
    repo.commit('Add more notes');
    repo.git('merge', '--quiet', '--no-ff', '--no-commit', 'side');
    repo.write('merged.md', `${WORD}\n`);
    const merge = repo.commit('Merge the side note');
    expect(inPush(repo.dir, pushing(merge))).toEqual(
      [`${short(merge)} file merged.md: "${WORD}"`, `${short(side)} file side.md: "${WORD}"`].sort(),
    );
  });

  describe('in a real push', () => {
    it('stops the push, and lets it through once the commit is clean', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.write('notes.md', SAFE);
      const id = repo.commit(`Notes for ${WORD}`);
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(id)} message: "${WORD}"`);
      expect(repo.git('ls-remote', 'origin')).toBe('');

      repo.git('commit', '--quiet', '--amend', '--message=Notes');
      const sent = repo.push('origin', 'HEAD:refs/heads/main');
      expect(sent.status, sent.stderr).toBe(0);
      expect(repo.git('ls-remote', 'origin')).toBe(`${repo.git('rev-parse', 'HEAD')}\trefs/heads/main`);
    });

    it('stops a push from a linked worktree, and lets it through once the commit is clean', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.commit('Start');
      const side = repository(repo.worktree('side'));
      side.write('notes.md', SAFE);
      const id = side.commit(`Notes for ${WORD}`);
      const stopped = side.push('origin', 'HEAD:refs/heads/side');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(id)} message: "${WORD}"`);
      expect(side.git('ls-remote', 'origin')).toBe('');

      side.git('commit', '--quiet', '--amend', '--message=Notes');
      const sent = side.push('origin', 'HEAD:refs/heads/side');
      expect(sent.status, sent.stderr).toBe(0);
      expect(side.git('ls-remote', 'origin')).toBe(`${side.git('rev-parse', 'HEAD')}\trefs/heads/side`);
    });

    // A linked worktree shares the repository but not its git-ignored files, so it has no `.local.json` of its
    // own: the hook reads the main checkout's.
    it("stops a word set only in the main checkout's .local.json, pushed from a linked worktree", () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.write('.gitignore', '.local.json\n');
      repo.commit('Start');
      repo.write('.local.json', `{ "privateWords": ["${WORD}"] }\n`);
      const side = repository(repo.worktree('side'));
      expect(existsSync(join(side.dir, '.local.json'))).toBe(false);
      side.write('notes.md', SAFE);
      const id = side.commit(`Notes for ${WORD}`);
      const stopped = side.pushWithSettings('origin', 'HEAD:refs/heads/side');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(id)} message: "${WORD}"`);
      expect(side.git('ls-remote', 'origin')).toBe('');

      side.git('commit', '--quiet', '--amend', '--message=Notes');
      const sent = side.pushWithSettings('origin', 'HEAD:refs/heads/side');
      expect(sent.status, sent.stderr).toBe(0);
      // Checked, not skipped for want of words.
      expect(sent.stdout).toContain('No private word in what this push sends.');
      expect(side.git('ls-remote', 'origin')).toBe(`${side.git('rev-parse', 'HEAD')}\trefs/heads/side`);
    });

    // Git can keep a repository's objects in another store: GIT_OBJECT_DIRECTORY in place of its own,
    // GIT_ALTERNATE_OBJECT_DIRECTORIES as well as it. A push made so gives the hook the same variable.
    it.each(['GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES'])(
      'reads a commit kept only in the store %s names, as the push does',
      (variable) => {
        const repo = repository();
        repo.git('remote', 'add', 'origin', remote());
        repo.guard();
        // Every object of the commit goes to the other store, none to the repository's own.
        const store = join(remote(), 'objects');
        const kept = { GIT_OBJECT_DIRECTORY: store };
        repo.write('notes.md', SAFE);
        repo.run(['add', '--all'], kept);
        repo.run(['commit', '--quiet', `--message=Notes for ${WORD}`], kept);
        const id = repo.git('rev-parse', 'HEAD');
        expect(() => repo.git('cat-file', '-e', id)).toThrow();

        const stopped = repo.pushWith({ [variable]: store }, 'origin', 'HEAD:refs/heads/main');
        expect(stopped.status).not.toBe(0);
        expect(stopped.stderr).toContain(`${short(id)} message: "${WORD}"`);
        expect(repo.git('ls-remote', 'origin')).toBe('');

        repo.run(['commit', '--quiet', '--amend', '--message=Notes'], kept);
        const sent = repo.pushWith({ [variable]: store }, 'origin', 'HEAD:refs/heads/main');
        expect(sent.status, sent.stderr).toBe(0);
        expect(repo.git('ls-remote', 'origin')).toBe(`${repo.git('rev-parse', 'HEAD')}\trefs/heads/main`);
      },
    );

    it('stops a commit that only another remote holds', () => {
      const repo = repository();
      repo.git('remote', 'add', 'upstream', remote());
      repo.git('remote', 'add', 'origin', remote());
      const id = repo.commit(`Notes by ${WORD}`);
      repo.git('push', '--quiet', 'upstream', 'HEAD:refs/heads/main');
      repo.guard();
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(id)} message: "${WORD}"`);
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    it('stops an annotated tag on a commit the remote already holds', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.commit('Add nothing');
      expect(repo.push('origin', 'HEAD:refs/heads/main').status).toBe(0);
      repo.git('tag', '--annotate', `--message=Notes by ${WORD}`, 'v1');
      const stopped = repo.push('origin', 'refs/tags/v1');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(repo.git('rev-parse', 'v1'))} tag message: "${WORD}"`);
      expect(repo.git('ls-remote', '--tags', 'origin')).toBe('');
    });

    it('reads the commit it sends, not a clean local replacement for it', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.write('notes.md', `Written by ${WORD}.\n`);
      const original = repo.commit('Add the notes');
      repo.write('notes.md', SAFE);
      repo.git('add', '--all');
      const clean = repo.git('commit-tree', repo.git('write-tree'), '-m', 'Add the notes');
      repo.git('replace', original, clean);
      // Git now shows the clean commit in place of the original, but a push sends the original.
      expect(repo.git('show', original)).not.toContain(WORD);
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(original)} file notes.md: "${WORD}"`);
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    it('stops a merge whose header records a tag with the word, though the tag itself stays behind', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.write('notes.md', SAFE);
      const base = repo.commit('Add the notes');
      expect(repo.push('origin', 'HEAD:refs/heads/main').status).toBe(0);
      const side = repo.commit('Add a side note');
      // As `git merge` writes it for a signed tag: the tag, its lines indented, in a `mergetag` header.
      const identity = 'Someone <someone@example.com> 1700000000 +0000';
      const merge = repo.run(
        ['hash-object', '-t', 'commit', '-w', '--stdin'],
        {},
        [
          `tree ${repo.git('rev-parse', 'HEAD^{tree}')}`,
          `parent ${base}`,
          `parent ${side}`,
          `author ${identity}`,
          `committer ${identity}`,
          `mergetag object ${side}`,
          ' type commit',
          ' tag v1',
          ` tagger ${identity}`,
          ' ',
          ` Signed release by ${WORD}`,
          '',
          'Merge the side note',
          '',
        ].join('\n'),
      );
      repo.git('update-ref', 'HEAD', merge);
      expect(repo.git('log', '-1', '--format=%B%an%ae%cn%ce')).not.toContain(WORD);
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(merge)} header mergetag: "${WORD}"`);
      expect(repo.git('ls-remote', 'origin')).toBe(`${base}\trefs/heads/main`);
    });

    it('reads a commit in the encoding it declares, so a name with an accent is found', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      // A commit written in Latin-1, as git allows with an `encoding` header: é is one byte, not UTF-8.
      const commit = repo.run(
        ['hash-object', '-t', 'commit', '-w', '--stdin'],
        {},
        Buffer.from(
          [
            `tree ${repo.git('mktree')}`,
            `author Dr ${ACCENTED} <someone@example.com> 1700000000 +0000`,
            'committer Someone <someone@example.com> 1700000000 +0000',
            'encoding ISO-8859-1',
            '',
            'Add nothing',
            '',
          ].join('\n'),
          'latin1',
        ),
      );
      repo.git('update-ref', 'HEAD', commit);
      // Git reads it in its encoding too.
      expect(repo.git('log', '-1', '--format=%an')).toBe(`Dr ${ACCENTED}`);
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(commit)} author name: "${ACCENTED}"`);
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    it('stops a commit that names no encoding and is not valid UTF-8, rather than pass it unread', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      // The same Latin-1 author, but with no `encoding` header: git sends the bytes as they are.
      const commit = repo.run(
        ['hash-object', '-t', 'commit', '-w', '--stdin'],
        {},
        Buffer.from(
          [
            `tree ${repo.git('mktree')}`,
            `author Dr ${ACCENTED} <someone@example.com> 1700000000 +0000`,
            'committer Someone <someone@example.com> 1700000000 +0000',
            '',
            'Add nothing',
            '',
          ].join('\n'),
          'latin1',
        ),
      );
      repo.git('update-ref', 'HEAD', commit);
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${commit} is not valid UTF-8`);
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    it('stops a UTF-16 text file with the word', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      repo.write('notes.txt', UTF16(`private${WORD}\n`));
      const id = repo.commit('Add the notes');
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(id)} file notes.txt: "${WORD}"`);
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    // Git keeps names as bytes. Built through git's own commands, which take the bytes as they are, these run
    // on Windows too, which allows no such name on disk.
    it('stops a file whose name is not valid UTF-8', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      const blob = repo.run(['hash-object', '-w', '--stdin'], {}, SAFE);
      const tree = repo.run(
        ['mktree'],
        {},
        Buffer.concat([Buffer.from(`100644 blob ${blob}\t`), LATIN1, NL]),
      );
      repo.git('update-ref', 'HEAD', repo.git('commit-tree', tree, '-m', 'Add the notes'));
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain('is not valid UTF-8');
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    it('stops an accented word written with a combining mark, in a name and a file name', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      const decomposed = ACCENTED.normalize('NFD');
      repo.write(`notes-${decomposed}.md`, SAFE);
      const id = repo.commit('Add the notes', { GIT_AUTHOR_NAME: `Dr ${decomposed}` });
      const stopped = repo.push('origin', 'HEAD:refs/heads/main');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain(`${short(id)} author name: "${ACCENTED}"`);
      // As git keeps the name: on macOS it may turn the mark into one character (core.precomposeUnicode).
      const path = repo.git('ls-tree', '-z', '--name-only', 'HEAD').replace(/\0$/, '');
      expect(stopped.stderr).toContain(`${short(id)} path ${path}: "${ACCENTED}"`);
      expect(repo.git('ls-remote', 'origin')).toBe('');
    });

    it('lets through a commit that removes a file whose name is not valid UTF-8', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      const blob = repo.run(['hash-object', '-w', '--stdin'], {}, SAFE);
      const tree = repo.run(
        ['mktree'],
        {},
        Buffer.concat([Buffer.from(`100644 blob ${blob}\t`), LATIN1, NL]),
      );
      const added = repo.git('commit-tree', tree, '-m', 'Add the notes');
      // The remote has the file already, from before the guard.
      repo.git('push', '--quiet', 'origin', `${added}:refs/heads/main`);
      repo.guard();
      // Removing the file sends no name, so the push goes through.
      const removed = repo.git('commit-tree', repo.git('mktree'), '-p', added, '-m', 'Remove the notes');
      repo.git('update-ref', 'HEAD', removed);
      const sent = repo.push('origin', 'HEAD:refs/heads/main');
      expect(sent.status, sent.stderr).toBe(0);
      expect(repo.git('ls-remote', 'origin')).toBe(`${removed}\trefs/heads/main`);
    });

    it('stops a push to a ref whose name is not valid UTF-8, but lets its deletion through', () => {
      const repo = repository();
      repo.git('remote', 'add', 'origin', remote());
      repo.guard();
      const id = repo.commit('Add nothing');
      // A ref named in Latin-1 bytes, which git reads from packed-refs as they are.
      writeFileSync(
        join(repo.dir, '.git', 'packed-refs'),
        Buffer.concat([Buffer.from(`${id} refs/heads/`), LATIN1, NL]),
        {
          flag: 'a',
        },
      );
      const stopped = repo.push('origin', 'refs/heads/*:refs/heads/*');
      expect(stopped.status).not.toBe(0);
      expect(stopped.stderr).toContain('The private-word check stopped this push');
      expect(stopped.stderr).toContain('is not valid UTF-8');
      expect(repo.git('ls-remote', 'origin')).toBe('');
      // Deleting such a ref sends nothing, so the check lets it through.
      const deletion = Buffer.concat([
        Buffer.from(`(delete) ${ZERO} refs/heads/`),
        LATIN1,
        Buffer.from(` ${id}\n`),
      ]);
      expect(inPush(repo.dir, deletion)).toEqual([]);
    });
  });

  it('stops at a commit in an encoding it cannot read, rather than miss a word in it', () => {
    const repo = repository();
    const commit = repo.run(
      ['hash-object', '-t', 'commit', '-w', '--stdin'],
      {},
      [
        `tree ${repo.git('mktree')}`,
        'author Someone <someone@example.com> 1700000000 +0000',
        'committer Someone <someone@example.com> 1700000000 +0000',
        'encoding no-such-encoding',
        '',
        'Add nothing',
        '',
      ].join('\n'),
    );
    expect(() => inPush(repo.dir, pushing(commit))).toThrow(`${commit} is written in no-such-encoding`);
  });
});

// These tests run inside the pre-push hook too (npm run verify:fast). In a linked worktree, such as one under
// .claude/worktrees, git gives the hook GIT_DIR: the full path to that worktree's own folder in the repository.
describe('inside the hook of a linked worktree', () => {
  it('reads the repository it is given, not the one GIT_DIR names', () => {
    // The worktree the hook runs in, with the word in a file of its own.
    const hooked = repository();
    hooked.commit('Start');
    const side = repository(hooked.worktree('side'));
    side.write('elsewhere.md', `${WORD}\n`);
    side.git('add', 'elsewhere.md');

    const repo = repository();
    repo.write('notes.md', SAFE);
    const id = repo.commit(`Notes for ${WORD}`);
    repo.write('notes.md', `Written by ${WORD}.\n`);
    repo.git('add', 'notes.md');

    vi.stubEnv('GIT_DIR', side.git('rev-parse', '--absolute-git-dir'));
    expect(repo.found()).toEqual([`notes.md (staged): "${WORD}"`, `notes.md (working): "${WORD}"`]);
    expect(findPrivateWordsInPush(repo.dir, [WORD], pushing(id))).toEqual([
      `${short(id)} message: "${WORD}"`,
    ]);
  });
});
