# Glimpse Android companion: milestone 1

The Android app shows the same Glimpse screens you already have and adds native Kotlin services.
GitHub builds it for free. **It has not been compiled or run on a phone yet.** The first build is the first test.

## Why Linux helps, and where it doesn't
- **Termux** (Linux on Android) is good for uploading folders to GitHub and running the Glimpse Core.
- Building the APK on the phone is not recommended: Google's build tools are made for x86-64 computers,
  not phone processors, and need unofficial workarounds. GitHub's computers do the build instead.

## Part 1: upload from Termux (once)

Install **Termux from F-Droid or its GitHub releases page** (the Play Store one differs).
Download `glimpse-ai-android.zip` to your Downloads folder. Then type these, one line at a time:

```
pkg update -y && pkg install -y git gh unzip python openjdk-17
termux-setup-storage
gh auth login -s workflow
gh auth setup-git
```
In `gh auth login` choose GitHub.com, HTTPS, and "Login with a web browser".

```
git config --global user.name "YOUR-USERNAME"
git config --global user.email "YOUR-USERNAME@users.noreply.github.com"
cd ~
```
If you already made the `glimpse-ai` repository:
```
gh repo clone glimpse-ai
```
If not:
```
gh repo create glimpse-ai --public --add-readme --clone
```
Then:
```
cd ~/glimpse-ai
unzip -o ~/storage/downloads/glimpse-ai-android.zip
```

## Part 2: your signing key (once)

This lets new versions install over old ones without erasing your data.
```
read -rsp "Make a password (6+ characters): " KP; echo
keytool -genkeypair -keystore ~/glimpse.jks -alias glimpse -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Glimpse" -storepass "$KP" -keypass "$KP"
base64 -w0 ~/glimpse.jks | gh secret set KEYSTORE_B64
gh secret set KEYSTORE_PASSWORD --body "$KP"
unset KP
```
Keep `~/glimpse.jks` and the password safe. Never put them in the repository.

## Part 3: build and install

```
git add -A
git commit -m "Add Android companion"
git push
```
1. On github.com open your repository, then **Actions**. Wait for "Build Android app" to turn green.
2. If it turns red, open it, open the red step, and send me a screenshot of the first `error` lines.
3. When green, open **Releases**, download **Glimpse.apk**, and open it.
4. Android asks to allow installs from your browser. Allow it, install, then you can switch it off again.

Google's developer verification started in Brazil, Indonesia, Singapore and Thailand on 30 September 2026
and is planned to expand worldwide in 2027. Later you may need a free limited-distribution account.

## Part 4: run the Core (optional, free in test mode)

```
termux-wake-lock
cd ~/glimpse-ai && python core-server/glimpse_core.py
```
Copy the token it prints. In Glimpse: **Settings > Phone assistant**, address `http://127.0.0.1:8765`,
paste the token, **Save and test Core**. Leave Termux open; turn off battery optimisation for it if it stops.

**AI model (may cost money, your choice):** reading pictures and open conversation need a model.
The Core accepts any OpenAI-style service:
```
export GLIMPSE_MODEL_URL="https://your-provider/v1"
export GLIMPSE_MODEL="model-name"
export GLIMPSE_API_KEY="your-key"
python core-server/glimpse_core.py
```
Check the provider's price first. This is a borrowed model, not your own trained one.

## Test each feature

| Do this | You should see | Permission |
|---|---|---|
| Open the app | Your Glimpse screens | none |
| Tap the mic, ask "what time is it" | A spoken answer, then it listens again. Say "goodbye" to end | Microphone |
| Settings > Phone assistant > Test voice | Speech. Try voices for a deep male one | none |
| "open YouTube", "open settings", "open my gallery" | The app opens | none |
| "open abcxyz" | A polite "couldn't find" | none |
| "open github.com", "search for jeepney routes" | Your browser opens | Internet |
| "see this", accept Android's dialog, switch app within 5 seconds, return | The readable text appears in chat | Screen sharing consent, Notifications |
| In the notification tap **Look now**, then **Stop sharing** | A new picture, then sharing ends | same |
| Ask "does this say ___?" | Matching lines from the screenshot | none |
| Close and reopen | Chat history is still there | none |

## Android limits
- Android asks for screen-sharing consent for every new session. Sharing ends when the screen locks
  (Android 15 QPR1 and later), and Glimpse also ends it after 2 idle minutes.
- Banking and some video apps appear black. That is their protection.
- Speech recognition and voices come from your phone's own services, which may use the internet.
- **Wake word "Glimpse": not built.** Android 14+ only lets background microphone listening start while
  the app is visible (or from a few user actions), with a permanent notification. It cannot silently
  start at boot. It also needs a small on-device model trained for the word.
- No Accessibility Service is used. Glimpse can open apps but cannot tap inside them.

## Milestone status
| Item | State |
|---|---|
| Native shell, mic input, voice output, open apps, open links, screen consent | Written, untested on a device |
| Core connection | Written. Core tested; the phone side is not |
| Screenshot analysis | On-phone text reading. Pictures and charts need a model |
| Conversation continuity | Saved history; the last 12 messages go to the Core |
| Wake word, background research, reading web pages | Not built |
| Speaking over a reply to interrupt | Not built. Tap the mic to interrupt |

## Where the files are
```
android/settings.gradle.kts, build.gradle.kts, gradle.properties, app/build.gradle.kts
android/app/src/main/AndroidManifest.xml
android/app/src/main/java/ai/glimpse/companion/
    MainActivity.kt           Compose window, approval dialog, Stop sharing bar
    WebBridge.kt              Connects the screens to the services
    actions/GlimpseAction.kt          Allowed actions and safety checks
    actions/GlimpseActionRouter.kt    Runs them and reports the result
    core/CoreClient.kt        Connection to the Core
    services/                 Voice, speech, screen capture, apps, browser,
                              notification, permissions, wake-word placeholder
core-server/glimpse_core.py   Glimpse AI Core
.github/workflows/android.yml Builds the APK
native.js                     Web side of the connection
```
The installed Android app has its own storage. To move data from the web version, use
Settings > Copy backup there, then Restore backup in the app.
