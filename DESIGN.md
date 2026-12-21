# Dominion interface

The interface is another piece of the map. It uses the globe's own flat colours, its dark ink lines and nothing the globe doesn't have: no gradients, glows, blurred shadows or tinted glass.

## Hierarchy

- The lobby puts world selection, live standings and the turn clock first. The practice board lets players replay four orders before signing up. Keep the live globe visible beside the invitation to play. Stack it above the headline on phones.
- The directory separates public play, existing memberships, creation and joining. Show invitation codes only to admins. Treat them as private information.
- During play, keep the clock, nation and seal action visible. Start with the map and orders open. Keep chat available in a collapsible rail. On phones, share one lower panel between chat and game controls.
- Order previews describe one scenario. State the assumption that other players hold, show conflicting orders next to the affected unit and keep actual outcomes in history.

## Visual language

**One rule for controls.** Things you can press are counters: a flat face, an ink outline and a thick bottom edge. Pressing pushes the face down onto its edge. Everything else lies flat. Don't give a panel, a card or a label an edge, and don't leave a button without one unless it sits in a list or a toolbar.

**Colour carries meaning.** Tokens live in `src/client/styles.css`; the look lives in `src/client/terra.css`, which loads last.

- Ink `#16202b` for text and outlines, white for paper, sky `#a9dcec` for the page around the globe. Sand `#f3dda3`, plain `#d5e7bd` and leaf `#7dbe8c` fill the lobby bands, divided by region borders (`Border.tsx`) in place of straight rules.
- Cobalt `#2158b0` is the primary action. Red `#c23a24` seals orders or destroys something. Yellow `#fad266` means picked, here or on the map.
- Orders keep one colour each on the button, the list and the arrow: move `#d3432c`, support `#2a8a5a`, convoy `#2158b0`, hold `#fad266`.
- The night theme is deep water navy. Flags and terrain keep their colours. Always pair colour with text.

**Type.** Gabarito for headings, buttons and numbers; Sofia Sans for text. No monospace, no capitals for labels and no eyebrow above every heading.

**Units.** Every unit of every era has its own drawing in `src/client/unitart.ts`, shared by the globe, the order list, the lobby and the manual. The outline says where a unit moves: square on land, circle at sea, hexagon in the air. The field is the nation's colour, and a gold rim marks your own. A test fails if a unit has no drawing or shares one.

**Motion.** Movement answers something the player did. Presses take about 35 ms to go down and 260 ms to spring back; changes of state stay under 350 ms. Picking a unit makes it hop on the globe, giving an order rings its target, and sealing stamps the button. Nothing loops for decoration, except for the slowly turning lobby globe, which can be paused. Respect reduced motion.

Use Lucide for utility actions and Radix tabs for the lesson selector. The lobby can project the terrain onto a canvas when WebGL is unavailable. Pause rendering offscreen.

## Review

Check the landing page, world directory, founding flow and order selection at phone and desktop widths. Verify a move can be entered without aiming at a small map region. Test with a second account before changing membership or world switching.
