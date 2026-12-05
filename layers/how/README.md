# layers/how

The public explainer pages: `/how` and one page under it for each kind of mantel and each thing
they share (the post, who can read what, keys, joining). Words and drawings only: no server
code, no data, and no import from the layers it describes.

A page is scenes (`HowScene`), each a diagram built from the kit in
`layers/how/app/components/How/` and the drawings in `layers/post/app/components/Art/`, moved by
the `play-*` scroll utilities in `main.css` (DESIGN.md › Diagrams). The index, the "next" link
and the landing page read each page's title from its own `publicPage` (`useHowPages`).

Every sentence on these pages restates a product rule: a change to a rule changes its page in
the same pull request.
