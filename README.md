# Arena draft log

Log your Magic: The Gathering Arena drafts from your phone. Add a screenshot of your deck and one of the event page, check what was read, and save. You get your win rate by colours, set and format.

It exists because Arena on phones has no Detailed Logs option, so log-based trackers can't see games played there.

## Use it

The app is the `docs` folder: a static page with no server and no build step. To host it on GitHub Pages, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/docs`. On an iPhone, open the page in Safari and use **Share > Add to Home Screen**.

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
python3 test/screens.py deck.png event.png expected.json
```

The second needs Playwright, Chrome and your own screenshots. `expected.json` looks like this:

```json
{"set": "Tarkir: Dragonstorm", "format": "Quick Draft", "wins": 4, "losses": 1, "colours": "WBR", "deck": [{"n": 8, "name": "Plains"}]}
```

## Notices

This is unofficial Fan Content permitted under the Wizards of the Coast Fan Content Policy. Not approved or endorsed by Wizards. Not connected to 17Lands. The files in `docs/vendor` are from Tesseract.js and Tesseract, under the Apache 2.0 licence.
