# Dominion interface

The map carries the colour and detail of a printed atlas. Warm paper margins, dark ink and fine rules keep the surrounding controls legible against forests, coasts and national borders.

## Hierarchy

- The lobby puts world selection, live standings and the turn clock first. The practice board lets players replay four orders before signing up. Keep the live globe visible beside the invitation to play. Stack it above the headline on phones.
- The directory separates public play, existing memberships, creation and joining. Show invitation codes only to admins. Treat them as private information.
- During play, keep the clock, nation and seal action visible. Start with the map and orders open. Keep chat available in a collapsible rail. On phones, share one lower panel between chat and game controls.
- Order previews describe one scenario. State the assumption that other players hold, show conflicting orders next to the affected unit and keep actual outcomes in history.

## Visual language

Use Fraunces for the masthead and section titles, Manrope for controls and body text, and IBM Plex Mono for clocks, counts and shortcuts. Use the castle pennant in the masthead, loading screen and favicon. Leave the globe unframed and keep its original palette and labels. Only the lobby backdrop carries contours traced from Terra’s land regions.

The default Field Atlas palette lives in `src/client/styles.css`. Use warm white paper (`--paper`) and deep green ink (`--ink`), forest green (`--sea`) for primary actions and pale green (`--sea-wash`) for selections. Rust (`--rust`) marks active tabs, focus and the clock. The optional night theme preserves terrain and flag colours. Pair colour with text. Use fine rules, keep corners small and reserve shadows for elements floating over the map.

Use text labels for navigation and flat symbols for units and orders. Keep backgrounds plain. Use Lucide for utility actions and the Radix tabs component for the lesson selector. The globe displays actual game data. The lobby can project the same terrain raster onto a canvas when WebGL is unavailable. Pause rendering offscreen and respect reduced motion.

## Review

Check the landing page, world directory, founding flow and order selection at phone and desktop widths. Verify a move can be entered without aiming at a small map region. Test with a second account before changing membership or world switching.
