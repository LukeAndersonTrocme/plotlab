# Processes wiki: credit for bosny (short design)

Approved by Luke 2026-12-06.

**Intent.** bosny (the public name, always lowercase) agreed to publish the wiki on one
condition: visible credit for starting it. The wiki is built on his research collection and his
own notes. Public text must say "bosny", never the old private name.

**Goals.**
- A credit line on the wiki home page and on the manual's wiki link: "Started by bosny", linked to
  <https://www.bosnyart.com>, with his Instagram (<https://www.instagram.com/bosny.jpg/>) beside it.
  Say the explanations were drafted with Claude and edited by Luke.
- A footer on every wiki page: "Processes wiki · started by bosny".
- Replace the old private name with "bosny" in all public text: wiki pages, `_template.md`, README, editing guide,
  the build script's draft notes, and the step `help.md` files (then regenerate `help.generated.ts`).
  Lowercase even at the start of a sentence.
- The build warns when a published wiki page contains the old name.

**Non-goals.** No licence change: the wiki stays "all rights reserved" until the licence meeting
(see the vault note `licence-options.md`). Edit and sign-off buttons and app linking are separate
pieces of work.

**Approaches.** Only one sensible way: text edits plus a small build-script change. A per-page
byline in frontmatter was considered and dropped, because one site-wide footer gives the same
credit with nothing for bosny to maintain.

**Left to the builder.** Exact sentence wording around each rename; where the footer sits in the
page template.
