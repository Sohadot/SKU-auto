# SKU.autos

The site for [SKU.autos](https://sku.autos/), an independent digital asset owned and developed by Sohadot. It is offered as a name and conceptual identity, not as an operating company, product or service.

## What is here

- `docs/` is the complete published site: plain HTML and CSS, no build step, no external requests. Four pages: the landing page, `manifesto/`, `ontology/` and `framework/`. Only `framework/` has one small script, `assets/gate.js`, for the Gate illustration; without it the page shows the same cases as a table. In the Gate, every answer is derived from invented evidence; visitors cannot choose one.
- `design/social-card.html` is the source of the social sharing image. `design/review/` holds two screenshots of the landing page from its first release; later ones are not kept here.
- `tests/` holds the checks. `tests/*_copy.txt` hold the approved text of the manifesto, ontology and framework pages, and each page must match its file word for word. `tests/gate_copy.txt` holds the approved wording of the Gate itself.

## Publishing

GitHub Pages can serve the site as it is: deploy from the `main` branch, `/docs` folder. Pages settings, the custom domain and DNS are handled separately by the repository owner. No `CNAME` file is included, because GitHub adds one when the custom domain is set.

## Checks

```
python3 -m unittest discover tests     # static checks, standard library only
node tests/gate.js                     # the Gate's logic on its own, no browser
node tests/browser.js                  # rendered checks, needs Playwright with Chromium
node tests/browser.js ../review        # the same, and saves screenshots outside the repository
```

## The visual idea

Parallel bars stand side by side (identity), turn together through a measured bend (intelligence) and meet a wall with one opening (governed autonomy). One bar passes. That copper line then runs down the whole page as the same item, and copper is reserved for it and for the way to make contact.

| Color | Value | Use |
|---|---|---|
| Mineral ivory | `#F0EEE2` | Ground |
| Industrial green | `#204A36` | Structure and headings |
| Oxidized copper | `#B57543` | The line. Text uses the darker `#87491D` on ivory and the lighter `#E2AB7E` on green |
| Industrial sage | `#A1AD89` | Walls and secondary bars |

The typeface is [Archivo](https://github.com/Omnibus-Type/Archivo), subset and self-hosted under the SIL Open Font License (`docs/assets/fonts/OFL.txt`).

If the social image changes, give it a new file name (`-v2`) and update the metadata, because social platforms cache images by address.
