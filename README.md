# Wrapped 2026

Turn your ChatGPT and Codex history into a personal year in review. Explore your busiest days, longest streak, recurring words and the stories behind them in a single offline HTML file.

## Copy this into Codex

```text
Make my personal 2026 Wrapped using https://github.com/DAKSHAK0/wrapped2026. Read PROMPT.md and use the generator in a private working folder. Include all available 2026 Codex and ChatGPT history, including archives. Give me the interactive HTML, a short personal recap and an honest coverage note. Keep my data private. Never publish, upload, commit or push my history or report.
```

**Best coverage** comes from running Codex on the computer where you used it. Cloud tasks may see only some threads. For more complete ChatGPT statistics, open the finished report and select **Add chats**. You can change 2026 in the prompt to another year.

## Use it without Codex

1. [Download the source](https://github.com/DAKSHAK0/wrapped2026/archive/refs/heads/main.zip) and unzip it. Keep `engine.js` next to `index.html`.
2. In ChatGPT, go to **Settings → Data Controls → Export Data**. Download and unzip your export when ready.
3. Open `index.html` in a current browser, choose the year and select `conversations.json` or all numbered conversations JSON files together.
4. Pick a month to explore it. Use **Print / PDF** to keep a snapshot. Reloading clears imported data.

The browser viewer processes your files locally. It does not need a login, API key, backend, network connection or package installation. The Codex workflow uses your usual Codex service to interpret available context. For an entirely offline workflow, use the viewer or CLI yourself.

## Run the generator

Use Node.js 20 or newer. No npm install. Run from the extracted project directory.

```sh
node wrapped.mjs --codex --year 2026
```

This reads local Codex rollout logs and creates `private/Wrapped-2026.html`. The HTML works by itself, even when copied to another folder. For a permanent combined report, pass the ChatGPT export files at generation time.

```sh
node wrapped.mjs --codex --chatgpt "/path/to/conversations.json" --year 2026 --zone America/New_York --out private/combined.html
```

| Option | Behavior |
| --- | --- |
| `--codex` | Read rollout files under `$CODEX_HOME/sessions` and `archived_sessions`. Defaults to `~/.codex`. |
| `--home PATH` | Read a specific Codex home, including its archives. |
| `--chatgpt FILE` | Read an unzipped conversations JSON file. Repeat for split exports. |
| `--index FILE` | Include metadata from a Codex app thread listing. Repeat for multiple pages. |
| `--year YYYY` | Calendar year, default 2026. |
| `--zone AREA/CITY` | IANA time zone. Defaults to the runtime zone, which may be UTC on a cloud machine. |
| `--story FILE` | Add a headline and personal cards using the format in [PROMPT.md](PROMPT.md). |
| `--out PATH` | Use a new HTML path. Existing files are never overwritten. |

## What gets counted

- A thread appears once per source and ID. When copies overlap, the one with more dated user messages wins. A thread active in several months appears in each of them.
- Day counts use user message dates, even for older chats. Metadata-only records contribute their creation date and zero messages. They cannot reveal later activity.
- ChatGPT exports use the selected branch when available. Otherwise all mapped nodes are considered. Codex uses user events, with a fallback for older message logs. Identified subagents and empty sessions are skipped. Automated prompts or copied conversation branches may still affect totals.
- Keywords are approximate. The generator ranks words from titles and the opening 1,800 characters of each prompt, then counts how many threads feature each word in their top eight. Terms are filtered with a small English stop list. Code, transcripts, pasted text and language can affect the result.
- A blank month means no records were found for that month. Deleted chats and unavailable devices or accounts cannot be recovered. This is an unofficial recap.

## Privacy

**Keep the HTML private.** It embeds thread IDs, dates, counts, selected words and any story you add. It does not embed full transcripts. Terminal summaries include keywords. Inspect any output before sharing. Use a private local directory outside shared repositories. Never put exports in a GitHub issue, pull request or public folder.

Run the synthetic test suite with `node --test test.mjs`.
