# Glance

A floating study buddy for your Mac. **Clippy**, a little pencil, sits on your screen. Click him (or press **Option + Shift + S**), drag a box over anything you are reading, ask your question out loud or type it, and the answer appears in a panel next to him. Save what you learn to Apple Notes, come back to old chats, and quiz yourself on them later.

## First-time setup (about 5 minutes)

1. Install Node.js if you do not have it: open Terminal and run `brew install node`
2. Unzip `glance-app.zip` somewhere you will keep it, for example your Documents folder.
3. Right-click **Start Glance.command** and choose **Open** (macOS asks the first time because it was downloaded). The first run installs Electron, which takes a minute or two. You can also run `npm install` and then `npm start` in the folder.
4. Only Clippy appears at first. Right-click him and choose **Settings…** to pick a model:
   - **API key**: paste a Claude key (`sk-ant-…`) or a Gemini key (`AIza…`) and click **Connect**, then pick a model from the list.
   - **Local LLM (Ollama)**: make sure Ollama is running, enter a model that can see images (for example `gemma3:4b`) and `http://localhost:11434`, then click **Test**.
5. Click **Allow microphone** (you can check it with **Test microphone**).
6. Take your first snip. macOS asks for **Screen Recording** permission for "Electron" (or "Glance"). Turn it on in System Settings > Privacy & Security > Screen Recording, then quit Glance (right-click Clippy > Quit Glance) and start it again. This is needed once.
7. The first time you save to Notes, macOS asks whether Glance (or Electron) may control **Notes**. Click **OK**.

The first time you speak, Glance downloads a small speech model (Whisper, about 40 MB). After that, your voice is turned into text on your Mac.

## Features

### Snip and ask
- **Click Clippy** or press **Option + Shift + S** anywhere. The screen freezes. Drag a box over a diagram, formula, chart or paragraph. **Enter** snips the whole screen, **Esc** cancels.
- After the snip, Clippy says **"Listening… press Enter when done"** and keeps listening for as long as you talk. What you say is typed into the question box as you go, so you can fix it or add to it before sending.
- Nothing is sent until you press **Enter** (or the send arrow). An empty box with a snip means "explain this".
- **Click Clippy while the panel is open** to hide the panel. Clippy stays on screen.
- **Drag Clippy** to move him; he remembers where you left him. **Right-click** him for: Snip and ask, Show/Hide panel, Settings, Quit.

### The answer panel
- Answers appear in a frosted panel beside Clippy. Under each answer: **Simpler**, **Go deeper**, **Example**, **Quiz me** (one check question), **Copy**, **Summarize chat** and **Save to Notes**.
- Type follow-up questions in the box at the bottom.
- **Stop**: while the model is answering, the send arrow turns into a red stop button. Click it (or press **Esc**) to cancel. Your question goes back into the box so you can change it and ask again. Starting a new chat or opening another one also stops an answer in progress.
- **Level** (top left): **Beginner** (plain words, no jargon), **Student** (the default: clear, with the key terms), **Expert** (concise and technical).
- **Read answers out loud** can be turned on or off in Settings.
- The panel is large by default and **remembers the size** you drag it to.

### Attach and paste files
- **Paste** (Cmd+V) or **drag and drop** images, PDFs and text files into the panel, or use the **paperclip** button.
- Supported: PNG, JPEG, GIF, WebP, PDF, and text files (CSV, TSV, TXT, MD, JSON, XML, LOG, YAML, HTML, SQL). Up to 10 files, 20 MB each. Large images are shrunk first.
- You can ask about attachments without a snip. (Local Ollama models cannot read PDFs.)

### Chats and history
- **New chat** (pencil button): clears the conversation and starts fresh.
- While a chat is open, **every new snip joins that chat** and gets its own image card, until you press New chat.
- **History** (clock button): every chat is saved on this Mac only, in `~/Library/Application Support/Glance/history/` (the newest 200). Click one to reopen it with all its snips, keep asking, or delete it. **Delete all** asks you to click twice.
- Turn history off in Settings with **Save chat history on this Mac**.

### Save to Notes (Apple Notes)
- Click the **Save to Notes** button under an answer, or say **"make a note"**, **"save this"** or **"add this to my note"** in your question (then press Enter). If you also ask something ("explain the key idea and make a note of this"), Glance answers first, then saves.
- The note has a **short title**, **3 to 5 key points** (a summary, not the whole chat), **key terms**, the date and time, and the snip image. It goes in a **Glance** folder in Notes, created if missing.
- **One note per chat:** saving again in the same chat (even after reopening it from History or restarting Glance) adds only what is new to that chat's note. A new chat gets a new note. "Add this to my note" in a chat without a note adds to the last note you made since Glance started.
- If there is no answer yet, Glance writes a quick study note about the snip.
- **Summarize chat** (left of Save to Notes) summarizes the **whole chat**, every snip and answer, not just the latest one. The summary appears in the panel and is added to the chat's note under a **Summary of entire session** heading (a new note only if the chat has none yet). Summaries are text only, without images. You can stop a long summary with the stop button or Esc.
- If macOS blocks access, the panel tells you where to allow it (System Settings > Privacy & Security > Automation).

### Quiz me
- The **Quiz me** button at the top picks random topics from your past chats and asks 3 multiple-choice questions (4 options each). Answer by clicking or with the **A–D** keys.
- A right answer: confetti, Clippy jumps and cheers ("Yay, nailed it!"). A wrong answer: Clippy looks sad, then shows the right answer with a short explanation and something encouraging.
- At the end you get your score and can play another round. Recently asked questions are avoided.

### Clippy, the buddy
- His eyes follow your pointer, and he waves when you hover over him.
- Moods: **listening** (sound waves), **thinking** (thought dots), **happy** (jumps and waves), **sad** (droops, a tear).
- He talks in a **speech bubble** above him, or beside his head when he is near the top of the screen.
- Left alone, he **waves every 20 seconds**. After **5 minutes** with nobody using Glance, he **falls asleep** (closed eyes, slow breathing, floating Zzz). Hover, click or use Glance to wake him up.
- He respects macOS **Reduce Motion**.

## Privacy

- With Claude or Gemini, the snip, your question and any attachments go to Anthropic or Google. With Ollama, everything stays on your Mac.
- Speech-to-text always runs on your Mac. The microphone is only on during a snip, and it stops when you press Enter, cancel, or after 90 seconds at most.
- API keys and settings are stored only in the app on this Mac. History never leaves your Mac.

## Good to know

- On an 8 GB Mac, quit Ollama when you are not using it: it holds about 4 GB while a model is loaded.
- If you still have the Glance Chrome extension, turn it off at chrome://extensions so the two do not compete for Option + Shift + S.

## For developers

- `npm start` runs Glance from the source. `npm run dist` builds `dist/mac-arm64/Glance.app`.
- `main.js`: windows (Clippy, panel, snip overlay, speech bubble, confetti), the shortcut, snipping and window state. `preload.js`: the `window.glance` bridge.
- `llm.js`: Claude, Gemini and Ollama calls (snip, attachments, question). `history.js`: chat history files. `notes.js`: Apple Notes via a fixed AppleScript run by `osascript` (note text goes in through a temp file, never into the script, and is HTML-escaped).
- `renderer/`: `panel.*` (chat, history, quiz, attachments, notes), `bubble.*` (Clippy), `overlay.*` (snipping), `say.*` (speech bubble), `fx.*` (confetti), `recorder.js` and `stt.js` (microphone and local Whisper via transformers.js in `vendor/`).
