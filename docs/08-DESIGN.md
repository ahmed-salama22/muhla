# 08 · Design: porting the prototype

The prototype in `prototype/` is approved. The goal is **the same product, now on real data** — not a redesign.

## Source files

- `prototype/index.html` — all CSS (inside `<style>`) and the shell markup.
- `prototype/ds/colors_and_type.css` — design tokens (DS 3.0: Figtree, slate scale, primary `#456EB2`, semantic badge colors) and the Font Awesome 6 import.
- `prototype/app.js` — every screen as a render function (`pHome`, `pSearch`, `pRepository`, `pRenewals`, `pObligations`, `pVendors`, `pReports`, `pAgents`, `pKb`, `pSaved`, `pIntegrations`), drawers (`evDrawer`, `oblDrawer`, `vendorDrawer`, `agentDrawer`), modals (`rulesModal`, `uploadModal`), the viewer (`renderViewer`, `extracted`) and the assistant (`renderAsst`, `brief`). Read the function for the screen you're building; copy its structure, class names, labels and empty states.
- `prototype/data.js` — sample data (now in `samples/expected.json`).

## Rules

1. **CSS**: move the `<style>` block of `index.html` into `src/app/globals.css` unchanged, and import `ds/colors_and_type.css` before it. Keep class names (`card`, `ph`, `btn btn-primary`, `badge b-warn`, `twrap`, `kpis`, `drawer`, `asst`, `viewer`, `yeargrid`, `tl`, `modesw`, `askhero`, `qchip`, `res`, `understood`, …). Don't convert to Tailwind or CSS-in-JS.
2. **Fonts**: load Figtree with `next/font/google` and map it to the token variable the DS uses; add an Arabic font (Noto Naskh Arabic or IBM Plex Sans Arabic) for `[lang="ar"]`.
3. **Icons**: Font Awesome 6 free via the `@fortawesome/fontawesome-free` package CSS (not the CDN), same icon names as the prototype.
4. **Components**: one React component per repeated piece — `Badge`, `TrustBadge`, `Cite`, `StatusBadge`, `Kpi`, `Bars`, `DataTable`, `Drawer`, `Modal`, `Toast`, `EmptyState`, `PageHeader`, `ModeSwitch`, `AskHero`, `ChipRow`. Markup identical to the prototype's HTML strings.
5. **Behavior** comes from the prototype's `data-act` handlers: map each to a React handler or a link. Drawers and modals stay overlays (one host in the layout). The viewer is a full-screen overlay that also has its own route `/documents/[id]?clause=<id>` so citations can deep-link.
6. **Loading states**: the prototype's typing dots for AI; skeleton rows for tables; per-step progress in upload.
7. **Not found / empty**: copy the prototype text exactly.
8. **Arabic**: wrap Arabic text in `<span lang="ar" dir="rtl">`. Bilingual clauses show English then Arabic, as `.cl .ar` does.
9. **Responsiveness**: the prototype targets ≥1280 px wide (desktop app). Keep that; below 1280 px allow horizontal scroll, as the prototype's `.stage` does.
10. **No new visual ideas** without asking: same colors, spacing, radius, shadows, sizes.

## What changes from the prototype

- Remove the "Prototype controls" panel and gutter buttons. Move "View as" and "Reset demo data" into the user menu at the bottom of the nav.
- The brand stays the text wordmark "Mohla" with the file-signature icon.
- Everything that read `window.MOHLA` now calls the API (`04-API.md`). Use server components to load page data and client components for interaction.
- Numbers and dates come from the server already formatted with the shared helpers (`src/lib/format.ts`) so server and client match.

## Check visually

After each UI task, open the prototype and the new page side by side at 1440×900 and compare. Playwright can screenshot both: `tests/e2e/visual.spec.ts` saves `tests/screens/<page>-proto.png` and `<page>-app.png` for a person to compare (no pixel assertions).
