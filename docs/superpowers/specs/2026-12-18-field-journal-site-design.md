# Field-journal personal site: design

Date: 2026-12-18. Owner: Ankit Raj.

## Why

Two jobs, in order:

1. **An author homepage that OpenReview moderators accept.** OpenReview counts a homepage as valid when it
   shows the person's name, affiliation and the email they registered with. The owner is registering with
   their Scam AI email for a co-authored workshop paper, so the site must show `Ankit Raj`, `Scam AI` and
   that email on the first screen, in static HTML.
2. **A personal site the owner keeps adding to**: engineering work, trip write-ups and photographs.

## The brief (verbatim from the owner)

> Design direction: "engineer's field journal", inspired by the Mono blog theme by KUSA Projects. Take the
> spirit; do not clone it.
>
> Who I am: software engineer by trade, adventurer and traveler by nature, and I love art and photography.
>
> Look
> - Gallery-white background, near-black text, mid-grey secondary text, one red accent used only for the
>   active/current state.
> - One monospace family for headings, nav, labels and captions (e.g. IBM Plex Mono or JetBrains Mono),
>   light weight, uppercase, wide letter-spacing. A plain sans-serif only for long body text.
> - Labels wrapped in square brackets: [ WORK ] [ JOURNEYS ] [ PHOTOS ] [ ABOUT ].
> - Hairline and dashed rules instead of boxes; no shadows, gradients or rounded cards.
> - Numbered sections (01, 02, ...) with a tick-mark progress indicator.
>
> Layout
> - Desktop: horizontal scroll between sections. Mobile: normal vertical scroll.
> - Photos are the hero: tall, staggered at different heights like a contact sheet, each with a one-line
>   mono caption (place, date, coordinates).
> - Sections: 01 intro (name + one-line tagline), 02 selected engineering work, 03 journeys (trip
>   write-ups), 04 photographs (grid grouped by place), 05 about and contact.
> - Trip/article page: bracketed tags, large uppercase mono title, [ date ] [ read time ], full-width lead
>   photo.
>
> Feel: precise, quiet, lots of white space; photography supplies the colour.
> Must: responsive, keyboard-accessible horizontal scroll, respects prefers-reduced-motion, lazy-loaded
> images.

## Goals

- Every element of the brief above.
- Name, affiliation and email visible on the first screen of the home page without JavaScript.
- Adding a photo or a trip means editing one JSON file and dropping in files. No HTML editing for photos.
- Free hosting that does not depend on the employer: GitHub Pages under the personal GitHub account.

## Non-goals

- A CMS, comments, newsletter, search, analytics, dark mode.
- Any third-party JavaScript. Fonts from Google Fonts are the only outside request.

## Anti-goals (failure even if it works)

- **Invented content.** No made-up trips, photos, captions, coordinates, job titles or project claims on
  the public site. Sample content exists only to show the layout, is marked as such, and never reaches a
  public build.
- A homepage a moderator has to scroll sideways to find the email on.
- Listing the co-authored paper that is under review (it may be double-blind).

## Approaches considered

| Approach | Trade-off | Verdict |
|---|---|---|
| Hand-written static HTML pages | No tooling, but every photo means editing markup, and sample content would have to be deleted by hand before going public | Rejected |
| **Zero-dependency Node build from a JSON content file** | One small build script to maintain; content stays in data; drafts can be filtered out of the public build automatically | **Chosen** |
| A static-site generator (Eleventy, Astro, Hugo) | Mature, but adds dependencies and a framework to learn for a site of two page types | Rejected |
| Client-side rendering from JSON | Simplest pipeline, but the name and email would not be in the HTML a moderator or crawler fetches | Rejected |

## Decisions (the builder's calls, made here)

- **Stack:** Node ≥ 20, ES modules, no npm dependencies at all. Tests use `node:test`.
- **Content:** `content/site.json` plus `content/journeys/<slug>.html` bodies and image files under
  `content/`. Any item with `"draft": true` appears only in the preview build (`--drafts`) and carries a
  visible `[ DRAFT ]` label there.
- **Empty sections are left out** of a build, and the remaining sections are numbered 01, 02, ... in order.
  Today's public build therefore has 01 intro, 02 work, 03 about; journeys and photographs appear when the
  first real one is added.
- **Real content today:** name; tagline from the owner's own words; "Software engineer, Scam AI"; the Scam AI
  email; ORCID, LinkedIn and GitHub links; five engineering projects taken from the owner's public GitHub READMEs.
- **Single light theme**, by choice: the brief fixes a gallery-white page.
- **Fonts:** IBM Plex Mono (weights 300, 400) for all display text, labels, nav and captions; IBM Plex Sans
  (400) for running text.
- **Horizontal mode** applies at viewport width ≥ 960px. Below that the page scrolls vertically.
- **Lead photo exception:** every image is lazy-loaded except a journey's lead photo, which is the first
  thing on its page and loads eagerly.
- **URLs are relative** everywhere so the same build works at a domain root, under a project path, from a
  local server, and as a claude.ai preview.
- **Hosting:** GitHub Actions builds and deploys `dist/` to GitHub Pages. Pushing and enabling Pages need
  the owner's go-ahead and are not part of the build plan.

## Left to the builder

Exact spacing, the stagger pattern of the contact sheet, column widths in horizontal mode, and how many
minor ticks sit between section ticks, within the constraints in the plan.

## Changes after launch (the owner's decisions)

These replace the matching lines above; the rest of this document stands as the record of the first build.

- **2026-12-19, research first.** The section after the intro lists the owner's papers (title, authors, date,
  topic, link). The work section describes work at Scam AI, in one plain line per entry, with no customer
  names. The GitHub projects are gone.
- **2026-12-19, what the owner does, never how much.** Nothing on the page counts or numbers its contents:
  no paper or entry totals, no numbered papers, no frame counts per place. Section numbers (01, 02, ...)
  stay; they name the sections.
- **2026-12-19, the page scrolls down at every size.** The owner dropped the sideways scroll on desktop.
  From 960px wide the masthead stays in view, labels hang in a column of their own beside the titles and
  text, and the tick scale runs down the right edge with one major tick per section. Scrolling is the
  browser's own, so the keyboard and wheel handling, the scroll hint and the intro's contents list (which
  repeated the masthead) are gone.
- **2026-12-19, after a design review** (see `2026-12-19-design-review.md`): brackets only on the masthead,
  section names and draft markers; visible links on papers; work titles are their links; About repeats only
  the email; labels a step larger.
- **2026-12-19, portfolio refresh** (from the owner's brief `CLAUDE_CODE_TASK.md` and audit, kept outside the
  repo): sections now run 00 Intro, 01 Work, 02 Research, 03 About, then Journeys and Photos, then Contact.
  The intro carries a professional headline above the personal tagline and a row of profile links. Work
  entries say the problem, then what the owner does on it, in two or three sentences with no customer names
  or metrics. Research opens with a short statement, then three or four selected papers with summary, PDF
  and BibTeX, then every paper grouped by topic. Each paper shows its status: `ARXIV PREPRINT` unless a
  checked `status` says otherwise. Contact is its own section at the end; About keeps the prose and education.
