# Proposed entry for awesome-xiangqi

A draft for a pull request to
[lucaferranti/awesome-xiangqi](https://github.com/lucaferranti/awesome-xiangqi).
Nothing has been posted. The list's `contributing.md` asks for a pull request
that edits `README.md`, with a sentence on why.

## Where it goes

Under **Other useful tools**, after the last entry (Mistboard board editor).

It does not fit **Websites to play**: that table is for sites where you play
other people and watch live games, and Web Xiangqi has no online play. It is
not an engine either: it runs Pikafish, which the list already has under
**Engines**.

## The entry

Same shape as the other entries: a link, a dash, then a description in plain
sentences.

```markdown
- [Web Xiangqi](https://teozeng.dev/web-xiangqi/) - Free analysis board that runs Pikafish in the browser as WebAssembly, with no account. Several engine lines with win/draw/loss odds, game review with accuracy and key moments, puzzles from your own mistakes, classic endgames to play out against the engine, and import of PGN, XQF, DhtmlXQ, FEN and CCBridge CBR/CBL files. Menus in English, Chinese and Vietnamese; works offline after the first visit. [Source code](https://github.com/Sir-Teo/web-xiangqi).
```

Shorter, if the maintainer prefers one line like the `xiangqi-setup` entry:

```markdown
- [Web Xiangqi](https://teozeng.dev/web-xiangqi/) - Free in-browser analysis board running Pikafish as WebAssembly: multi-line analysis, game review, training on your own mistakes, and PGN/XQF/CBR import. No account needed.
```

## Pull request

**Title:** Add Web Xiangqi to Other useful tools

**Description:**

> This adds [Web Xiangqi](https://teozeng.dev/web-xiangqi/) to *Other useful
> tools*.
>
> It is a free analysis board that runs Pikafish in the browser (compiled to
> WebAssembly, so nothing is computed on a server and no account is needed).
> It covers what a player does after a game: several engine lines with
> win/draw/loss odds, a review with each side's accuracy and the key moments,
> puzzles built from your own reviewed mistakes, and eleven classic endgames to
> play out against the engine. It imports PGN, XQF (XQStudio), DhtmlXQ, FEN and
> CCBridge CBR/CBL files, and reads and writes WXF or Chinese notation. The
> menus are in English, Simplified and Traditional Chinese and Vietnamese, and
> it works offline after the first visit.
>
> I put it under *Other useful tools* rather than *Websites to play*, since
> there is no online play against other people.
>
> Disclosure: I built it. The source is at
> https://github.com/Sir-Teo/web-xiangqi.

## Before opening it

- Check each claim against the live site on the day: the entry describes only
  what was live before this milestone (engine, review, training, imports,
  languages, offline), not the newer PNG export, file opening or the language
  pages.
- The *Source code* link and the last line of the description assume the
  repository is public; drop both if it is not.
- Keep the disclosure line: lists like this one expect authors to say so.
