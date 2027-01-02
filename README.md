# WanderFire website and feed

The game's website and its public Mail, served by GitHub Pages from `main`.
Plain files, no build: a push to `main` is live after a minute or two.

| Address | What it is |
| :--- | :--- |
| [/](https://guppywasshot.github.io/wanderfire-feed/) | The game's page |
| [/support/](https://guppywasshot.github.io/wanderfire-feed/support/) | Questions, deleting data, contact |
| [/privacy/](https://guppywasshot.github.io/wanderfire-feed/privacy/) | Privacy policy, for Google Play |
| [/terms/](https://guppywasshot.github.io/wanderfire-feed/terms/) | Terms of use |
| [/admin/](https://guppywasshot.github.io/wanderfire-feed/admin/) | Mail desk: write, schedule, edit and remove Mail |
| [`mail/v1.json`](mail/v1.json) | What the game reads |

Everything on the site is public, scheduled Mail included, even while this
repository is private. Anyone can open the Mail desk, but sending needs a GitHub
token with write access to this repository. Every change is a commit, so a
mistake can be undone from the file's history.

## Changing the pages

- The privacy policy must match the game. Change it, and its date, **before**
  the game gains a sign-in, online saves, ads, analytics or a new permission.
- The contact address is on the support, privacy and terms pages.
- `404.html` uses full paths (`/wanderfire-feed/`); change them if the site
  moves to its own domain. `og:image` holds the full address on every page.
- `scene.js` is the one scene behind the game's page: the road in the morning, the fight at
  dusk, the Camp at night, chosen by how far the page is scrolled (`follow()`). The other
  pages have an empty strip of it (`.stage.quiet`). The coloured parts slide over it.
- The scene stays smooth because every layer and every character is its own small canvas,
  one pixel per art pixel, that is only moved by `transform`. Keep it that way: one large
  canvas drawn on every frame brought a slow phone down to 18 frames a second.
- In the fight each Wanderer takes a turn with a Skill (`SKILLS`, `SKILL_EVERY` in
  `scene.js`). The Cards are text and styles; their words come from the game.
- Pictures drawn in pixels take their size from `fit()` in `scene.js`, so that one of
  their pixels is always a whole number of screen pixels.
- `img/scene/` holds the game's sprite sheets, `img/skills/` its Skill icons,
  `img/screens/` whole phone screens. They
  come from the game. The heading font is Thin
  Sans (CC0, `fonts/thin-sans-license.txt`).
- No page loads anything from another site, and each page's
  Content-Security-Policy enforces it. The Mail desk also calls GitHub's API.
