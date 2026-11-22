# Glance

A floating study buddy for your Mac. Click the buddy (or press Option + Shift + S), drag a box over anything on your screen, ask your question out loud, and the answer opens in a panel on the right.

## First-time setup (about 5 minutes)

1. Install Node.js if you do not have it: open Terminal and run `brew install node`
2. Unzip `glance-app.zip` somewhere you will keep it, for example your Documents folder.
3. Right-click **Start Glance.command** and choose **Open** (macOS asks the first time because it was downloaded). The first run installs Electron, which takes a minute or two.
4. The Glance panel opens. Pick a model:
   - **API key**: paste your Claude key (`sk-ant-…`) or a Gemini key (`AIza…`) and click **Connect**.
   - **Local LLM (Ollama)**: make sure Ollama is running, enter `gemma3:4b` and `http://localhost:11434`, click **Test**. No OLLAMA_ORIGINS setup is needed for the app.
5. Click **Allow microphone**.
6. Take your first snip. macOS will ask for **Screen Recording** permission for "Electron". Turn it on in System Settings > Privacy & Security > Screen Recording, then quit Glance (right-click the buddy > Quit Glance) and start it again. This is needed once.

The first time you speak, Glance downloads a small speech model (Whisper, about 40 MB). After that, your voice is turned into text on your Mac.

## Everyday use

- **Click the buddy** or press **Option + Shift + S** anywhere. The screen freezes.
- **Drag a box** over the diagram, formula, chart or paragraph. Ask out loud while you drag, or stay quiet to get it explained.
- **Enter** snips the whole screen. **Esc** cancels.
- In the panel: type follow-ups, or use **Simpler**, **Go deeper**, **Example**, **Quiz me**, **Copy**.
- **Drag the buddy** to move it. **Right-click** it to show or hide the panel, open settings, or quit.

The microphone is only on during a snip. It switches off as soon as your question is captured, when you cancel, or after 30 seconds at most.

## Good to know

- With Claude or Gemini, the snip and your question go to Anthropic or Google. With Ollama, everything stays on your Mac (the speech model also runs locally).
- On an 8 GB Mac, quit Ollama when you are not using it: it holds about 4 GB while a model is loaded.
- If you still have the Glance Chrome extension, turn it off at chrome://extensions so the two do not compete for Option + Shift + S.
