[CONTRIBUTING.md](https://github.com/user-attachments/files/36047734/CONTRIBUTING.md)
# Contributing to SoloForce

Thanks for helping make SoloForce better. It uses HTML, CSS and vanilla JS, with no framework or build step.

## Setup

You need Git, Node.js (LTS) and a modern browser.

1. Fork the repo, then clone your fork:

   ```bash
   git clone https://github.com/<your-username>/SOLOFORCE---Safe-Navigation-for-Women.git
   cd SOLOFORCE---Safe-Navigation-for-Women
   ```

2. (Optional, only for the SafeGuide AI chat) Create a `.env` file in the root. Never commit it.

   ```
   ANTHROPIC_API_KEY=your_key_here
   ```

3. Start the app, including the serverless function:

   ```bash
   npx netlify-cli dev
   ```

   Open the local URL shown in the terminal. Don't open `index.html` directly, as some features won't work from a file path.

Without Firebase configured, community reports are saved in local storage.

**Not seeing your changes?** The service worker may be serving cached files. In browser DevTools, go to Application, unregister the service worker and reload.

## Testing safely

**Never place real calls or send real alerts to emergency services while testing.** SOS, shake-to-SOS and the Safe Walk Timer must be tested only with your own or a consenting friend's number. Cancel before any emergency call connects.

## Workflow

1. Pick an issue labelled `woc-2027` and comment to request it.
2. Wait to be assigned. Take one issue at a time.
3. Create a branch: `git checkout -b fix/12-short-name`
4. Make your change and commit with a clear message.
5. Push to your fork and open a PR with `Closes #12` in the description.

## PR checklist

- [ ] One issue per PR
- [ ] No console errors
- [ ] Checked on mobile and desktop widths
- [ ] Checked dark and light themes
- [ ] New UI text added to all four languages (English, Hindi, Bengali, Tamil) in `TRANSLATIONS`
- [ ] Screenshots attached for UI changes
- [ ] No API keys or personal data committed

## Project notes

- `app.js`: map, routing, safety scoring, SOS, reports, chat client
- `style.css`: all styles
- `data.json`: demo safety data for Kolkata
- `netlify/functions/chat.js`: AI chat proxy (must stay at this path)
- `sw.js`: offline caching
