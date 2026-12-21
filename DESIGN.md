# Dominion interface

The map carries the colour and detail of a printed atlas. White margins, dark ink and fine rules keep the surrounding controls legible against forests, coasts and national borders.

## Hierarchy

- The lobby puts world selection, live standings and the turn clock first. The practice board lets players replay four orders before signing up. Keep the live globe visible beside the invitation to play. Stack it above the headline on phones.
- The directory separates public play, existing memberships, creation and joining. Show invitation codes only to admins. Treat them as private information.
- During play, keep the clock, nation and seal action visible. Start with the map and orders open. Keep chat available in a collapsible rail. On phones, share one lower panel between chat and game controls.
- Order previews describe one scenario. State the assumption that other players hold, show conflicting orders next to the affected unit and keep actual outcomes in history.

## Visual language

Use Manrope for page titles and controls and IBM Plex Mono for clocks and shortcuts. Use cobalt for primary actions, pale blue for selections and warm orange for forecast notices and focus outlines. Pair colour with text. Keep corners small and reserve shadows for elements floating over the map.

Use text labels for navigation and flat symbols for units and orders. Keep backgrounds plain. Use Lucide for utility actions and the Radix tabs component for the lesson selector. The globe displays actual game data. Pause rendering offscreen and respect reduced motion.

## Pixel theme

A Pixel/Atlas switch in the top bar turns on a pixel-art look (saved per browser, or `?theme=pixel` in the address). Atlas stays the default.

- The globe draws into a small render target and is copied to the canvas so each map pixel covers exactly 3 CSS pixels, rounded to whole device pixels. Borders are hard one-to-two-pixel lines, light falls in dithered steps and colours use a limited palette. Labels draw on their own coarse grid with no anti-aliasing.
- Text uses fonts built on a pixel grid, at whole multiples of it: Press Start 2P (8px grid) at 16, 24, 32, 40 or 56px for titles, Monocraft (9px grid) at 13.5px for everything else, 18px for lead text and clocks.
- Frames are 3px outlines drawn with box-shadows that leave the corner pixels out, with bevelled green buttons that press in. No rounded corners, gradients, blur or eased motion.

Rules live in src/client/pixel.css and the `uPixel` branch of the globe shader.

## Review

Check the landing page, world directory, founding flow and order selection at phone and desktop widths. Verify a move can be entered without aiming at a small map region. Test with a second account before changing membership or world switching.
