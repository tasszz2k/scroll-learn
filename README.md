<p align="center">
  <img src="public/icons/icon128.png" alt="" width="96" height="96">
</p>

<h1 align="center">ScrollLearn</h1>

<p align="center">
  <strong>Turn your social feed into study time.</strong><br>
  A Chrome extension that puts spaced-repetition flashcards in Facebook, YouTube, and Instagram,<br>
  hides the distractions, and trains your American English pronunciation.
</p>

<p align="center">
  <a href="https://tasszz2k.github.io/scroll-learn/install.html"><img alt="Install" src="https://img.shields.io/badge/Install-macOS%20%7C%20Windows-c96442?style=for-the-badge"></a>
</p>

<p align="center">
  <a href="https://github.com/tasszz2k/scroll-learn/releases"><img alt="Latest release" src="https://img.shields.io/github/v/release/tasszz2k/scroll-learn"></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4">
</p>

<p align="center">
  <img src="docs/images/quiz.png" alt="A ScrollLearn flashcard quiz on top of a sample social feed" width="800">
</p>

## Contents

- [Why ScrollLearn](#why-scrolllearn)
- [Features](#features)
- [Screenshots](#screenshots)
- [Install](#install)
- [Quick start](#quick-start)
- [Privacy](#privacy)
- [Development](#development)

## Why ScrollLearn

You scroll every day. ScrollLearn uses that time.

- **Learn without a new habit.** A card appears after every few posts.
- **Remember longer.** The SM-2 algorithm shows difficult cards again sooner.
- **Scroll less.** Block Reels, Shorts, and ads, or set a time limit on your feed.
- **Keep your data.** Cards and notes stay in your browser. No account is necessary.

## Features

### Learn in your feed

- Quizzes in Facebook, YouTube, and Instagram feeds.
- Five card types: text, single choice, multiple choice, cloze, and audio.
- Extra notes on the back of a card (examples, word families, contrasts).
- Retry practice: type the correct answer after a mistake.
- Study sessions in the dashboard and in the Chrome side panel.
- Sound effects for right and wrong answers.

### Keep your attention

- Hide Reels, Shorts, YouTube Playables, sponsored posts, suggested posts, and posts from strangers.
- Hide posts that match your keyword groups.
- **Feed time limit:** pause the Facebook home feed after your daily budget. Answer cards while you wait.
- **English-only YouTube:** hide Vietnamese videos from feeds, search, and related lists.
- **Focus check-in:** get a local report of the time you spend on distracting and work sites.
- **Messenger focus mode:** hide the Facebook bar, or use the Zalo or terminal theme.

### Speak English

- A lab for 48 American English sounds, with a learning path and a finish-date planner.
- Videos, minimal-pair drills, spelling practice, and listening dictation.
- A pronunciation check that runs on your device.
- A four-stage shadowing loop: listen, slow, full, and blind.
- Point at an English word to see its IPA, audio, and Vietnamese meaning.

### Capture and write

- Hold Option or Alt to capture a word or a sentence from a page.
- Get translations and word families for single words.
- Read, annotate, and capture from local PDF files, including scanned pages.
- Write Markdown notebooks with folders, tags, templates, and search.
- Ask Gemini to explain a card, summarize a notebook, or make a quiz.

## Screenshots

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/study.png" alt="Study session with a card queue" width="420"><br>
      <b>Study session</b>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/speaking.png" alt="Grid of American English sounds" width="420"><br>
      <b>Sound lab</b>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/decks.png" alt="Deck list with due cards and streak" width="420"><br>
      <b>Decks</b>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/notebooks.png" alt="Markdown notebook editor with a folder tree" width="420"><br>
      <b>Notebooks</b>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="docs/images/stats.png" alt="Review statistics for today, this week, and this month" width="420"><br>
      <b>Statistics</b>
    </td>
    <td align="center" width="50%">
      <img src="docs/images/popup.png" alt="Extension popup with due cards, focus time, and blocked counts" width="260"><br>
      <b>Popup</b>
    </td>
  </tr>
</table>

## Install

ScrollLearn is not in the Chrome Web Store. The installer downloads the latest release and helps you load it.

1. Open the [install page](https://tasszz2k.github.io/scroll-learn/install.html).
2. Download the installer for macOS or Windows.
3. Run the installer and follow its instructions.

The dashboard shows a banner when a new version is available. Click **Update now** to install it.

For terminal commands, troubleshooting, and removal, see [INSTALL.md](INSTALL.md).

## Quick start

1. Open the dashboard from the toolbar icon.
2. Create a deck, or use **Import** to paste cards.
3. Open Facebook, YouTube, or Instagram, and scroll.
4. Answer the card that appears.

| Key | Action |
|-----|--------|
| `1` to `4` | Select an option |
| `Enter` | Submit the answer |
| `Esc` | Skip the card (when skip is on) |

The **Guide** tab in the dashboard explains each feature.

### Import cards

You can import a simple text format, CSV, or JSON.

```text
[deck:Spanish]Hola|Hello
Capital of France?|Paris|London|Berlin|Madrid
```

```csv
deck,kind,front,back,backExtra,options,correct,fuzziness,mediaUrl,tags
General,mcq-single,Pick the color,Red,,Red|Blue|Green,0,,,colors
```

Sample decks are in [`samples/`](samples/) and [`docs/samples/`](docs/samples/).

The `grammar-police-learn` AI skill in `.agents/skills/` turns [Grammar Police](https://github.com/tasszz2k/GrammarPolice) exports into CSV decks.

## Privacy

ScrollLearn has no server, account, analytics, or ads. Your data stays in `chrome.storage.local` and IndexedDB.

Some features send data to other services when you use them:

| Feature | Service |
|---------|---------|
| Translation and word families | Google Translate, Datamuse |
| AI help | Google Gemini |
| Voices | ElevenLabs, Kokoro (Hugging Face), with your key |
| Word audio and IPA | Dictionary services such as Merriam-Webster, Oxford, and Google |
| Speech recognition | The recognition service of your browser |
| On-device pronunciation model | One download from Hugging Face |
| Update check | GitHub |

The extension asks for access to all sites so that you can capture text from any page that you allow.

See the [privacy policy](https://tasszz2k.github.io/scroll-learn/privacy.html).

## Development

You need Node.js and npm.

```bash
git clone https://github.com/tasszz2k/scroll-learn.git
cd scroll-learn
npm install
npm run build
```

Then load the `dist` folder at `chrome://extensions` with **Load unpacked** (Developer mode on).

| Command | Purpose |
|---------|---------|
| `npm run dev` | Development server |
| `npm run build:watch` | Rebuild and reload on save |
| `npm run test` | Tests |
| `npm run lint` | Lint |

Built with React, TypeScript, Tailwind CSS, Vite, and Vitest. [AGENTS.md](AGENTS.md) describes the architecture.

## Contributing

1. Fork the repository and create a branch.
2. Make your change.
3. Run `npm run test` and `npm run lint`.
4. Open a pull request.

Report problems in [GitHub issues](https://github.com/tasszz2k/scroll-learn/issues). If ScrollLearn helps you, please star the repository.

## License

[MIT](LICENSE). Bundled third-party files keep their own licenses.
