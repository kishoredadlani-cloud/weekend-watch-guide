#!/usr/bin/env node
/**
 * Weekend Watch Guide — Automated Friday Catalog Updater
 * ------------------------------------------------------
 * Zero-dependency Node.js 22 script that fetches newly released & trending
 * English and Hindi movies & web series streaming in Canada (plus major Indian
 * OTT platforms for Hindi picks) via the free TMDB API and writes catalog.json.
 *
 * Requires env var: TMDB_API_KEY (free key from https://www.themoviedb.org/settings/api)
 */

import fs from "node:fs";
import path from "node:path";

const API_KEY = (process.env.TMDB_API_KEY || "").trim();
if (!API_KEY) {
  console.log("TMDB_API_KEY is not configured. Keeping existing catalog.json untouched.");
  process.exit(0);
}

const BASE = "https://api.themoviedb.org/3";
const OUTPUT_PATH = path.resolve(process.cwd(), "catalog.json");

// TMDB Watch Provider IDs
const PROVIDERS = {
  netflix: { id: 8, platform: "Netflix", subPlatform: "" },
  prime: { id: 119, platform: "Amazon Prime", subPlatform: "" },
  appletv: { id: 350, platform: "IPTV / Other", subPlatform: "Apple TV+" },
  crave: { id: 230, platform: "IPTV / Other", subPlatform: "Crave" },
  disney: { id: 337, platform: "IPTV / Other", subPlatform: "Disney+" },
  paramount: { id: 531, platform: "IPTV / Other", subPlatform: "Paramount+" },
  hotstar: { id: 2336, platform: "IPTV / Other", subPlatform: "JioHotstar" },
  sonyliv: { id: 237, platform: "IPTV / Other", subPlatform: "SonyLIV" },
  zee5: { id: 232, platform: "IPTV / Other", subPlatform: "ZEE5" }
};

function formatDateISO(date) {
  return date.toISOString().slice(0, 10);
}

function getWeekendEditionLabel(now = new Date()) {
  const fmtMonth = new Intl.DateTimeFormat("en-US", { month: "short" });
  const fri = new Date(now);
  const sun = new Date(now);
  sun.setUTCDate(fri.getUTCDate() + 2);
  const m1 = fmtMonth.format(fri);
  const m2 = fmtMonth.format(sun);
  const d1 = fri.getUTCDate();
  const d2 = sun.getUTCDate();
  const y = sun.getUTCFullYear();
  return m1 === m2
    ? `Weekend of ${m1} ${d1}–${d2}, ${y}`
    : `Weekend of ${m1} ${d1}–${m2} ${d2}, ${y}`;
}

async function tmdbFetch(endpoint, params = {}) {
  const url = new URL(`${BASE}${endpoint}`);
  url.searchParams.set("api_key", API_KEY);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`TMDB ${endpoint} returned HTTP ${res.status}`);
  }
  return res.json();
}

function classifyMood(genreNames) {
  const lower = genreNames.map((g) => g.toLowerCase());
  if (lower.some((g) => g.includes("family") || g.includes("animation"))) return "Family Watch";
  if (lower.some((g) => g.includes("comedy"))) return "Comedy / Feel-Good";
  if (lower.some((g) => g.includes("thriller") || g.includes("mystery") || g.includes("crime") || g.includes("horror"))) {
    return "Thriller / Suspense";
  }
  if (lower.some((g) => g.includes("action") || g.includes("sci-fi") || g.includes("science fiction") || g.includes("adventure"))) {
    return "Action / Sci-Fi";
  }
  return "Drama / Biopic";
}

function buildWhyWatch(mood, language, format, rating) {
  const scoreNote = rating >= 7.2 ? `Highly rated (${rating.toFixed(1)}/10 on TMDB) and ` : "";
  switch (mood) {
    case "Comedy / Feel-Good":
      return `${scoreNote}lighthearted, engaging ${language} ${format.toLowerCase()}—great for a relaxed, laugh-out-loud weekend watch.`;
    case "Thriller / Suspense":
      return `${scoreNote}gripping, serious ${language} ${format.toLowerCase()} packed with suspense—ideal for a Friday or Saturday night binge.`;
    case "Action / Sci-Fi":
      return `${scoreNote}high-energy ${language} ${format.toLowerCase()} with big-screen momentum—turn up the audio for weekend escapism.`;
    case "Family Watch":
      return `${scoreNote}crowd-pleasing ${language} ${format.toLowerCase()} with heart and entertainment that works across all ages.`;
    default:
      return `${scoreNote}compelling, serious ${language} ${format.toLowerCase()} driven by strong performances and memorable storytelling.`;
  }
}

