# Weekend Watch Guide — Movie & Web Series Curator

A sleek, zero-dependency dark-mode cinema dashboard for picking **English, Hindi & Tamil movies and web series** across **In Theaters**, **Netflix**, **Amazon Prime Video**, and **IPTV / Other** (*Apple TV+, Crave, Disney+, Paramount+, JioHotstar, SonyLIV, ZEE5*).

**Live Shareable Link:** https://kishoredadlani-cloud.github.io/weekend-watch-guide/

## Features
- **Visual Poster Banners:** Every selection card displays 16:9 movie/series key art (using official TMDB artwork when available, falling back automatically to official YouTube trailer banners and a clean offline cinema card).
- **Streaming + In Theaters:** Browse what's streaming at home alongside what's **Now Playing / Opening in Theaters** (complete with a **Find Showtimes** shortcut in the detail modal).
- **Live Search & Multi-Select Filters:** Filter by Platform (multi-select), Language (`English` / `Hindi` / `Tamil`), Format (`Movie` / `Web Series`), Mood (`Thriller / Suspense`, `Comedy / Feel-Good`, `Drama / Biopic`, `Action / Sci-Fi`, `Family Watch`), or search keywords like `serious`, `comedy`, `theater`, `imax`, cast names, or genres.
- **Watchlist Persistence:** Save weekend picks locally in your browser (`localStorage`).
- **Surprise Me Picker:** Randomly picks a title matching your active filters and opens its trailer & details modal.
- **Lazy-Loaded Trailer Modal:** Embeds privacy-enhanced YouTube trailers (`youtube-nocookie.com`) on open, stops playback cleanly on close, and provides an **Open Trailer on YouTube** fallback.
- **Share with a Glimpse & Rich Link Previews:** Use the **Share** button in the header to copy or send a customizable weekend summary note (with standout highlights or your saved Watchlist) via clipboard, WhatsApp, or your device's native share sheet. Pasting the bare link in WhatsApp, iMessage, Slack, Discord, or X also displays a custom dark-mode preview card (`og-preview.png`) and overview automatically.
- **Manual Friday JSON Override:** Open **Update Guide (JSON)** in the footer anytime to paste custom JSON picks or copy a Friday prompt template.

## Enabling Automatic Every-Friday Updates (2-Minute One-Time Setup)
A scheduled GitHub Action (`.github/workflows/update-weekend-guide.yml`) runs every **Friday at 9:00 AM ET (6:00 AM PT)** to refresh `catalog.json` automatically via the free [TMDB API](https://www.themoviedb.org/settings/api).

To activate it:
1. Create a free API key at [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) (copy the **API Key (v3 auth)**).
2. In this repository on GitHub, go to **Settings → Secrets and variables → Actions → New repository secret**.
3. Name it `TMDB_API_KEY`, paste your key, and click **Add secret**.
4. Optional: Go to the **Actions** tab → **Refresh Weekend Watch Guide** → **Run workflow** to test an immediate refresh!

Until `TMDB_API_KEY` is added, the workflow safely leaves the curated `catalog.json` intact.
