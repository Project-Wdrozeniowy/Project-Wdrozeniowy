# Accessibility verification of the core journeys (PWDRZ-163)

Base revision: `696a133` (`develop`) plus the PWDRZ-163 changes. Target: WCAG 2.2 AA as an
engineering target. This is a scoped check of five journeys, not a claim of WCAG or legal compliance.

It supersedes the findings of [audit-sprint8.md](audit-sprint8.md), which were read from older code.

## What was tested

- **Routes:** `/login`, `/forum` (feed and the create-post dialog), `/forum/:slug`, `/dashboard`;
  the feed and the dashboard both as a guest and signed in.
- **Sizes and themes:** 1280 px light and dark, 390 px light, 320 px light and dark.
- **Tools:** headless Chromium driven by Playwright on macOS against the local stack, with axe-core 4
  (WCAG 2.0 to 2.2 A and AA rules, and best practices), keyboard walks and accessibility-tree reads.
- **Assistive technology:** **none yet.** The VoiceOver run below is still to be done.
- **Not tested:** 200 % zoom, forced colours, reduced motion, Firefox, Safari, real touch devices.
  axe looks at a page as loaded: dialogs, errors and opened tables had keyboard and tree checks only.

## Found and fixed

| Barrier                                                                     | WCAG 2.2      |
| --------------------------------------------------------------------------- | ------------- |
| Every route was titled "Orbita"                                             | 2.4.2         |
| Sign-in and sign-up had no `main` landmark                                  | 1.3.1         |
| No way past the header by keyboard                                          | 2.4.1         |
| A failed sign-in was not announced                                          | 4.1.3         |
| The tag field showed no focus                                               | 2.4.7         |
| Links in post text were told apart by colour only                           | 1.4.1         |
| Low contrast: field errors, Gaming chip, dark category chips, top-post meta | 1.4.3         |
| Low contrast in the dark theme: chart colours and legend text               | 1.4.3, 1.4.11 |
| Names of the category bar links did not start with their visible words      | 2.5.3         |

No horizontal overflow was measured at any tested size. Activity, category and comparison values are
in tables with a caption and header cells; the activity table lists UTC dates.

## Remaining

- A heading written by an author can skip a level under the post title (axe `heading-order`).
- The unavailable Save button on a feed card explains itself only in its `title`.
- The chart of the author's post analytics was not opened or measured.

## VoiceOver run (to be filled in)

macOS version: **\_\_** Browser: **\_\_** Date: **\_\_** Tester: **\_\_**

Turn VoiceOver on with Cmd+F5. In Safari enable "Press Tab to highlight each item".

| Step                                                                          | Expected                                      | Result |
| ----------------------------------------------------------------------------- | --------------------------------------------- | ------ |
| Open `/login`, press Sign In with empty fields                                | Both errors are read                          |        |
| Enter a wrong password                                                        | The failure is read                           |        |
| On `/forum` use the skip link, then open Create Post                          | Dialog name and first field are read          |        |
| Fill the form by keyboard and publish                                         | Fields, toolbar and the result are read       |        |
| Move through the feed by headings (VO+Cmd+H) and open a post                  | Each post title is a heading and a link       |        |
| On the post, add a comment                                                    | The field, Write/Preview and toolbar are read |        |
| On `/dashboard` open "Data table", move through it with VO and the arrow keys | Date and value are read with their headers    |        |
