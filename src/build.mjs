import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { loadContent, selectContent } from './content.mjs';
import { renderHome } from './render/home.mjs';
import { renderJourney } from './render/journey.mjs';
import { bodyImageSources } from './render/parts.mjs';

const ASSETS_DIR = fileURLToPath(new URL('../assets/', import.meta.url));

/** The file every build leaves in its output folder, so the next build knows the folder is its own. */
export const BUILD_MARKER = '.site-build';

const isSameOrInside = (inner, outer) =>
  inner === outer || inner.startsWith(outer.endsWith(path.sep) ? outer : outer + path.sep);

/**
 * Why `out` must not be emptied, judged by where it is, or null when it is safe.
 * The folder is deleted and rebuilt, so it must never be, or contain, the file
 * system root, the current folder, the content folder or the assets folder.
 * `outDirContentsProblem` then checks what it holds. All paths absolute.
 * @param {string} out
 * @param {{ cwd: string, content: string, assets: string }} protectedDirs
 * @returns {string | null}
 */
export function outDirProblem(out, { cwd, content, assets }) {
  const refuse = (reason) => `Refusing to build into ${out}: ${reason}`;
  if (out === path.parse(out).root) return refuse('it is the root of the file system');
  if (isSameOrInside(cwd, out)) return refuse(`it is, or holds, the current folder (${cwd})`);
  if (isSameOrInside(content, out)) return refuse(`it is, or holds, the content folder (${content})`);
  if (isSameOrInside(assets, out) || isSameOrInside(out, assets)) {
    return refuse(`it overlaps the assets folder (${assets})`);
  }
  return null;
}

/**
 * Why the folder at `out` must not be emptied, judged by what it holds, or null when it
 * is safe: it does not exist yet, it is empty, or a previous build left its marker in it.
 * @param {string} out Absolute path.
 * @returns {Promise<string | null>}
 */
export async function outDirContentsProblem(out) {
  const refuse = (reason) => `Refusing to build into ${out}: ${reason}`;
  let entries;
  try {
    entries = await fs.readdir(out);
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    if (err.code === 'ENOTDIR') return refuse('it is a file, not a folder');
    throw err;
  }
  if (entries.length === 0 || entries.includes(BUILD_MARKER)) return null;
  return refuse(
    `it is not empty and has no ${BUILD_MARKER} file, so it is not a previous build output. ` +
      'The build empties its output folder, so choose a new or empty folder, or empty this one yourself.',
  );
}

/** An absolute path with symlinks resolved, also for a path that does not exist yet. */
async function realPath(target) {
  const resolved = path.resolve(target);
  try {
    return await fs.realpath(resolved);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
    const parent = path.dirname(resolved);
    return parent === resolved ? resolved : path.join(await realPath(parent), path.basename(resolved));
  }
}

/** Every image file the selected pages point at, as paths relative to the content folder. */
function referencedImages(site) {
  return new Set([
    ...site.journeys.flatMap((journey) => [journey.lead.src, ...bodyImageSources(journey.body)]),
    ...site.photoGroups.flatMap((group) => group.photos.map((photo) => photo.src)),
  ]);
}

/**
 * Build the site into `outDir`: `index.html`, one page per journey, the
 * `assets/` folder, every image the pages use and the `.site-build` marker.
 * The folder is emptied first, but only after the content has loaded and the
 * pages have rendered, so a content error leaves the previous build in place.
 * @param {{ contentDir?: string, outDir?: string, drafts?: boolean }} [options]
 * @returns {Promise<{ pages: string[] }>} The HTML files written, relative to `outDir`.
 * @throws {Error} When `outDir` must not be emptied (see `outDirProblem` and `outDirContentsProblem`).
 * @throws {import('./content.mjs').ContentError} When the content is invalid.
 */
export async function buildSite({ contentDir = 'content', outDir = 'dist', drafts = false } = {}) {
  const out = await realPath(outDir);
  const content = await realPath(contentDir);
  const problem =
    outDirProblem(out, { cwd: await realPath(process.cwd()), content, assets: await realPath(ASSETS_DIR) }) ??
    (await outDirContentsProblem(out));
  if (problem) throw new Error(problem);

  const site = selectContent(await loadContent(content), { drafts });
  const pages = [
    { file: 'index.html', html: renderHome(site) },
    ...site.journeys.map((journey) => ({ file: `journeys/${journey.slug}.html`, html: renderJourney(site, journey) })),
  ];

  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(out, { recursive: true });
  // Written first, so a build that fails part way can still be replaced by the next one.
  await fs.writeFile(path.join(out, BUILD_MARKER), 'Written by src/build.mjs, which empties this folder on every build.\n');
  await fs.cp(ASSETS_DIR, path.join(out, 'assets'), { recursive: true });
  for (const src of referencedImages(site)) {
    const target = path.join(out, src);
    if (!isSameOrInside(target, out)) throw new Error(`Image path leaves the output folder: ${src}`);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(content, src), target);
  }
  for (const { file, html } of pages) {
    await fs.mkdir(path.dirname(path.join(out, file)), { recursive: true });
    await fs.writeFile(path.join(out, file), html);
  }
  return { pages: pages.map((page) => page.file) };
}

async function main(args) {
  const { values } = parseArgs({
    args,
    options: {
      drafts: { type: 'boolean', default: false },
      out: { type: 'string', default: 'dist' },
      content: { type: 'string', default: 'content' },
    },
  });
  const { pages } = await buildSite({ contentDir: values.content, outDir: values.out, drafts: values.drafts });
  const noun = pages.length === 1 ? 'page' : 'pages';
  console.log(`Built ${pages.length} ${noun} to ${values.out} (drafts: ${values.drafts ? 'on' : 'off'})`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
