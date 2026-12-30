# Tapeout floorplanner

A browser puzzle game about chip floorplanning. Place CPU, SRAM, DDR, PCIe and other blocks on a die, follow the connectivity, pass every rule and tape out.

![A chip with a GPU block above its empty slot, and three star goal meters](poster.png)

## Play

Open `index.html` in a browser. There is nothing to install or build. It works on desktop and phones.

- Drag a block from the tray onto the die, or tap it and then tap where it goes.
- `R` rotates, `F` mirrors, arrow keys nudge, `Ctrl+Z` undoes, `Delete` returns a block to the tray.
- Pinch, or use the buttons under the die, to zoom.

## Levels

There are 20 levels with up to three stars each:

- 1 to 3: packing, connectivity and odd shapes
- 4 to 7: pad ring, DDR and PCIe edges, macro channels
- 8 to 10: congestion, heat and a full SoC
- 11 to 14: voltage islands, power gating, clock skew and clock crossing
- 15 and 16: repeated cores and symmetry
- 17 to 20: chiplets and die-to-die links

Wire length, congestion, heat and skew are simplified for the puzzle. They are not signoff numbers.

## Files

- `index.html`: the interface
- `engine.js`: level data, rule checks and hint layouts

If you change a level's blocks, die or rules, update its entry in `REF` in `engine.js` too, because hints use it.

Built with Claude.
