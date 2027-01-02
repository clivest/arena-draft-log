<img src="public/logo.svg" width="120" alt="A magpie holding a yellow card">

# Magpick

**Open it: https://clivest.github.io/magpick/**

Log your Magic: The Gathering Arena drafts from your phone. Add a screenshot of your deck and one of the event page, check what was read, and save. You get your win rate by colour, deck, set and format, and a ranking of the cards you play.

It exists because Arena on phones has no Detailed Logs option, so log-based trackers can't see games played there.

## Use it

The app is a static page with no server. `npm run build` puts the finished site in `dist`. To host your own copy on GitHub Pages, open **Settings > Pages** and set **Source** to **GitHub Actions**. On an iPhone, open the page in Safari and use **Share > Add to Home Screen**.

Take screenshots with the phone sideways and don't crop them. Always check the form before saving.

## What it does

- Reads the set, format, wins, losses, card names and card counts from screenshots.
- Spots when a screenshot belongs to a draft you already saved, and offers to update that draft.
- Shows your progress: win rate over your last five drafts, a chart of how it has moved, 7-win runs and average wins.
- Takes screenshots from your photos or pasted from the clipboard. iPhones don't let web apps appear in the share menu.
- Shows your win rate for each colour, colour combination, set and format, for one set or all of them.
- Ranks the cards in your decks by how those decks did. It can't see games, so it doesn't know whether you drew a card. Cards with few games are pulled towards your average.
- Lets you add wins and losses to a draft in progress.
- Copies a deck in Arena's import format, or the whole log as a spreadsheet.
- Saves and restores backups as JSON. Restoring never replaces a draft you've changed since.
- Optionally keeps the log in your own Google Drive, and merges changes from more than one phone.

## Your data

- Screenshots are read on your phone with [Tesseract.js](https://github.com/naptha/tesseract.js), which is served from the same site. They aren't uploaded.
- Drafts are kept in your browser. Browsers can clear saved data, so save a backup now and then.
- The page downloads card and set names from [Scryfall](https://scryfall.com/docs/api) to fix misread names, and its typeface from Google Fonts. It works without either.
- Google Drive is only used if you connect it. Your browser talks to Google directly.

## Google Drive

Drafts are always saved on the phone first, then synced to one file in your Drive, `Magpick draft log.json`. The app asks for Google's `drive.file` permission, which covers only files it created. There's no server, so Google's sign-in lasts about an hour; after that, tap **Sync now** to send new changes.

The option is hidden until `src/config.js` has a Google client ID. To make one for your own copy:

1. In the [Google Cloud console](https://console.cloud.google.com), create a project and turn on the **Google Drive API**.
2. Under **Google Auth Platform**, fill in the app name and email, choose **External**, and publish the app so that it's **In production**. The privacy page is `public/privacy.html`.
3. Under **Clients**, create a **Web application** client. Add your site as an authorised JavaScript origin, such as `https://you.github.io`, and the full address of the app as an authorised redirect URI, such as `https://you.github.io/magpick/`, including the last slash.
4. Put the client ID in `src/config.js`. It isn't secret. You don't need the client secret, so don't put it anywhere in this repo.

## Limits

- Screenshot reading has only been tested on a 2532 x 1170 iPhone. Other phones lay Arena out differently, so some cards may be missed. Tablets are unlikely to work.
- If a deck needs scrolling, add a screenshot of each part.
- It doesn't send anything to 17Lands, which doesn't accept results entered by hand.

## The code

There's no framework and no bundler. The browser loads the files in `src` as they are.

| Where | What |
|---|---|
| `public/` | Icons, the logo, the privacy page and the manifest. Copied to the site unchanged. |
| `src/index.html`, `src/style.css` | The page. |
| `src/main.js` | Starts everything. |
| `src/state.js` | What the screens share. They redraw when it changes. |
| `src/core/` | Calculations on drafts, decks and win rates. No page, no network. |
| `src/reader/` | Turns screenshots into a record and a deck. |
| `src/services/` | Saving, syncing with Google Drive, and card names from Scryfall. |
| `src/ui/` | One file for each part of the screen. |
| `scripts/build.mjs` | Puts the finished site in `dist`. |

## Tests

```
npm ci
pip install -r test/requirements.txt

npm run check     # style and likely mistakes
npm test          # the calculations
npm run build     # puts the finished site in dist
pytest            # the built site, in a phone-sized Chrome
```

`npm run fix` and `ruff format .` tidy the style. Build again after changing anything in `src` or `public`, because the browser tests open `dist`.

The browser tests read the two real screenshots in `test/fixtures` and compare every field and card with `expected.json`. To try your own, put `deck.png`, `event.png` and `expected.json` in a folder and run `FIXTURES=that-folder pytest test/browser/test_screenshots.py`. Google is replaced by a stand-in, so nothing leaves your computer.

## Deployment

Every push and pull request builds the site and runs all the tests on it. When they pass on `main`, that same build is deployed to GitHub Pages. Screenshots of the app from each run are attached to it, which helps when a test fails.

## Licence

The code is under the [MIT licence](LICENSE). That doesn't cover the Magpick name and logo, the screenshots in `test/fixtures`, or the packages installed from npm, which have their own licences.

## Notices

Magpick is unofficial Fan Content permitted under the Fan Content Policy. Not approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast. ©Wizards of the Coast LLC.

Not connected to 17Lands. The Magpick name, logo and look are original to this project. The screenshots in `test/fixtures` show Magic: The Gathering Arena, and the game and its art belong to Wizards of the Coast. The screenshot reader is Tesseract.js and Tesseract, under the Apache 2.0 licence. Its licence files are published with the app in `vendor`.
