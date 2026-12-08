# Records

A small iPhone web app for looking up your medical checkup history. It reads an
Excel file of results, then lets you search any test, see its history charted
against the normal range, and view any checkup in full.

**Privacy:** the Excel file is read on the phone and the results are stored only in
the phone's browser storage. The website itself holds only the app's code, never
your data.

## Excel layout it expects

One sheet, one column per checkup:

- Column A: labels. Column B: normal range (`3.9 - 6.0`, `< 5.2`, `> 1.10`, `Reactive`, …).
- Rows labelled `Date` (required), `Age` and `Remarks` (optional; remarks show as notes on the charts).
- A row with a label but no range and no values starts a new section (e.g. `LIPID`).
- Values can be numbers, words (`Negative`), or capped (`> 1000`, `< 0.5`).

New tests, sections and checkup columns in the same layout are picked up automatically.

## On the iPhone

1. Open the site in Safari → Share → **Add to Home Screen**.
2. Open **Records** → **Import Excel file** → Browse → Dropbox → pick the file.

To update after a new checkup: add the column in Excel on your computer, let Dropbox
sync, then in the app tap ⚙ → **Import**. Importing replaces everything in the app.

## Hosting

Same as Lift: push this folder to a GitHub repo, turn on GitHub Pages, and add a
`CNAME` file with the subdomain you choose (plus the matching DNS record).

**Bump `VERSION` in `sw.js` on every code change**, or installed phones keep the old version.

## Development

No build step and no dependencies.

```sh
python3 -m http.server 8000      # then open http://localhost:8000
node --test tests/*.test.js      # tests (Node 18+)
python3 tests/make_fixture.py    # regenerate the synthetic test spreadsheet
node tests/make_icons.js         # regenerate the app icons
```

`*.xlsx` is git-ignored (except the synthetic `tests/fixture.xlsx`) so real records
never get committed.
