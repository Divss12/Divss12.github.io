# Divss12.github.io

Personal portfolio site. Plain HTML and one stylesheet, no build step.

## Where things are

- `index.html`: placeholder "under construction" page for now
- `full.html`: the full home page (projects, write-ups, education, skills, interests, contact)
- `writing/<name>/index.html`: one folder per write-up
- `writing/_template.html`: copy this to start a new write-up
- `embeddings/`: sentence embedding explorer. Runs a small model in the browser; the library loads from jsDelivr and the model from Hugging Face
- `assets/css/site.css`: the only stylesheet. The **design knobs** block at the top sets every colour, font, corner and width on the site
- Older playable projects (`mazegenerator/`, `gameoflife/`, `fantasychess/`, `tictactoe/`, `spaceshooter/`) and old blog posts (`BlogAIDND/`, `BlogMDP/`, `BlogInternship/`) are kept at their old addresses so existing links still work

## Adding things

- **A project:** copy one `<li>` in the matching list on the home page.
- **A write-up:** copy `writing/_template.html` to `writing/<name>/index.html`, fill it in, then add a line to the Write-ups list and, if it's a highlight, a card in Projects.

## Restyling

Everything visual is in `assets/css/site.css`. Start with the design knobs; the rest of the file is grouped by base, layout, home, posts and interactive pieces.

The previous version of the site is on the `old-site` branch.
