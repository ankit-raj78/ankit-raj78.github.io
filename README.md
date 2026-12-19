# Personal site

A static site with no dependencies. `content/site.json` and the files beside it are turned into plain HTML in `dist/` by `src/build.mjs`. It needs Node 22 or newer.

The home page runs 00 Intro, 01 Work, 02 Research, 03 About, then Journeys and Photos when they have published content, then Contact. A section with nothing to show is left out and the numbers close up.

## Preview locally

```sh
npm run preview
```

Then open http://localhost:4173. This builds with drafts switched on, so the sample journeys and photos show, then serves `dist/`. Stop it with Ctrl+C. Run it again after each edit to `content/`.

## Add a paper

Papers go in the `research` list in `content/site.json`, in any order; the site shows them newest first. Copy the title, authors and date from the paper's arXiv page:

```json
{
  "title": "Can Loan Processors and Underwriters Spot AI-Edited Statements? An Empirical Study",
  "authors": ["Simiao Ren", "Xingyu Shen", "Tommy Duong", "Ankit Raj"],
  "date": "2026-10-22",
  "topic": "Document Forgery",
  "url": "https://arxiv.org/abs/2610.30758"
}
```

- `authors` must include your name exactly as it is in `person.name`; the build stops otherwise. Your name is shown in bold.
- `date` is the day the paper first appeared, as `YYYY-MM-DD`.
- `topic` is any short phrase; the current papers use the topics on scam.ai/research. Every topic must belong to one of the `researchGroups` (below), or the build stops.
- An arXiv `url` shows as the link `ARXIV 2610.30758 ↗`; any other link shows as `PAPER ↗`. The title links to the paper too.
- A paper on arXiv is labelled `ARXIV PREPRINT`. Add `"status"` only once the venue confirms it: one of `"Preprint"`, `"Under review"`, `"Accepted"` or `"Published"`. Anything else stops the build. A paper with neither an arXiv link nor a status shows no status.
- `"featured": true` puts a paper in Selected papers at the top of Research, with its PDF and BibTeX links when it is on arXiv. A featured paper needs a one-line `"summary"`. Keep three or four featured; they still appear in the full list.

Two fields frame the research section:

- `researchIntro`: two or three sentences on what the papers are about, shown first.
- `researchGroups`: the topic groups of the full list, in order, such as `{ "label": "Documents", "topics": ["Document Forgery"] }`. Each topic belongs to exactly one group. A group whose papers are all drafts is left out of the public site.

## Intro, Work, About and Contact

- `person.headline` is the professional line under the name; `person.tagline` the personal line after it. The intro also shows the role, the email and the `links` as one row of profiles.
- Each `work` entry has `title`, `stack` (a short label for the kind of work), `summary` and `url`; the title is the link. Keep the summary to two or three sentences: the problem, then what you do on it. Add a `year` only where it says something, such as a finished project.
- `about` is a few short paragraphs. The `facts` list adds rows under them, for example `{ "label": "Education", "text": "Duke University · MS · 2024–2026" }`.
- Contact, at the end, lists the email and every entry in `links`.

## Add photos

1. Before dropping files in, export or resize each photo to about 2400px on its long edge, and keep each file under about 1 MB. Exporting from Photos or Lightroom also turns the pixels upright, so the width and height you read in step 3 are the ones the page shows. On macOS you can instead resize a copy with `sips -Z 2400 -s formatOptions 80 <file>`, which changes the file in place. sips keeps the camera's rotation flag rather than turning the pixels, so for a photo taken in portrait it can report the width as the larger number. In `site.json` a portrait photo's `height` is the larger number, so swap the two there if needed.
2. Drop the image files in `content/photos/`.
3. Read each file's size in pixels (macOS):

   ```sh
   sips -g pixelWidth -g pixelHeight content/photos/IMG_0042.jpg
   ```

4. In `content/site.json`, add an entry to a place in `photoGroups`, or add a new place:

   ```json
   {
     "place": "Annapurna Base Camp",
     "photos": [
       {
         "src": "photos/IMG_0042.jpg",
         "alt": "A line of trekkers on a ridge at first light",
         "width": 4000,
         "height": 3000,
         "date": "2026-03",
         "coords": "28.5300° N, 83.8700° E"
       }
     ]
   }
   ```

`src` is relative to `content/` and must stay inside it. `alt` describes the photo for people who cannot see it. `date` is `YYYY-MM`. Every photo in a place needs all six fields. File names may contain spaces and punctuation, but the letter case in `site.json` must match the file name exactly: the deploy runs on Linux, which is case-sensitive, so `IMG_0042.JPG` and `IMG_0042.jpg` are different files there even though macOS treats them as one.

## Write a journey

1. Add an entry to `journeys` in `content/site.json`:

   ```json
   {
     "slug": "annapurna-circuit",
     "title": "Twelve days around the Annapurna",
     "date": "2026-03-14",
     "tags": ["trek", "himalaya"],
     "excerpt": "One or two sentences for the card on the home page.",
     "lead": {
       "src": "photos/IMG_0042.jpg",
       "alt": "A line of trekkers on a ridge at first light",
       "width": 4000,
       "height": 3000
     }
   }
   ```

   A landscape lead photo works best: the lead is shown full width and cropped to fit.

2. Write the text as plain HTML in `content/journeys/annapurna-circuit.html`, named after the slug. The body can use paragraphs (`<p>`), headings (`<h2>`, `<h3>`), lists (`<ul>`, `<ol>`), quotations (`<blockquote>`) and pictures (`<figure>` with `<img>` and `<figcaption>`). To add a picture, give the image `src` (relative to `content/`), `alt`, `width` and `height`:

   ```html
   <p>The first morning began before light.</p>
   <figure>
     <img src="photos/IMG_0050.jpg" alt="Prayer flags above the first pass" width="3000" height="2000">
     <figcaption>Thorong La · 2026.03 · 28.7940° N, 84.1200° E</figcaption>
   </figure>
   ```

The page address is `journeys/<slug>.html`. The reading time is worked out from the text, and journeys are listed newest first by `date`. A journey with a missing file, missing `alt` or bad date stops the build with a message that names the field.

## Drafts

Add `"draft": true` to any paper, work item, journey, place or single photo in a place to keep it off the public site. A journey's lead photo cannot be a draft on its own; mark the journey instead. A normal build (`npm run build`) leaves drafts out, files included. A drafts build (`npm run build:drafts`, and `npm run preview`) shows them, each marked `[ DRAFT ]`.

Drafts are hidden from the website, not from the repository. The repository is public, so anything committed, drafts included, can be read on GitHub.

The sample journeys and places that ship with the site are drafts. Once real ones exist, delete the sample entries from `content/site.json`, then delete `content/journeys/sample-journey-one.html`, `content/journeys/sample-journey-two.html` and the `content/samples/` folder. To publish a draft of your own, delete its `"draft": true` line.

## Publish

Push to `main`. The workflow in `.github/workflows/pages.yml` runs the tests, builds the public site and deploys it to GitHub Pages. Pages must be set to deploy from GitHub Actions: in the repository, open Settings, then Pages, and set Source to GitHub Actions. This is a one-time setting.

## Tests

```sh
npm test
```

This runs every test in `tests/`, including a build of the real content and a link check over the built pages.
