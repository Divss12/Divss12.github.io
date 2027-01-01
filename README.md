# Divss12.github.io

Personal portfolio site. Plain HTML and CSS, no build step.

## Where things are

- `index.html`: the home page (projects, skills, education, contact)
- `assets/css/index.css`: styles for the home page. Colours and fonts are at the top
- `assets/js/cells.js`: the Game of Life background on the home page
- `assets/img/projects/`: one picture per project
- `full.html`, `assets/css/home.css`, `mockups/`: earlier versions and design previews, not linked from the site
- `writing/<name>/index.html`: one folder per write-up
- `writing/_template.html`: copy this to start a new write-up
- `embeddings/`: sentence embedding explorer. Runs a small model in the browser; the library loads from jsDelivr and the model from Hugging Face
- `assets/css/project.css`: extra styles for project pages that share the home page's look, such as `writing/recipe-generator/`. Load it after `index.css`
- `writing/recipe-generator/`: the language model project. `search.js` runs the live recipe search from the files in `index/`; to rebuild those, run `python3 build-index.py <folder with train.csv, dev.csv and test.csv>` there
- `tictactoe/`: tic-tac-toe with other boards, up to five players, online rooms and a computer player. `tictactoe.js` has the rules, `ai.js` the computer player, `boards.js` the boards, `game.js` the page and `online.js` the rooms, which use the copy of PeerJS in `fantasychess/`. In `tests/`, run `node --test tictactoe/tests/*.test.js` to check the rules and the computer player, `prove.js` to work out which boards are fair and `measure.js` for the other numbers on the page
- `writing/poker-bot/`: the poker hackathon write-up. `noise.js` runs the simulation in it, and `writing/poker-bot-blog-draft.md` is the draft it came from
- `assets/css/site.css`: styles for the write-ups. The **design knobs** block at the top sets their colours, fonts, corners and widths
- Older playable projects (`mazegenerator/`, `gameoflife/`, `fantasychess/`, `spaceshooter/`) and old blog posts (`BlogAIDND/`, `BlogMDP/`, `BlogInternship/`) are kept at their old addresses so existing links still work

## Adding things

- **A project:** copy one `<li class="project">` block in `index.html` and add its picture to `assets/img/projects/`. The order in the file is the "My favourites" order; `data-date` sets its place in "Newest first".
- **A write-up:** copy `writing/_template.html` to `writing/<name>/index.html`, fill it in, then link to it from its project card on the home page.

## Restyling

The home page is styled by `assets/css/index.css` and the write-ups by `assets/css/site.css`. Both start with their colours and fonts.

The previous version of the site is on the `old-site` branch.
