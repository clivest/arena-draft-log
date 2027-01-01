# Arena draft log

Log your Magic: The Gathering Arena drafts from your phone. Add a screenshot of your deck and one of the event page, check what was read, and save. You get your win rate by colours, set and format.

It exists because Arena on phones has no Detailed Logs option, so log-based trackers can't see games played there.

## Use it

The app is the `docs` folder: a static page with no server and no build step. To host your own copy on GitHub Pages, open **Settings > Pages** and set **Source** to **GitHub Actions**. On an iPhone, open the page in Safari and use **Share > Add to Home Screen**.

Take screenshots with the phone sideways and don't crop them. Always check the form before saving.

## What it does

- Reads the set, format, wins, losses, card names and card counts from screenshots.
- Lets you add wins and losses to a draft in progress.
- Copies a deck in Arena's import format, or the whole log as a spreadsheet.
- Saves and restores backups as JSON.

## Your data

- Screenshots are read on your phone with [Tesseract.js](https://github.com/naptha/tesseract.js), which is bundled here. They aren't uploaded.
- Drafts are kept in your browser. Browsers can clear saved data, so save a backup now and then.
- The page downloads card and set names from [Scryfall](https://scryfall.com/docs/api) to fix misread names, and its typeface from Google Fonts. It works without either.

If the page is published as a Claude artifact instead, Claude reads the screenshots and the drafts are saved with the artifact.

## Limits

- Screenshot reading has only been tested on a 2532 x 1170 iPhone. Other phones lay Arena out differently, so some cards may be missed. Tablets are unlikely to work.
- If a deck needs scrolling, add a screenshot of each part.
- It doesn't send anything to 17Lands, which doesn't accept results entered by hand.

## Tests

```
node --test test/core.test.mjs
pip install -r test/requirements.txt
python3 test/screens.py
```

The first checks the logic. The second needs Chrome: it opens the app at phone size, reads the two real screenshots in `test/fixtures`, and compares every field and card with `expected.json`. It also checks saving, undo, backup and restore.

To try your own, run `python3 test/screens.py deck.png event.png expected.json`.

## Deployment

Every push and pull request runs both tests. When they pass on `main`, the `docs` folder is deployed to GitHub Pages. Screenshots of the app from each run are attached to it, which helps when a test fails.

## Notices

This is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. Not approved or endorsed by Wizards. Not connected to 17Lands. The screenshots in `test/fixtures` show Magic: The Gathering Arena, and the game and its art belong to Wizards of the Coast. The files in `docs/vendor` are from Tesseract.js and Tesseract, under the Apache 2.0 licence.
