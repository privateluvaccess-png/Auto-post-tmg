# Changelog

## 1.1.0 - Website Automation
- New feature, laid out like YouTube Automation: `src/modules/website/`, `src/repositories/website.repository.js`, `src/bot/callbacks/website*.js`, started from `workers/index.js`.
- WordPress (API / RSS / Atom / sitemap) -> free AI (Gemini, Groq backup) -> Blogger. Modes: automatic, draft only (default), ask first.
- Migration 003 (tables start with `website_`). New dependencies: cheerio, fast-xml-parser, sanitize-html.

## 1.0.0 - Complete application
- Admin dashboard (inline keyboard) with all 15 menu items.
- Uploads: single, albums, bulk; duplicate detection; automatic numbering; live progress message.
- Library, collections, manual/automatic assignment (range, unassigned, copy).
- Multiple channels with independent collections, interval, caption/link/button, order, loop, bot auto-delete.
- Scheduler with persistent progress, DB worker locks, duplicate-slot protection, retries, rate-limit handling, error classification.
- Monitoring: owner alerts, watchdog, /health, system status, error logs.
- Migration 002 (numbers, admin_states, atomic SQL functions). Tests for core logic.

## 0.1.0 - Phase 1: Foundation
- Folder structure, schema (migration 001), config, logging, retry, auth, health endpoint.
