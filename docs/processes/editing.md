---
title: Editing this wiki
summary: How to fix a sentence, add a link, add a process or upload an image, step by step.
---

# Editing this wiki

This page is for bosny. You don't need to know any code. Every page of the wiki is a plain
text file on a website called GitHub. You change the text, press a button, and a few minutes
later the wiki shows your change.

Nothing you do can break the wiki for good. GitHub keeps every earlier version of every
page, so any mistake can be undone (see [If you make a mistake](#if-you-make-a-mistake)).

## The two buttons

Most pages have a bar of buttons at the top. Every page has **Suggest an edit**. Pages that
haven't been checked yet also have **bosny: mark as checked**. You don't need to edit anything
to use them.

**Suggest an edit.** Press it when you spot something wrong or missing. GitHub opens a small
form with the page already filled in. Type what should change (the new wording, a link, or
just a description of the problem), then press **Create** (on some GitHub screens it is called
**Submit new issue**). Luke then folds your
suggestion into the page. Suggestions are public: anyone can read them on GitHub, together
with your username.

<!-- SCREENSHOT: a wiki page with the "Suggest an edit" and "bosny: mark as checked" links in the top bar circled -->

**bosny: mark as checked.** Press it once you have read a page and you are happy with it. It
opens a form with the page filled in and a box for an optional note. Press **Create** (or **Submit new issue**). A few minutes later the page shows "Checked by bosny" with the date, the "hasn't
checked it yet" note goes away, and the home page counts one more checked page. Only your
account can do this. The stamp is public too. The button only shows on pages that haven't
been checked yet.

<!-- SCREENSHOT: the "Mark a wiki page as checked" form with the page filled in and the "Create" button visible -->

The sections below are for changing a page yourself, which you can still always do.

## Before you start

1. Make a free account at [github.com](https://github.com). Choose a username you like. You
   will see it next to your changes.
2. Tell Luke your username. He adds you to the project.
3. GitHub emails you an invitation. Open the email and click **View invitation**, then
   click **Accept invitation**. You only do this once.

<!-- SCREENSHOT: the GitHub invitation page with the "Accept invitation" button visible -->

You can now change pages directly. There is no review step: what you save goes live.

## Change a page

1. Open the wiki in your browser: [lukeandersontrocme.github.io/plotlab/processes/](https://lukeandersontrocme.github.io/plotlab/processes/).
2. Go to the page you want to change.
3. At the top of the page, click **Edit this page**. It opens GitHub's editor for that page
   straight away, with the text ready to change.
   (If you are already on GitHub looking at a file, click the pencil icon at the top right
   of the file instead.)

   If you are not signed in, or you are not yet added to the project, GitHub shows a
   sign-in page or a "fork" prompt instead. Don't go on. Tell Luke.

<!-- SCREENSHOT: a wiki page with the "Edit this page" link in the top bar circled -->
<!-- SCREENSHOT: the GitHub file view with the pencil icon at the top right circled -->

4. Change the text in the big box. It is plain text, so you won't see bold or headings
   as they will look. That's normal.
5. To check how it reads, click the **Preview** tab above the box. (It is a rough preview.
   The real wiki looks nicer.)
6. Click **Commit changes...** at the top right. (Saving takes two clicks: this one, then
   **Commit changes** in step 9.)
7. A small window opens. In **Commit message**, write a few words about what you changed,
   for example "Fix the stippling intro".
8. Choose **Commit directly to the main branch**.
9. Click **Commit changes**.

<!-- SCREENSHOT: the "Commit changes" window with the message filled in and "Commit directly to the main branch" selected -->

That's it. The wiki rebuilds by itself. Your change shows up on the site a few minutes later.
If you don't see it yet, wait a little and reload the page.

If GitHub shows **Propose changes** instead of **Commit changes**, or offers only "Create a
new branch", stop and tell Luke. It means your invitation isn't set up yet.

### What you will see in the text

- A line starting with `#` is a heading. Two (`##`) is a smaller heading. Leave them as
  they are, because the wiki looks for them.
- `**word**` makes **word** bold.
- `[words](https://example.com)` is a link. The words are what people see, the address is
  where it goes.
- The block at the very top, between two lines of `---`, is the frontmatter. See
  [The block at the top of a page](#the-block-at-the-top-of-a-page).

## Add an example link

Examples are always links. Never copy someone else's picture into the wiki.

Open the process page, find the `## Examples` heading, and add one line under the others:

```
- [Artist or account, short title](https://example.com/the-page): what you will see.
```

Keep the dash and the space at the start. Use the artist's name and a short title. After the
colon, say in one short sentence what a reader will see when they click.

## Add a new process

1. Decide which family it belongs to. The family is a folder, for example `tone-as-marks`
   or `motion-devices`. The home page lists them.
2. Open the file [`_template.md`](https://github.com/LukeAndersonTrocme/plotlab/blob/main/docs/processes/_template.md)
   on GitHub and click the **Copy raw file** button (two squares) at the top right of the
   file. Now you have the template ready to paste.
3. Go to the family's folder on GitHub: open
   [github.com/LukeAndersonTrocme/plotlab](https://github.com/LukeAndersonTrocme/plotlab),
   then click `docs`, then `processes`, then the family folder.
4. Click the **Add file** drop-down menu, then **Create new file**.

<!-- SCREENSHOT: a family folder on GitHub with the "Add file" menu open and "Create new file" highlighted -->

5. In the name box, type the file name: lowercase letters, dashes between words, and `.md`
   at the end. For example `risograph.md`. Don't use spaces or capital letters.
6. Click in the big box and paste the template (Cmd+V on a Mac, Ctrl+V on Windows).
7. Fill it in. Change the `title`, `summary` and the rest of the top block. Write the
   sections. Delete the `<!-- ... -->` comment parts when you are done with them. Also delete the
   `# ...` hints after some lines in the top block (for example after `family:`).
   Delete `draft: true`, because that note says Claude drafted the page, and you wrote it.
   Delete a section you have nothing for, except `## Examples` and `## Software, code and papers`
   if you have links to put in them.
8. Click **Commit changes...**, write a message such as "Add risograph", choose
   **Commit directly to the main branch**, and click **Commit changes**.

The new page is added to its family's list automatically. You don't have to edit any list.

One rule:

- The file name must not match another page's name, even one in a different family. If it
  does, both pages still appear, but links in `related` go to whichever one the wiki finds
  first, so some may point to the wrong page. Luke sees a warning about it. Pick a more specific name instead.

## Upload an image

Only upload images you made yourself. Never upload other people's pictures, such as
Instagram posts, figures from papers or artworks. For those, add a link instead.

1. On GitHub, go to the `docs/processes/img` folder.
2. Click the **Add file** drop-down menu, then **Upload files**.
3. Drag your picture in, or click **choose your files**. Use a small PNG or SVG. Name it
   with the process first, for example `risograph-test-print.png`.
4. Write a commit message, choose **Commit directly to the main branch**, and click
   **Commit changes**.

<!-- SCREENSHOT: the GitHub "Upload files" page for the img folder with a file dropped in -->

Then add the picture to a page. In the page text, write this on its own line:

```
![A short caption](../img/risograph-test-print.png)
```

The `../` is for pages inside a family folder. On a page at the top level, such as the home
page, write `img/risograph-test-print.png`.

## The block at the top of a page

Every page starts with a block between two lines of three dashes. Here is one:

```
---
title: Stippling
family: tone-as-marks
summary: Tone drawn with many dots.
related: [dithering, reaction-diffusion]
plotlab: stipple
artists: [dvdp]
draft: true
---
```

| Field | What it means |
|---|---|
| `title` | The name of the page. Needed. |
| `family` | The family folder it belongs to. You can leave it out if the file is already in that folder. |
| `summary` | One short sentence. It shows next to the title in the lists. |
| `related` | Other pages worth reading next, in square brackets, separated by commas. Use the page's file name without `.md`. |
| `plotlab` | The plotlab step that does this process. Leave the line out if there isn't one. Ask Luke if unsure. |
| `artists` | The artists to link, as ids from the [Artists](artists.md) page (the part in braces after the name). |
| `draft` | When it says `draft: true`, the page shows a note: "bosny hasn't checked it yet." |
| `checked` | The date you signed the page off, like `2026-12-12`. The page then shows "Checked by bosny" instead of the draft note. The **bosny: mark as checked** button sets it for you. |

### Marking a page as checked

The easy way is the **bosny: mark as checked** button at the top of the page (see
[The two buttons](#the-two-buttons)). You can also do it by hand: delete the line `draft: true`
and write `checked: 2026-12-12` (today's date) in its place. Delete the whole `draft` line. The note at the top then turns into the
"Checked by bosny" stamp. Leaving `draft: true` in means "bosny hasn't checked this yet".

### Keep these rules

- Keep the three dashes at the top and bottom of the block, with nothing before the first
  one.
- Use spaces, never the Tab key, to indent.
- If a summary has a colon followed by a space inside it, put the whole summary in quotes,
  for example `summary: "Two layers: one of lines, one of dots."` Otherwise the page still shows, but it loses its title in the lists. Its link to the family page still appears, and a draft note is kept if the block says `draft: true`.
- Don't write a handle with an at sign, such as `@someone`, in the top block. Write the
  name without the `@`. In the text of the page, a link to their profile is better.
- Don't write the "Related" box or the draft note yourself. The wiki makes them.

If the top block is wrong, the page still shows up, only without its title in the lists and without the links you put in `related`. Luke
sees a warning in the build log and can help.

## If you make a mistake

Don't worry. Tell Luke which page and roughly when. GitHub keeps every version, so he can
put the old text back in a minute. You can also look yourself: open the page on GitHub and
click **History** at the top right to see every earlier version.

If you start editing and change your mind, close the tab. Nothing is saved until you press
**Commit changes**.

## Questions

Ask Luke. If something on the GitHub screen doesn't match what's written here, GitHub
probably changed a button name. Tell Luke and he will update this page.
