# WanderFire website and feed

The game's website and its public Mail, served by GitHub Pages from `main`.
Plain files, no build: a push to `main` is live after a minute or two.

| Address | What it is |
| :--- | :--- |
| [/](https://guppywasshot.github.io/caravan-vantar-feed/) | The game's page. Live Mail shows as news. |
| [/support/](https://guppywasshot.github.io/caravan-vantar-feed/support/) | Questions, deleting data, contact |
| [/privacy/](https://guppywasshot.github.io/caravan-vantar-feed/privacy/) | Privacy policy, for Google Play |
| [/terms/](https://guppywasshot.github.io/caravan-vantar-feed/terms/) | Terms of use |
| [/admin/](https://guppywasshot.github.io/caravan-vantar-feed/admin/) | Mail desk: write, schedule, edit and remove Mail |
| [`mail/v1.json`](mail/v1.json) | What the game reads |

Everything on the site is public, scheduled Mail included, even while this
repository is private. Anyone can open the Mail desk, but sending needs a GitHub
token with write access to this repository. Every change is a commit, so a
mistake can be undone from the file's history.

## Changing the pages

- The privacy policy must match the game. Change it, and its date, **before**
  the game gains a sign-in, online saves, ads, analytics or a new permission.
- The contact address is on the support, privacy and terms pages.
- `404.html` uses full paths (`/caravan-vantar-feed/`); change them if the site
  moves to its own domain. `og:image` holds the full address on every page.
- The art and screenshots in `img/` come from the game. The heading font is Thin
  Sans (CC0, `fonts/thin-sans-license.txt`).
- No page loads anything from another site, and each page's
  Content-Security-Policy enforces it. The Mail desk also calls GitHub's API.
