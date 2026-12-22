# Dominion interface

The globe carries the colour. The interface around it stays quiet: white paper, one pale sea tint, ink and cobalt, with flat fills and thin outlines. No gradients, glows, blurred shadows or tinted glass.

## Hierarchy

- The lobby puts world selection, live standings and the turn clock first. The practice board lets players replay four orders before signing up. Keep the live globe visible beside the invitation to play. Stack it above the headline on phones.
- The directory separates public play, existing memberships, creation and joining. Show invitation codes only to admins. Treat them as private information.
- During play, keep the clock, nation and seal action visible. Start with the map and orders open. Keep chat available in a collapsible rail. On phones, share one lower panel between chat and game controls.
- Order previews describe one scenario. State the assumption that other players hold, show conflicting orders next to the affected unit and keep actual outcomes in history.

## Visual language

**One rule for controls.** Buttons have a flat face, a thin outline and a 2px bottom edge, and go down onto it when pressed. Everything else lies flat. Don't give a panel, a card or a label an edge.

**Few colours, each with one job.** Tokens live in `src/client/styles.css`; the look lives in `src/client/terra.css`, which loads last.

- Ink `#16202b` for text, slate `#40505e` for outlines, white for paper, pale sea tints `#d3e6ec` and `#f0f5f7` for the page around the globe and alternate sections.
- Cobalt `#24549c` is the primary action, the active order and progress. Yellow `#f3d98f` means picked, here or on the map. Red `#b23f2c` seals orders, destroys something or warns.
- Arrows on the map and the small marks in the order list keep one muted colour per order: move `#b8452f`, support `#3b7d5b`, convoy `#24549c`, hold `#f3d98f`. Don't use them elsewhere.
- Nation colours appear only on flags, tokens and the map. Units shown outside a game are cobalt.
- The night theme is deep water navy. Always pair colour with text.

**Type.** Gabarito for headings, buttons and numbers; Sofia Sans for text. No monospace, no capitals for labels and no eyebrow above every heading.

**Units.** Every unit of every era has its own drawing in `src/client/unitart.ts`, shared by the globe, the order list, the lobby and the manual. The outline says where a unit moves: square on land, circle at sea, hexagon in the air. The field is the nation's colour, and a gold rim marks your own. A test fails if a unit has no drawing or shares one.

**Flags.** Patterns and emblems are flat shapes in `src/client/flagart.tsx`; their names and the colour rules are in `src/shared/flags.ts`. Emblems are solid so they still read at 18px in chat, and get an ink outline only when they are close in colour to what is behind them. In the maker, show choices as pictures, never as words in a dropdown. A test fails if a pattern or emblem has no drawing.

**Motion.** A press goes down in 35 ms and returns in 160 ms without bouncing. A click on the map opens one thin ring. Pages appear at once, panels fade in under 250 ms, and the lessons and replays move units because that is what they explain. Nothing else moves by itself except the slowly turning lobby globe, which can be paused. Don't add bounces, hops, stamps or hover lifts. Respect reduced motion.

**Lessons.** The four orders on the landing page play on a real corner of Terra (`src/client/lessonmap.json`, cut from the map by `scripts/build-lesson-map.ts`) with the game's own tokens and arrows. Each frame in `Lessons.tsx` is drawn from one clock, and the written steps follow it. Units travel along their arrows; they don't tilt, wobble or bounce.

Use Lucide for utility actions and Radix tabs for the lesson selector. The lobby can project the terrain onto a canvas when WebGL is unavailable. Pause rendering offscreen.

## Review

Check the landing page, world directory, founding flow and order selection at phone and desktop widths. Verify a move can be entered without aiming at a small map region. Test with a second account before changing membership or world switching.
