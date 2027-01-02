# Building Fearless Draft Organizer from an Android phone with Junie

Fearless Draft Organizer is a draft room for League of Legends coaches playing Hard Fearless series. It was built for the Cloud9 x JetBrains Sky's The Limit Hackathon 2026, Category 2.

- Live demo: https://fearless-draft-organizer.onrender.com
- Code: https://github.com/yuvrajr221-create/fearless-draft-organizer

## Built from an Android phone with Junie

I had no laptop. Junie CLI does not run on my phone's 32-bit ARM processor, so I ran it in a GitHub Codespace from the phone's browser, and I tested the app in Chrome on the same phone.

## Workflow

For each feature I wrote one focused prompt, let Junie read the project, edit the files and run the tests, and then opened the app on my phone and checked it by hand. Only after that did I commit, push and let Render redeploy. Junie's TASK RESULT summaries gave me a record of what changed and whether the tests passed.

## What Junie did well

It turned short prompts into working features with tests: the Hard Fearless series API, the draft board, Data Dragon champion loading, team champion pools, the mobile bottom-sheet picker, the draft order and turn timer, undo and redo, game results and notes, PNG export, pool estimates and the CI workflow. It also fixed its own failing frontend tests when I asked.

## Where I had to step in

- Choosing the product scope, and dropping ideas I could not do honestly, such as made-up pick suggestions or scores.
- Testing on a real phone, where I found things the tests missed: demo data that did not update until the server restarted, a timer checkbox that did not match the design, repeated warning text, and "1 more games" in the pool estimate.
- Setting up logins, tokens and deployment.

## Lesson

Small prompts, one feature at a time, a commit after each one, and a real-device check before moving on.