function pickTrailerId(videos = []) {
  const yt = videos.filter((v) => v.site === "YouTube" && v.key && /^[a-zA-Z0-9_-]{11}$/.test(v.key));
  const officialTrailer = yt.find((v) => v.type === "Trailer" && v.official);
  if (officialTrailer) return officialTrailer.key;
  const anyTrailer = yt.find((v) => v.type === "Trailer");
  if (anyTrailer) return anyTrailer.key;
  const teaser = yt.find((v) => v.type === "Teaser");
  return teaser ? teaser.key : "";
}

function formatDuration(mediaType, details) {
  if (mediaType === "movie") {
    const mins = Number(details.runtime || 0);
    if (!mins) return "Feature Film";
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
  }
  const seasons = Number(details.number_of_seasons || 1);
  const eps = Number(details.number_of_episodes || 0);
  const sLabel = seasons === 1 ? "1 Season" : `${seasons} Seasons`;
  return eps > 0 ? `${sLabel} · ${eps} Episodes` : sLabel;
}

function trimIntro(overview) {
  const clean = String(overview || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Newly streaming this weekend—watch the trailer to preview the story.";
  if (clean.length <= 260) return clean;
  const cut = clean.slice(0, 255);
  const lastPeriod = cut.lastIndexOf(".");
  return lastPeriod > 120 ? cut.slice(0, lastPeriod + 1) : `${cut.trim()}...`;
}

async function discoverBucket({ mediaType, language, origLang, watchRegion, provider, limit, seenIds }) {
  const now = new Date();
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - 15);
  const cutoffIso = formatDateISO(cutoff);
  const todayIso = formatDateISO(now);

  const dateGteKey = mediaType === "movie" ? "primary_release_date.gte" : "first_air_date.gte";
  const dateLteKey = mediaType === "movie" ? "primary_release_date.lte" : "first_air_date.lte";

  const data = await tmdbFetch(`/discover/${mediaType}`, {
    language: "en-US",
    sort_by: "popularity.desc",
    with_original_language: origLang,
    watch_region: watchRegion,
    with_watch_providers: provider.id,
    with_watch_monetization_types: "flatrate",
    [dateGteKey]: cutoffIso,
    [dateLteKey]: todayIso,
    "vote_count.gte": origLang === "en" ? 45 : 8,
    "vote_average.gte": 6.0,
    page: 1
  });

  const picked = [];
  for (const row of data.results || []) {
    if (picked.length >= limit) break;
    const key = `${mediaType}-${row.id}`;
    if (seenIds.has(key)) continue;
    if (!row.overview || row.overview.trim().length < 30) continue;

    seenIds.add(key);

    try {
      const details = await tmdbFetch(`/${mediaType}/${row.id}`, {
        append_to_response: "credits,videos"
      });

      const title = (mediaType === "movie" ? details.title : details.name) || row.title || row.name;
      const dateStr = (mediaType === "movie" ? details.release_date : details.first_air_date) || "";
      const year = Number(dateStr.slice(0, 4)) || now.getUTCFullYear();
      const genres = (details.genres || []).map((g) => g.name).filter(Boolean).slice(0, 3);
      const cast = (details.credits?.cast || []).slice(0, 4).map((c) => c.name).filter(Boolean);
      const mood = classifyMood(genres);
      const youtubeEmbedId = pickTrailerId(details.videos?.results || []);
      const isComedy = mood === "Comedy / Feel-Good";
      const isSerious = mood === "Thriller / Suspense" || mood === "Drama / Biopic";

      const posterUrl = details.backdrop_path
        ? `https://image.tmdb.org/t/p/w780${details.backdrop_path}`
        : (details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : "");

      picked.push({
        id: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${year}`,
        title,
        year,
        platform: provider.platform,
        subPlatform: provider.subPlatform,
        language,
        format: mediaType === "movie" ? "Movie" : "Web Series",
        durationOrEpisodes: formatDuration(mediaType, details),
        mood,
        genres: genres.length > 0 ? genres : [isComedy ? "Comedy" : "Drama"],
        cast,
        keywords: [
          "new",
          String(year),
          isComedy ? "comedy" : "",
          isSerious ? "serious" : "",
          provider.subPlatform ? provider.subPlatform.toLowerCase() : ""
        ].filter(Boolean),
        intro: trimIntro(details.overview),
        whyWatch: buildWhyWatch(mood, language, mediaType === "movie" ? "Movie" : "Web Series", Number(details.vote_average || 0)),
        posterUrl,
        youtubeEmbedId,
        trailerSearchQuery: `${title} ${year} official trailer`
      });
    } catch (err) {
      console.warn(`Skipping ${key}: ${err.message}`);
    }
  }
  return picked;
}

async function discoverTheaterBucket({ language, origLang, region, limit, seenIds }) {
  const now = new Date();
  const minDate = new Date(now);
  minDate.setUTCDate(minDate.getUTCDate() - 35);
  const maxDate = new Date(now);
  maxDate.setUTCDate(maxDate.getUTCDate() + 10);

  const data = await tmdbFetch("/discover/movie", {
    language: "en-US",
    sort_by: "popularity.desc",
    region,
    with_original_language: origLang,
    with_release_type: "2|3",
    "release_date.gte": formatDateISO(minDate),
    "release_date.lte": formatDateISO(maxDate),
    page: 1
  });

  const todayIso = formatDateISO(now);
  const fmtShort = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
  const picked = [];

  for (const row of data.results || []) {
    if (picked.length >= limit) break;
    const key = `movie-${row.id}`;
    if (seenIds.has(key)) continue;
    if (!row.overview || row.overview.trim().length < 30) continue;

    seenIds.add(key);

    try {
      const details = await tmdbFetch(`/movie/${row.id}`, {
        append_to_response: "credits,videos"
      });

      const title = details.title || row.title;
      const dateStr = details.release_date || row.release_date || todayIso;
      const year = Number(dateStr.slice(0, 4)) || now.getUTCFullYear();
      const isUpcoming = dateStr > todayIso;
      const prettyDate = dateStr ? fmtShort.format(new Date(`${dateStr}T12:00:00Z`)) : "";
      const subPlatform = isUpcoming && prettyDate ? `Opens ${prettyDate}` : "Now Playing";
      const runtimeLabel = formatDuration("movie", details);
      const durationOrEpisodes = isUpcoming && prettyDate
        ? `Opens ${prettyDate} · Advance Tickets`
        : `${runtimeLabel} · Now Playing`;

      const genres = (details.genres || []).map((g) => g.name).filter(Boolean).slice(0, 3);
      const cast = (details.credits?.cast || []).slice(0, 4).map((c) => c.name).filter(Boolean);
      const mood = classifyMood(genres);
      const youtubeEmbedId = pickTrailerId(details.videos?.results || []);
      const isComedy = mood === "Comedy / Feel-Good";
      const isSerious = mood === "Thriller / Suspense" || mood === "Drama / Biopic";
      const posterUrl = details.backdrop_path
        ? `https://image.tmdb.org/t/p/w780${details.backdrop_path}`
        : (details.poster_path ? `https://image.tmdb.org/t/p/w500${details.poster_path}` : "");

      picked.push({
        id: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}-${year}`,
        title,
        year,
        platform: "In Theaters",
        subPlatform,
        language,
        format: "Movie",
        durationOrEpisodes,
        mood,
        genres: genres.length > 0 ? genres : [isComedy ? "Comedy" : "Drama"],
        cast,
        keywords: [
          "theater",
          "theatre",
          "cinema",
          "new",
          String(year),
          isComedy ? "comedy" : "",
          isSerious ? "serious" : "",
          isUpcoming ? "upcoming" : "now playing"
        ].filter(Boolean),
        intro: trimIntro(details.overview),
        whyWatch: isUpcoming
          ? `Opening soon in theaters (${prettyDate})—watch the trailer now and book seats early if you're planning a cinema outing.`
          : `Playing on the big screen right now—${buildWhyWatch(mood, language, "Movie", Number(details.vote_average || 0)).replace(/^[A-Z]/, c => c.toLowerCase())}`,
        posterUrl,
        youtubeEmbedId,
        trailerSearchQuery: `${title} ${year} official trailer`
      });
    } catch (err) {
      console.warn(`Skipping theater ${key}: ${err.message}`);
    }
  }
  return picked;
}

async function main() {
  const seenIds = new Set();
  const items = [];

  // Theatrical Releases (Now Playing & Opening Soon — 10 picks)
  const theaterPlan = [
    { language: "English", origLang: "en", region: "CA", limit: 5 },
    { language: "Hindi", origLang: "hi", region: "IN", limit: 3 },
    { language: "Tamil", origLang: "ta", region: "IN", limit: 2 }
  ];

  for (const bucket of theaterPlan) {
    try {
      const batch = await discoverTheaterBucket({ ...bucket, seenIds });
      items.push(...batch);
    } catch (err) {
      console.warn(`Theater bucket failed (${bucket.language}): ${err.message}`);
    }
  }

  const plan = [
    // English Movies (5)
    { mediaType: "movie", language: "English", origLang: "en", watchRegion: "CA", provider: PROVIDERS.netflix, limit: 2 },
    { mediaType: "movie", language: "English", origLang: "en", watchRegion: "CA", provider: PROVIDERS.prime, limit: 2 },
    { mediaType: "movie", language: "English", origLang: "en", watchRegion: "CA", provider: PROVIDERS.crave, limit: 1 },

    // English Web Series (5)
    { mediaType: "tv", language: "English", origLang: "en", watchRegion: "CA", provider: PROVIDERS.netflix, limit: 2 },
    { mediaType: "tv", language: "English", origLang: "en", watchRegion: "CA", provider: PROVIDERS.prime, limit: 1 },
    { mediaType: "tv", language: "English", origLang: "en", watchRegion: "CA", provider: PROVIDERS.appletv, limit: 2 },

    // Hindi Movies (5)
    { mediaType: "movie", language: "Hindi", origLang: "hi", watchRegion: "CA", provider: PROVIDERS.netflix, limit: 2 },
    { mediaType: "movie", language: "Hindi", origLang: "hi", watchRegion: "CA", provider: PROVIDERS.prime, limit: 2 },
    { mediaType: "movie", language: "Hindi", origLang: "hi", watchRegion: "IN", provider: PROVIDERS.zee5, limit: 1 },

    // Hindi Web Series (5)
    { mediaType: "tv", language: "Hindi", origLang: "hi", watchRegion: "CA", provider: PROVIDERS.netflix, limit: 2 },
    { mediaType: "tv", language: "Hindi", origLang: "hi", watchRegion: "CA", provider: PROVIDERS.prime, limit: 2 },
    { mediaType: "tv", language: "Hindi", origLang: "hi", watchRegion: "IN", provider: PROVIDERS.sonyliv, limit: 1 },

    // Tamil Movies (4)
    { mediaType: "movie", language: "Tamil", origLang: "ta", watchRegion: "CA", provider: PROVIDERS.netflix, limit: 2 },
    { mediaType: "movie", language: "Tamil", origLang: "ta", watchRegion: "CA", provider: PROVIDERS.prime, limit: 1 },
    { mediaType: "movie", language: "Tamil", origLang: "ta", watchRegion: "IN", provider: PROVIDERS.zee5, limit: 1 },

    // Tamil Web Series (3)
    { mediaType: "tv", language: "Tamil", origLang: "ta", watchRegion: "CA", provider: PROVIDERS.prime, limit: 1 },
    { mediaType: "tv", language: "Tamil", origLang: "ta", watchRegion: "IN", provider: PROVIDERS.zee5, limit: 1 },
    { mediaType: "tv", language: "Tamil", origLang: "ta", watchRegion: "IN", provider: PROVIDERS.sonyliv, limit: 1 }
  ];

  for (const bucket of plan) {
    try {
      const batch = await discoverBucket({ ...bucket, seenIds });
      items.push(...batch);
    } catch (err) {
      console.warn(`Bucket failed (${bucket.language} ${bucket.mediaType} ${bucket.provider.platform}): ${err.message}`);
    }
  }

  if (items.length < 12) {
    console.error(`Only fetched ${items.length} items (minimum 12 required). Keeping previous catalog.json.`);
    process.exit(1);
  }

  const now = new Date();
  const payload = {
    updatedAt: formatDateISO(now),
    edition: getWeekendEditionLabel(now),
    region: "CA",
    items
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(payload, null, 2) + "\n", "utf8");
  console.log(`Updated catalog.json with ${items.length} fresh picks for ${payload.edition}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
