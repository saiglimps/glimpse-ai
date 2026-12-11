# Glimpse AI — Stage 1

A phone app (installable web app) with Home, Chat, Memory, Tasks, Learning and Settings.
It runs in **test mode**: replies come from fixed rules. There is no AI model yet.

## Put it online using only your phone (free)

1. In your browser, go to github.com and create a free account.
2. Tap **+** then **New repository**. Name it `glimpse-ai`, choose **Public**, tick **Add a README file**, tap **Create repository**.
3. Unzip `glimpse-ai-stage1.zip` on your phone.
   - Android: open the Files app, tap the zip, tap **Extract**.
   - iPhone: open the Files app and tap the zip once.
4. In your repository tap **Add file** then **Upload files**. Choose **all** the files from the unzipped folder. Tap **Commit changes**.
   (If you can't find these buttons, turn on "Desktop site" in your browser menu.)
5. Open **Settings** (of the repository), then **Pages**. Under Source choose **Deploy from a branch**, pick **main** and **/ (root)**, tap **Save**.
6. Wait a few minutes, then open `https://YOUR-USERNAME.github.io/glimpse-ai/`

## Install it

- Android (Chrome): menu ⋮ then **Add to Home screen** or **Install app**.
- iPhone (Safari): **Share** then **Add to Home Screen**.

A public repository means anyone can see the **code**. Your chats and memories are **not** in it; they stay in your phone's browser.

The Android app is covered in **ANDROID.md**.

## What each file does

All files sit in the top level of the repository. No folders.

| File | Job |
|---|---|
| index.html | The page skeleton and logo |
| styles.css | Colours and layout |
| app.js | Screens and buttons |
| brain.js | Test-mode replies. Your own model plugs in here later |
| native.js | Link to the Android app (does nothing in a browser) |
| store.js | Saving data on your phone |
| iris.js | The animated eye |
| sw.js | Opening the app offline |
| manifest.webmanifest | Name and icon when installed |
| icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png | App icons |
| README.md | This guide |

## Editing a file on your phone

Open the file on GitHub, tap the pencil, change it, tap **Commit changes**. Reload the app after a few minutes.

## Test checklist

1. Chat: send `help`.
2. Send `remember that my favourite colour is purple`, approve it on Memory, then ask `what is my favourite colour?`
3. Send `remind me in 2 minutes to stretch` and keep the app open.
4. Close the app and reopen it. Your chat should still be there.
5. Turn on airplane mode and reopen the installed app. It should still load.

## If something goes wrong

- **404 page:** wait 10 minutes, and check that `index.html` is in the top level, not inside a folder.
- **Plain white page with no colours:** a file is missing or renamed. Compare with the table above.
- **Old version still showing:** close the app completely and open it again with internet on.
- Anything else: send me a screenshot.

## Not built yet

| Stage | Adds |
|---|---|
| 2 | Your own server, database, sign-in |
| 3 | Real conversation and memory system |
| 4 | Voice |
| 5 | Tasks that run while you are away |
| 6 | Background learning |
| 7–8 | Your own small Transformer model, connected to the app |
| 9 | Testing and final deployment |
