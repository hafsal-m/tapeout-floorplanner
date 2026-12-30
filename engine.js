// Floorplanning rules engine and level data. No DOM access, so it can be tested in Node.
// Directions: 0 north, 1 east, 2 south, 3 west.
const DIR = ['north', 'east', 'south', 'west'];

// part: [id, name, kind, shape, options]
//   shape: "WxH" or rows of X and .     options: bump = side of the package bumps (PHYs), pin = side of the pins (macros), q = power
//          dom = the voltage island or clock domain it belongs to, named in the level's doms
// dies: [x, y, width, height] of each chiplet; cells outside every die are the gap between them
// net:  [from, to, bus width, longest length allowed (optional)]
const LEVELS = [
  { name: 'First silicon', size: [8, 6],
    brief: 'Fit all four partitions on the die without overlaps. Drag a block from the tray, and rotate it if it does not fit.',
    why: 'Die area is money: a smaller die means more chips on every wafer.',
    parts: [['cpu', 'CPU', 'cpu', '4x4'], ['gpu', 'GPU', 'gpu', '3x4'], ['ram', 'SRAM', 'mem', '2x4'], ['io', 'IO', 'logic', '3x2']],
    nets: [], rules: [], goals: [{ m: 'moves', max: 6 }, { m: 'free', min: 6 }] },

  { name: 'Follow the wires', size: [12, 9],
    brief: 'Thick lines are wide buses. Keep heavily connected blocks close so the total wire stays inside the budget.',
    why: 'Long wires cost delay, power and routing tracks. Connectivity drives the floorplan.',
    parts: [['cpu', 'CPU', 'cpu', '4x4'], ['l2', 'L2 cache', 'mem', '4x3'], ['ram', 'SRAM', 'mem', '4x4'], ['dma', 'DMA', 'logic', '3x2'], ['uart', 'UART', 'logic', '2x2']],
    nets: [['cpu', 'l2', 8], ['l2', 'ram', 6], ['dma', 'ram', 4], ['cpu', 'dma', 2], ['uart', 'dma', 1]],
    rules: [{ t: 'wl', max: 110 }], goals: [{ m: 'wl', max: 95 }, { m: 'wl', max: 84 }] },

  { name: 'Odd shapes', size: [10, 8],
    brief: 'Partitions are not always rectangles. Nest the L and T shapes: only 15% of this die is spare.',
    why: 'Rectilinear partitions recover area that would be stranded between rectangles.',
    parts: [['cpu', 'CPU', 'cpu', ['XXXXX', 'XXXXX', 'XX...', 'XX...']], ['gpu', 'GPU', 'gpu', ['XXXXXX', 'XXXXXX', '..XX..', '..XX..']],
      ['dsp', 'DSP', 'logic', ['XXXX', 'XXXX', 'XX..', 'XX..']], ['l2', 'L2', 'mem', '4x3'], ['ram', 'SRAM', 'mem', '4x2'], ['vid', 'Video', 'logic', '3x2']],
    nets: [['cpu', 'l2', 6], ['gpu', 'ram', 4], ['dsp', 'l2', 3], ['vid', 'gpu', 3], ['cpu', 'ram', 2]],
    rules: [], goals: [{ m: 'wl', max: 95 }, { m: 'free', min: 8 }] },

  { name: 'Pad ring', size: [15, 12], ring: 1,
    brief: 'Pads live in the ring at the die edge and turn to fit whichever side you drop them on. Put each one near the logic it serves, and the two power pads on opposite sides.',
    why: 'Pads connect to the package. Spreading power pads around the die keeps voltage drop even.',
    parts: [['cpu', 'CPU', 'cpu', '5x4'], ['ram', 'SRAM', 'mem', '4x4'], ['per', 'Periph', 'logic', '5x3'], ['usbc', 'USB ctrl', 'logic', '3x3'], ['pll', 'PLL', 'ana', '2x2'],
      ['gpio', 'GPIO', 'pad', '4x1'], ['usb', 'USB', 'pad', '3x1'], ['clk', 'CLK', 'pad', '2x1'], ['v1', 'VDD 1', 'pwr', '2x1'], ['v2', 'VDD 2', 'pwr', '2x1']],
    nets: [['cpu', 'ram', 8], ['cpu', 'per', 4], ['gpio', 'per', 5], ['usb', 'usbc', 6], ['usbc', 'per', 3], ['clk', 'pll', 4], ['pll', 'cpu', 3], ['v1', 'cpu', 1], ['v2', 'ram', 1]],
    rules: [{ t: 'opp', a: 'v1', b: 'v2' }], goals: [{ m: 'wl', max: 135 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'DDR on the shore', size: [15, 12], ring: 1,
    brief: 'The DDR PHY must sit on the east or west edge with its bumps facing out, and the memory controller must touch it.',
    why: 'Memory signals leave through one side of the package, so the PHY takes that shoreline first and everything else follows.',
    parts: [['phy', 'DDR PHY', 'phy', '7x2', { bump: 0 }], ['mc', 'Mem ctrl', 'logic', '5x2'], ['cpu', 'CPU', 'cpu', '5x4'], ['l2', 'L2 cache', 'mem', '4x4'], ['dma', 'DMA', 'logic', '3x3'],
      ['per', 'Periph', 'logic', '4x2'], ['gpio', 'GPIO', 'pad', '4x1'], ['clk', 'CLK', 'pad', '2x1']],
    nets: [['phy', 'mc', 10], ['mc', 'l2', 8], ['cpu', 'l2', 8], ['dma', 'mc', 4], ['per', 'dma', 2], ['gpio', 'per', 4], ['clk', 'cpu', 2]],
    rules: [{ t: 'side', id: 'phy', sides: [1, 3] }, { t: 'touch', a: 'phy', b: 'mc' }], goals: [{ m: 'wl', max: 125 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'PCIe lanes', size: [16, 13], ring: 1,
    brief: 'PCIe may only use the north or south edge, at least two cells from any corner. DDR still needs east or west. Both controllers must touch their PHY.',
    why: 'High-speed serial lanes need short, matched escape routes in the package, which corners do not give.',
    parts: [['pphy', 'PCIe PHY', 'phy', '6x2', { bump: 2 }], ['pc', 'PCIe ctrl', 'logic', '4x2'], ['phy', 'DDR PHY', 'phy', '7x2', { bump: 0 }], ['mc', 'Mem ctrl', 'logic', '5x2'],
      ['cpu', 'CPU', 'cpu', ['XXXXX', 'XXXXX', 'XXXXX', 'XXX..']], ['l2', 'L2 cache', 'mem', '4x4'], ['dma', 'DMA', 'logic', '3x3'], ['gpio', 'GPIO', 'pad', '4x1'], ['clk', 'CLK', 'pad', '2x1']],
    nets: [['pphy', 'pc', 10], ['phy', 'mc', 10], ['pc', 'dma', 6], ['dma', 'mc', 6], ['mc', 'l2', 8], ['cpu', 'l2', 8], ['gpio', 'cpu', 2], ['clk', 'cpu', 2], ['pc', 'l2', 2]],
    rules: [{ t: 'side', id: 'pphy', sides: [0, 2], corner: 2 }, { t: 'touch', a: 'pphy', b: 'pc' }, { t: 'side', id: 'phy', sides: [1, 3] }, { t: 'touch', a: 'phy', b: 'mc' }],
    goals: [{ m: 'wl', max: 185 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Macro channels', size: [15, 11],
    brief: 'Memory macros need a one-cell channel between them. Their pins, the gold ticks, must not face the die edge or sit against another macro.',
    why: 'Routes and buffers must reach every macro pin. Macros packed too tightly leave no way in.',
    parts: [['m1', 'SRAM 1', 'mem', '4x3', { pin: 0 }], ['m2', 'SRAM 2', 'mem', '4x3', { pin: 0 }], ['m3', 'SRAM 3', 'mem', '4x3', { pin: 0 }], ['m4', 'SRAM 4', 'mem', '4x3', { pin: 0 }], ['rom', 'ROM', 'mem', '3x3', { pin: 2 }],
      ['cpu', 'CPU', 'cpu', '5x4'], ['dsp', 'DSP', 'logic', ['XXXX', 'XXXX', 'XX..']]],
    nets: [['cpu', 'm1', 6], ['cpu', 'm2', 6], ['dsp', 'm3', 6], ['dsp', 'm4', 6], ['rom', 'cpu', 3], ['cpu', 'dsp', 5]],
    rules: [{ t: 'macro', n: 1 }, { t: 'pins' }], goals: [{ m: 'wl', max: 100 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Traffic jam', size: [16, 12],
    brief: 'Ten blocks with buses that want to cross. Watch the congestion view: each bus spreads over the empty cells between its blocks. Crossing another block uses double the tracks, and a memory three times, so leave channels.',
    why: 'Each area has a fixed number of routing tracks. The shortest floorplan can still be unroutable.',
    view: 'cong',
    parts: [['cpu', 'CPU', 'cpu', '4x4'], ['gpu', 'GPU', 'gpu', ['XXXXX', 'XXXXX', 'XXX..', 'XXX..']], ['noc', 'NoC', 'noc', '6x2'], ['l2', 'L2', 'mem', '4x3'], ['r0', 'SRAM 0', 'mem', '3x3'], ['r1', 'SRAM 1', 'mem', '3x3'],
      ['vid', 'Video', 'logic', '4x2'], ['isp', 'ISP', 'logic', '3x3'], ['dma', 'DMA', 'logic', '3x2'], ['sec', 'Crypto', 'logic', '2x3']],
    nets: [['cpu', 'l2', 8], ['l2', 'noc', 6], ['gpu', 'noc', 8], ['gpu', 'r0', 6], ['r1', 'noc', 6], ['vid', 'r1', 4], ['isp', 'vid', 5], ['isp', 'noc', 4], ['dma', 'noc', 4], ['dma', 'r0', 3], ['sec', 'cpu', 3], ['sec', 'dma', 3], ['cpu', 'gpu', 3]],
    rules: [{ t: 'cong', max: 100 }], goals: [{ m: 'cong', max: 70 }, { m: 'wl', max: 300 }], cap: 3 },

  { name: 'Hot and quiet', size: [17, 13], ring: 1,
    brief: 'CPU and GPU run hot, so keep three cells between them. The PLL and ADC are sensitive: keep two cells between them and the CPU, GPU or DDR PHY.',
    why: 'Hot spots throttle the chip, and switching noise couples into analog circuits through the substrate.',
    view: 'heat',
    parts: [['cpu', 'CPU', 'cpu', '5x4', { q: 10 }], ['gpu', 'GPU', 'gpu', '5x5', { q: 12 }], ['l2', 'L2 cache', 'mem', '5x3', { q: 2 }], ['phy', 'DDR PHY', 'phy', '6x2', { bump: 0, q: 3 }], ['mc', 'Mem ctrl', 'logic', '4x2', { q: 1.5 }],
      ['pll', 'PLL', 'ana', '2x2', { q: .3 }], ['adc', 'ADC', 'ana', '3x2', { q: .3 }], ['sen', 'Sensor', 'logic', '3x3', { q: .8 }], ['ain', 'Analog in', 'pad', '3x1'], ['clk', 'CLK', 'pad', '2x1']],
    nets: [['cpu', 'l2', 8], ['gpu', 'l2', 8], ['l2', 'mc', 8], ['mc', 'phy', 10], ['adc', 'sen', 4], ['sen', 'l2', 2], ['pll', 'cpu', 2], ['clk', 'pll', 4], ['ain', 'adc', 6]],
    rules: [{ t: 'side', id: 'phy', sides: [1, 3] }, { t: 'touch', a: 'phy', b: 'mc' }, { t: 'gap', a: ['cpu'], b: ['gpu'], n: 3 }, { t: 'gap', a: ['pll', 'adc'], b: ['cpu', 'gpu', 'phy'], n: 2 }],
    goals: [{ m: 'heat', max: 90 }, { m: 'wl', max: 210 }], cap: 3 },

  { name: 'SoC tapeout', size: [20, 15], ring: 1,
    brief: 'Everything at once: two DDR channels, PCIe, analog, pads and timing. A line that shows two numbers is a critical path: its length, then its limit.',
    why: 'Real floorplans trade every rule against the others, usually through many iterations before tapeout.',
    parts: [['cpu', 'CPU', 'cpu', '5x5', { q: 11 }], ['gpu', 'GPU', 'gpu', '6x4', { q: 12 }], ['npu', 'NPU', 'npu', ['XXXXX', 'XXXXX', 'XXX..', 'XXX..'], { q: 6 }], ['noc', 'NoC', 'noc', '7x2', { q: 2 }], ['slc', 'SLC', 'mem', '4x3', { q: 1 }],
      ['d0', 'DDR 0', 'phy', '6x2', { bump: 0, q: 3 }], ['mc0', 'MC 0', 'logic', '4x2', { q: 1 }], ['d1', 'DDR 1', 'phy', '6x2', { bump: 0, q: 3 }], ['mc1', 'MC 1', 'logic', '4x2', { q: 1 }],
      ['pphy', 'PCIe', 'phy', '5x2', { bump: 2, q: 2 }], ['pc', 'PCIe ctrl', 'logic', '4x2', { q: 1 }], ['pll', 'PLL', 'ana', '2x2', { q: .3 }], ['usbc', 'USB ctrl', 'logic', '3x2', { q: .5 }],
      ['usb', 'USB', 'pad', '3x1'], ['clk', 'CLK', 'pad', '2x1'], ['gpio', 'GPIO', 'pad', '4x1']],
    nets: [['cpu', 'noc', 8, 6], ['gpu', 'noc', 8], ['npu', 'noc', 6], ['slc', 'noc', 8, 5], ['mc0', 'noc', 6], ['mc1', 'noc', 6], ['d0', 'mc0', 10], ['d1', 'mc1', 10], ['pphy', 'pc', 8], ['pc', 'noc', 4],
      ['usb', 'usbc', 5], ['usbc', 'noc', 2], ['clk', 'pll', 4], ['pll', 'cpu', 2, 9], ['gpio', 'usbc', 2]],
    rules: [{ t: 'side', id: 'd0', sides: [1, 3] }, { t: 'touch', a: 'd0', b: 'mc0' }, { t: 'side', id: 'd1', sides: [1, 3] }, { t: 'touch', a: 'd1', b: 'mc1' }, { t: 'side', id: 'pphy', sides: [0, 2], corner: 2 }, { t: 'touch', a: 'pphy', b: 'pc' },
      { t: 'gap', a: ['cpu'], b: ['gpu'], n: 2 }, { t: 'gap', a: ['pll'], b: ['cpu', 'gpu', 'd0', 'd1', 'pphy'], n: 1 }],
    goals: [{ m: 'wl', max: 420 }, { m: 'cong', max: 70 }, { m: 'heat', max: 90 }], cap: 3 },

  { name: 'Voltage islands', size: [14, 10],
    brief: 'Blocks tagged A run at low voltage, blocks tagged B at high voltage. Each group must form one connected island, even though some buses pull them apart.',
    why: 'Each voltage needs its own power grid, and every signal that changes island needs a level shifter.',
    doms: { A: 'low-voltage', B: 'high-voltage' },
    parts: [['cpu', 'CPU', 'cpu', '4x4', { dom: 'B' }], ['gpu', 'GPU', 'gpu', '5x3', { dom: 'B' }], ['l2', 'L2', 'mem', '4x3', { dom: 'B' }], ['dsp', 'DSP', 'logic', '4x2', { dom: 'A' }], ['sen', 'Sensor', 'logic', '3x3', { dom: 'A' }],
      ['ram', 'SRAM', 'mem', '3x3', { dom: 'A' }], ['aud', 'Audio', 'logic', '2x3', { dom: 'A' }], ['noc', 'NoC', 'noc', '6x2']],
    nets: [['cpu', 'l2', 8], ['gpu', 'l2', 6], ['l2', 'noc', 6], ['dsp', 'noc', 4], ['sen', 'cpu', 4], ['dsp', 'gpu', 3], ['ram', 'dsp', 6], ['aud', 'dsp', 3], ['sen', 'ram', 3]],
    rules: [{ t: 'island', dom: 'A' }, { t: 'island', dom: 'B' }], goals: [{ m: 'wl', max: 185 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Power gating', size: [17, 13], ring: 1,
    brief: 'Three islands now, and each has its own supply pad in the ring. The pad must touch a block of the island it feeds.',
    why: 'Switched islands save leakage when idle, while the always-on island stays awake to restart them.',
    doms: { A: 'always-on', B: 'switched', C: 'high-performance' },
    parts: [['pmu', 'PMU', 'ana', '2x3', { dom: 'A' }], ['rtc', 'RTC', 'logic', '2x2', { dom: 'A' }], ['aon', 'Wake', 'logic', '3x2', { dom: 'A' }], ['isp', 'ISP', 'logic', '4x3', { dom: 'B' }], ['vid', 'Video', 'logic', '4x2', { dom: 'B' }], ['dma', 'DMA', 'logic', '3x2', { dom: 'B' }],
      ['cpu', 'CPU', 'cpu', '5x4', { dom: 'C' }], ['l2', 'L2', 'mem', '4x3', { dom: 'C' }], ['noc', 'NoC', 'noc', '5x2'], ['va', 'V-A', 'pwr', '2x1'], ['vb', 'V-B', 'pwr', '2x1'], ['vc', 'V-C', 'pwr', '3x1'], ['gpio', 'GPIO', 'pad', '3x1']],
    nets: [['cpu', 'l2', 8], ['l2', 'noc', 6], ['isp', 'noc', 5], ['vid', 'isp', 4], ['dma', 'noc', 4], ['dma', 'vid', 3], ['aon', 'pmu', 3], ['rtc', 'aon', 2], ['pmu', 'cpu', 3], ['aon', 'noc', 2], ['gpio', 'aon', 4]],
    rules: [{ t: 'island', dom: 'A' }, { t: 'island', dom: 'B' }, { t: 'island', dom: 'C' }, { t: 'feed', id: 'va', dom: 'A' }, { t: 'feed', id: 'vb', dom: 'B' }, { t: 'feed', id: 'vc', dom: 'C' }],
    goals: [{ m: 'wl', max: 185 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Clock skew', size: [16, 13], ring: 1,
    brief: 'Every block tagged A takes its clock from the PLL. Their distances to the PLL may differ by at most three cells, so arrange them around it.',
    why: 'If the clock edge reaches one block much later than another, data arrives at the wrong time.',
    doms: { A: 'core-clock' },
    parts: [['pll', 'PLL', 'ana', '2x2'], ['cpu', 'CPU', 'cpu', '4x4', { dom: 'A' }], ['l2', 'L2', 'mem', '4x3', { dom: 'A' }], ['noc', 'NoC', 'noc', '4x2', { dom: 'A' }], ['dsp', 'DSP', 'logic', '3x3', { dom: 'A' }], ['vid', 'Video', 'logic', '3x2', { dom: 'A' }],
      ['ram', 'SRAM', 'mem', '3x3', { dom: 'A' }], ['clk', 'CLK', 'pad', '2x1'], ['gpio', 'GPIO', 'pad', '4x1']],
    nets: [['clk', 'pll', 4], ['cpu', 'l2', 8], ['l2', 'noc', 6], ['dsp', 'noc', 4], ['dsp', 'ram', 5], ['vid', 'noc', 4], ['vid', 'ram', 2], ['gpio', 'vid', 3]],
    rules: [{ t: 'skew', dom: 'A', id: 'pll', n: 3 }], goals: [{ m: 'wl', max: 155 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Clock crossing', size: [19, 13], ring: 1,
    brief: 'Two clocks, two PLLs. Keep skew low inside each domain, and put the FIFO where it touches a block from both.',
    why: 'Data that changes clock domain must pass through a synchroniser, which belongs right on the boundary.',
    doms: { A: 'core-clock', B: 'memory-clock' },
    parts: [['p0', 'PLL A', 'ana', '2x2'], ['p1', 'PLL B', 'ana', '2x2'], ['cpu', 'CPU', 'cpu', '4x4', { dom: 'A' }], ['l2', 'L2', 'mem', '4x3', { dom: 'A' }], ['npu', 'NPU', 'npu', '4x3', { dom: 'A' }], ['mc', 'Mem ctrl', 'logic', '5x2', { dom: 'B' }], ['ram', 'SRAM', 'mem', '3x3', { dom: 'B' }],
      ['dma', 'DMA', 'logic', '3x2', { dom: 'B' }], ['fifo', 'FIFO', 'noc', '3x1'], ['phy', 'DDR PHY', 'phy', '7x2', { bump: 0 }], ['clk', 'CLK', 'pad', '2x1']],
    nets: [['cpu', 'l2', 8], ['npu', 'l2', 6], ['l2', 'fifo', 8], ['fifo', 'mc', 8], ['mc', 'phy', 10], ['ram', 'dma', 5], ['dma', 'mc', 5], ['clk', 'p0', 3], ['clk', 'p1', 3]],
    rules: [{ t: 'skew', dom: 'A', id: 'p0', n: 2 }, { t: 'skew', dom: 'B', id: 'p1', n: 2 }, { t: 'feed', id: 'fifo', dom: 'A' }, { t: 'feed', id: 'fifo', dom: 'B' }, { t: 'side', id: 'phy', sides: [1, 3] }, { t: 'touch', a: 'phy', b: 'mc' }],
    goals: [{ m: 'wl', max: 205 }, { m: 'cong', max: 70 }], cap: 6 },

  { name: 'Four of a kind', size: [18, 12],
    brief: 'Four copies of one core. They may be mirrored but not turned relative to each other, and they must line up in one row or column. Each needs a short path to the NoC.',
    why: 'A hardened core is laid out once and stamped many times. Transistor gates all run one way, so copies can flip but not turn.',
    parts: [...[0, 1, 2, 3].map(i => ['c' + i, 'Core ' + i, 'cpu', '3x4']), ['l3', 'L3', 'mem', '6x3'], ['noc', 'NoC', 'noc', '9x2'], ['mc', 'Mem ctrl', 'logic', '4x2'], ['gpu', 'GPU', 'gpu', '5x3'], ['io', 'IO hub', 'logic', '3x3']],
    nets: [...[0, 1, 2, 3].map(i => ['c' + i, 'noc', 5, 8]), ['l3', 'noc', 10], ['mc', 'l3', 6], ['gpu', 'noc', 6], ['io', 'noc', 3], ['io', 'mc', 2]],
    rules: [{ t: 'copy', ids: ['c0', 'c1', 'c2', 'c3'], what: 'cores' }, { t: 'row', ids: ['c0', 'c1', 'c2', 'c3'], what: 'Cores' }], goals: [{ m: 'wl', max: 265 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Mirror image', size: [19, 13],
    brief: 'Build a symmetric chip: each numbered pair must mirror across the centre of the NoC. The hot clusters still need air between them.',
    why: 'Symmetry gives both halves the same latency, so software sees identical clusters.',
    view: 'heat',
    parts: [['noc', 'NoC', 'noc', '7x3', { q: 2 }], ['a0', 'CPU 0', 'cpu', '4x4', { q: 8 }], ['a1', 'CPU 1', 'cpu', '4x4', { q: 8 }], ['g0', 'GPU 0', 'gpu', '4x3', { q: 6 }], ['g1', 'GPU 1', 'gpu', '4x3', { q: 6 }],
      ['s0', 'L2 0', 'mem', '4x2', { q: 1 }], ['s1', 'L2 1', 'mem', '4x2', { q: 1 }], ['m0', 'MC 0', 'logic', '3x2', { q: 1 }], ['m1', 'MC 1', 'logic', '3x2', { q: 1 }]],
    nets: [['a0', 's0', 8], ['a1', 's1', 8], ['s0', 'noc', 6], ['s1', 'noc', 6], ['g0', 'noc', 6], ['g1', 'noc', 6], ['m0', 'noc', 5], ['m1', 'noc', 5]],
    rules: [{ t: 'mirror', c: 'noc', pairs: [['a0', 'a1'], ['g0', 'g1'], ['s0', 's1'], ['m0', 'm1']] }, { t: 'gap', a: ['a0'], b: ['a1', 'g0'], n: 2 }, { t: 'gap', a: ['a1'], b: ['g1'], n: 2 }],
    goals: [{ m: 'heat', max: 80 }, { m: 'wl', max: 335 }], cap: 3 },

  { name: 'Two dies', size: [20, 10], dies: [[0, 0, 10, 10], [12, 0, 8, 10]],
    brief: 'The chip is now two chiplets side by side. The two D2D PHYs must sit on the facing die edges, bumps towards each other and lined up. No other bus may cross the gap.',
    why: 'Small dies yield better than one large die, but every signal between them has to use a die-to-die link.',
    parts: [['cpu', 'CPU', 'cpu', '5x4'], ['gpu', 'GPU', 'gpu', '4x4'], ['l2', 'L2', 'mem', '4x3'], ['x0', 'D2D A', 'phy', '4x2', { bump: 0 }], ['x1', 'D2D B', 'phy', '4x2', { bump: 0 }], ['dma', 'DMA', 'logic', '3x3'], ['mc', 'Mem ctrl', 'logic', '4x2'], ['usb', 'USB', 'logic', '3x2'], ['per', 'Periph', 'logic', '3x2']],
    nets: [['cpu', 'l2', 8], ['gpu', 'l2', 6], ['l2', 'x0', 10], ['x0', 'x1', 10], ['x1', 'dma', 8], ['dma', 'mc', 6], ['dma', 'usb', 3], ['dma', 'per', 3]],
    rules: [{ t: 'd2d', a: 'x0', b: 'x1' }, { t: 'link', max: 0 }], goals: [{ m: 'wl', max: 200 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Where to cut', size: [20, 11], dies: [[0, 0, 9, 11], [11, 0, 9, 11]],
    brief: 'You decide which blocks go on which die. The spare capacity of the link carries other buses, but only up to eight wires in total. Find the natural split.',
    why: 'Partitioning is a cut problem: group what talks most, and pay the die-to-die cost only where traffic is thin.',
    parts: [['x0', 'D2D A', 'phy', '4x2', { bump: 0 }], ['x1', 'D2D B', 'phy', '4x2', { bump: 0 }], ['cpu', 'CPU', 'cpu', '4x4'], ['npu', 'NPU', 'npu', '4x4'], ['l2', 'L2', 'mem', '4x3'], ['buf', 'Buffer', 'mem', '4x3'], ['isp', 'ISP', 'logic', '3x3'], ['vid', 'Video', 'logic', '4x2'],
      ['dma', 'DMA', 'logic', '3x2'], ['sec', 'Crypto', 'logic', '3x2'], ['dsp', 'DSP', 'logic', ['XXX', 'XXX', 'XX.']], ['per', 'Periph', 'logic', '3x2']],
    nets: [['x0', 'x1', 8], ['cpu', 'l2', 8], ['l2', 'x0', 6], ['npu', 'buf', 8], ['buf', 'x1', 6], ['isp', 'buf', 5], ['vid', 'l2', 5], ['dsp', 'npu', 4], ['sec', 'cpu', 4], ['dma', 'l2', 4], ['per', 'dma', 3], ['isp', 'vid', 3], ['dsp', 'sec', 2], ['per', 'npu', 2], ['dma', 'buf', 1]],
    rules: [{ t: 'd2d', a: 'x0', b: 'x1' }, { t: 'link', max: 8 }], goals: [{ m: 'wl', max: 350 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Three-die package', size: [26, 11], dies: [[0, 0, 8, 11], [10, 0, 6, 11], [18, 0, 8, 11]],
    brief: 'Two identical compute dies flank an IO die, joined by two D2D links. PCIe needs the north or south edge of its die. The two compute clusters are copies, so their cores may flip but not turn.',
    why: 'Server processors scale this way: one compute chiplet design is reused, with IO on its own cheaper die.',
    parts: [['c0', 'CPU 0', 'cpu', '5x4'], ['c1', 'CPU 1', 'cpu', '5x4'], ['l0', 'L3 0', 'mem', '4x3'], ['l1', 'L3 1', 'mem', '4x3'], ['a0', 'D2D A', 'phy', '4x2', { bump: 0 }], ['b0', 'D2D B', 'phy', '4x2', { bump: 0 }], ['a1', 'D2D C', 'phy', '4x2', { bump: 0 }], ['b1', 'D2D D', 'phy', '4x2', { bump: 0 }],
      ['hub', 'Hub', 'noc', '2x4'], ['pp', 'PCIe', 'phy', '5x2', { bump: 2 }], ['pc', 'PCIe ctrl', 'logic', '4x2']],
    nets: [['c0', 'l0', 8], ['l0', 'a0', 8], ['a0', 'b0', 8], ['b0', 'hub', 8], ['c1', 'l1', 8], ['l1', 'b1', 8], ['a1', 'b1', 8], ['a1', 'hub', 8], ['hub', 'pc', 6], ['pc', 'pp', 8]],
    rules: [{ t: 'd2d', a: 'a0', b: 'b0' }, { t: 'd2d', a: 'a1', b: 'b1' }, { t: 'link', max: 0 }, { t: 'copy', ids: ['c0', 'c1'], what: 'CPU copies' }, { t: 'side', id: 'pp', sides: [0, 2] }, { t: 'touch', a: 'pp', b: 'pc' }],
    goals: [{ m: 'wl', max: 300 }, { m: 'cong', max: 70 }], cap: 3 },

  { name: 'Package tapeout', size: [24, 14], dies: [[0, 0, 13, 14], [15, 0, 9, 14]],
    brief: 'The final package: matched cores on one clock, a low-voltage island, a compute die and an IO die, DDR, PCIe and heat. Plan the D2D link first.',
    why: 'This is the job of a package architect: every die, clock, voltage and interface has to close together.',
    doms: { A: 'low-voltage', C: 'core-clock' },
    parts: [...[0, 1, 2, 3].map(i => ['c' + i, 'Core ' + i, 'cpu', '3x3', { dom: 'C', q: 4 }]), ['pll', 'PLL', 'ana', '2x2', { q: .3 }], ['l3', 'L3', 'mem', '6x2', { q: 1 }], ['gpu', 'GPU', 'gpu', '5x4', { q: 9 }], ['npu', 'NPU', 'npu', '4x3', { dom: 'A', q: 3 }], ['dsp', 'DSP', 'logic', '3x2', { dom: 'A', q: 1 }],
      ['x0', 'D2D A', 'phy', '4x2', { bump: 0, q: 1 }], ['x1', 'D2D B', 'phy', '4x2', { bump: 0, q: 1 }], ['hub', 'Hub', 'noc', '3x3', { q: 1 }], ['mc', 'Mem ctrl', 'logic', '5x2', { q: 1 }], ['ddr', 'DDR PHY', 'phy', '7x2', { bump: 0, q: 3 }], ['pc', 'PCIe ctrl', 'logic', '4x2', { q: 1 }], ['pp', 'PCIe', 'phy', '5x2', { bump: 2, q: 2 }]],
    nets: [...[0, 1, 2, 3].map(i => ['c' + i, 'l3', 4]), ['l3', 'x0', 10, 8], ['gpu', 'x0', 6], ['npu', 'l3', 4], ['npu', 'dsp', 5], ['x0', 'x1', 12], ['x1', 'hub', 10, 6], ['hub', 'mc', 8], ['mc', 'ddr', 10], ['hub', 'pc', 6], ['pc', 'pp', 8]],
    rules: [{ t: 'd2d', a: 'x0', b: 'x1' }, { t: 'link', max: 0 }, { t: 'copy', ids: ['c0', 'c1', 'c2', 'c3'], what: 'cores' }, { t: 'skew', dom: 'C', id: 'pll', n: 3 }, { t: 'island', dom: 'A' }, { t: 'side', id: 'ddr', sides: [1, 3] }, { t: 'touch', a: 'ddr', b: 'mc' }, { t: 'side', id: 'pp', sides: [0, 2], corner: 1 }, { t: 'touch', a: 'pp', b: 'pc' }],
    goals: [{ m: 'wl', max: 430 }, { m: 'cong', max: 70 }, { m: 'heat', max: 85 }], cap: 3 },
];

for (const L of LEVELS) {
  L.by = {};
  L.parts = L.parts.map(([id, name, kind, s, o = {}], i) => {
    if (typeof s === 'string') { const [w, h] = s.split('x').map(Number); s = Array(h).fill('X'.repeat(w)); }
    const cells = [];
    s.forEach((row, y) => [...row].forEach((c, x) => c === 'X' && cells.push([x, y])));
    return L.by[id] = { id, name, kind, i, w: s[0].length, h: s.length, cells, edge: kind === 'pad' || kind === 'pwr', q: 0, ...o, memo: {} };
  });
}

// Shape of a part in one of its eight orientations.
function shape(p, r, m) {
  const k = r + (m ? 4 : 0);
  if (p.memo[k]) return p.memo[k];
  let { w, h, cells } = p, f = p.bump ?? p.pin;
  if (m) { cells = cells.map(([x, y]) => [w - 1 - x, y]); if (f % 2) f = 4 - f; }
  for (let i = 0; i < r; i++) { const H = h; cells = cells.map(([x, y]) => [H - 1 - y, x]); [w, h] = [h, w]; }
  if (f !== undefined) f = (f + r) % 4;
  const mid = d => [[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]][d];
  const c = p.bump !== undefined ? mid((f + 2) % 4) : p.pin !== undefined ? mid(f)
    : [cells.reduce((a, c) => a + c[0] + .5, 0) / cells.length, cells.reduce((a, c) => a + c[1] + .5, 0) / cells.length];
  return p.memo[k] = { w, h, cells, f, c };
}

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Nearest allowed position. Core blocks stay off the pad ring; pads snap into it and turn to match the side.
function snap(L, p, q) {
  const [W, H] = L.size, o = { ...q };
  if (p.edge) {
    const s = shape(p, o.r, 0), cx = o.x + s.w / 2, cy = o.y + s.h / 2, d = [cy, W - cx, H - cy, cx], e = d.indexOf(Math.min(...d)), n = p.w;
    o.m = 0; o.r = e % 2;
    o.x = e % 2 ? (e === 1 ? W - 1 : 0) : clamp(Math.round(cx - n / 2), 1, W - 1 - n);
    o.y = e % 2 ? clamp(Math.round(cy - n / 2), 1, H - 1 - n) : (e === 2 ? H - 1 : 0);
    return o;
  }
  const s = shape(p, o.r, o.m), k = L.ring && p.bump === undefined ? 1 : 0;
  o.x = clamp(Math.round(o.x), k, W - k - s.w); o.y = clamp(Math.round(o.y), k, H - k - s.h);
  return o;
}

const padSide = (L, q) => q.y === 0 && q.r === 0 ? 0 : q.x === L.size[0] - 1 && q.r === 1 ? 1 : q.r === 0 ? 2 : 3;
const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1);

// Congestion: every wire of a bus finds its own path from any cell of one block to any cell of the other, preferring empty,
// uncrowded cells, so a bus spreads over the whole channel. The two connected blocks are free to cross; any other block counts double, a memory three times.
function route(L, S, occ, dieOf) {
  const [W, H] = L.size, N = W * H, cap = L.cap || 10, dem = new Float32Array(N), load = new Uint8Array(N), wires = [];
  for (let k = 0; k < N; k++) {
    const x = k % W, y = (k - x) / W, o = occ[k];
    load[k] = L.ring && (!x || !y || x === W - 1 || y === H - 1) ? 9 : dieOf(x, y) < 0 ? 0 : o < 0 ? 1 : L.parts[o].kind === 'mem' ? 3 : 2;   // 9: pad ring, closed
  }
  const dist = new Float64Array(N), from = new Int32Array(N), own = new Uint8Array(N), near = k => { const x = k % W; return [x ? k - 1 : -1, x < W - 1 ? k + 1 : -1, k - W, k + W < N ? k + W : -1]; };
  const nb = Array.from({ length: N }, (_, k) => near(k).filter(n => n >= 0));
  const path = (A, B, max = Infinity) => {
    dist.fill(Infinity); own.fill(0); const heap = [], q = [];
    const push = (d, k) => { let i = heap.length; heap.push(d); q.push(k); while (i) { const p = (i - 1) >> 1; if (heap[p] <= d) break; heap[i] = heap[p]; q[i] = q[p]; i = p; } heap[i] = d; q[i] = k; };
    const pop = () => { const k = q[0], d = heap.pop(), e = q.pop(), n = heap.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && heap[c + 1] < heap[c]) c++; if (heap[c] >= d) break; heap[i] = heap[c]; q[i] = q[c]; i = c; } heap[i] = d; q[i] = e; } return k; };
    for (const k of B) own[k] = 1;
    for (const k of A) { dist[k] = 0; from[k] = -1; push(0, k); }
    while (q.length) {
      const d = heap[0], k = pop(); if (d > dist[k]) continue;
      if (own[k]) { const out = []; for (let c = from[k]; c >= 0 && from[c] >= 0; c = from[c]) out.push(c); return out; }
      for (const n of nb[k]) {
        const m = load[n]; if (!own[n] && (m === 9 || (m && dem[n] + m > max))) continue;
        const u = (dem[n] + m) / cap, e = d + (own[n] ? 0 : 1 + (occ[n] >= 0 ? .5 * m : 0) + m * (4 * u * u + (u > 1 ? 30 * u : 0)));
        if (e < dist[n]) { dist[n] = e; from[n] = k; push(e, n); }
      }
    }
    return null;
  };
  const cells = id => S[id].abs.map(([x, y]) => y * W + x), add = (p, s) => { for (const k of p) dem[k] += s * load[k]; };
  for (const [a, b, w] of L.nets) {
    if (!S[a] || !S[b]) continue;
    const A = cells(a), B = cells(b), set = new Set(B);
    if (A.some(k => set.has(k) || nb[k].some(n => set.has(n)))) continue;   // the blocks touch: no channel needed
    for (let i = 0; i < w; i++) { const p = path(A, B) || []; add(p, 1); wires.push({ A, B, p }); }
  }
  for (const n of wires) { add(n.p, -1); n.p = path(n.A, n.B) || []; add(n.p, 1); }   // reroute once, now that every bus is in place
  // Lower the peak: while some cell is at the peak, move the wire over it that needs the smallest detour. An attempt that fails is undone.
  const move = (n, p) => { add(n.p, -1); n.p = p; add(p, 1); }, full = (n, top) => n.p.some(k => load[k] && dem[k] >= top);
  let top = Math.max(...dem);
  for (let better = true; top > 1 && better; ) {
    const was = wires.map(n => n.p); better = false;
    for (let steps = 0; steps < 60; steps++) {
      const hot = wires.filter(n => full(n, top)); if (!hot.length) { better = true; break; }
      let pick = null, least = Infinity, last = null;
      for (const n of hot) {
        if (last && last.A === n.A && last.p.join() === n.p.join()) continue;   // same bus, same path
        last = n; add(n.p, -1); const p = path(n.A, n.B, top - 1); add(n.p, 1);
        if (p && p.length - n.p.length < least) { least = p.length - n.p.length; pick = [n, p]; }
      }
      if (pick) { move(...pick); continue; }
      let moved = false;   // no wire can leave on its own: shuffle them within the current peak
      if (steps < 40) for (const n of hot) { add(n.p, -1); const p = path(n.A, n.B, top) || n.p; add(n.p, 1); if (p.join() !== n.p.join()) { move(n, p); moved = true; } }
      if (!moved) break;
    }
    if (better) top = Math.max(...dem); else wires.forEach((n, i) => { add(n.p, -1); n.p = was[i]; add(n.p, 1); });
  }
  for (const n of wires) { add(n.p, -1); const p = path(n.A, n.B, top); if (p && p.length < n.p.length) n.p = p; add(n.p, 1); }   // straighten what can be, without raising the peak
  return dem;
}

// Check a layout P = {id: {on, x, y, r, m}}. Each rule gets v, how badly it is broken (0 = met), and bad, the parts involved.
function check(L, P, moves = 0) {
  const [W, H] = L.size, occ = new Int16Array(W * H).fill(-1), S = {}, on = id => P[id]?.on, nm = id => L.by[id].name, rules = [];
  const add = (text, v, bad = [], wait = false) => rules.push({ text, v, ok: v <= 0 && !wait, wait, bad: v > 0 ? bad : [] });
  let left = 0, over = 0; const clash = new Set();
  for (const p of L.parts) {
    const q = P[p.id];
    if (!q?.on) { left++; continue; }
    const s = shape(p, q.r, q.m);
    S[p.id] = { ...s, abs: s.cells.map(([x, y]) => [x + q.x, y + q.y]), at: [s.c[0] + q.x, s.c[1] + q.y] };
    for (const [x, y] of S[p.id].abs) {
      const k = y * W + x;
      if (occ[k] >= 0) { over++; clash.add(p.id).add(L.parts[occ[k]].id); } else occ[k] = p.i;
    }
  }
  add('Place every block', left);
  add('No overlaps', over, [...clash]);
  const dieOf = (x, y) => L.dies ? L.dies.findIndex(d => x >= d[0] && y >= d[1] && x < d[0] + d[2] && y < d[1] + d[3]) : 0;
  const box = id => L.dies?.[S[id].die] || [0, 0, W, H], ids = d => L.parts.filter(p => p.dom === d).map(p => p.id);
  if (L.dies) {
    let v = 0; const bad = [];
    for (const id in S) { let n = 0; for (const c of S[id].abs) if (dieOf(...c) < 0) n++; S[id].die = dieOf(...S[id].at.map(Math.floor)); if (n) { v += n; bad.push(id); } }
    add('Every block fully on one die', v, bad);
  }
  const gap = (a, b) => { let g = 99; for (const [x, y] of S[a].abs) for (const [u, v] of S[b].abs) g = Math.min(g, Math.max(Math.abs(x - u), Math.abs(y - v)) - 1); return g; };

  const touches = (a, b) => S[a].abs.some(([x, y]) => S[b].abs.some(([u, v]) => Math.abs(x - u) + Math.abs(y - v) === 1));

  // Wires
  let wl = 0; const nets = [], dem = L.cap ? route(L, S, occ, dieOf) : new Float32Array(W * H);
  for (const [a, b, w, max] of L.nets) {
    if (!on(a) || !on(b)) continue;
    const A = S[a].at, B = S[b].at, len = Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]);
    wl += len * w; nets.push({ a, b, w, max, len, cross: !!L.dies && S[a].die !== S[b].die, A, B, late: max && len > max });
  }
  const cap = L.cap || 10, cong = Math.max(0, ...dem) / cap * 100;

  // Heat: each cell spreads its power to its neighbours
  let temp = null, heat = 0;
  if (L.parts.some(p => p.q)) {
    temp = new Float32Array(W * H).fill(40);
    for (const p of L.parts) if (S[p.id] && p.q) for (const [x, y] of S[p.id].abs)
      for (let j = Math.max(0, y - 5); j <= Math.min(H - 1, y + 5); j++) for (let i = Math.max(0, x - 5); i <= Math.min(W - 1, x + 5); i++)
        temp[j * W + i] += p.q / p.cells.length * 6.2 * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / 8);
    heat = Math.max(...temp);
  }

  for (const R of L.rules) {
    if (R.t === 'wl') add(`Total wire at most ${R.max}`, left ? 0 : Math.max(0, wl - R.max) / 10, [], left > 0);
    if (R.t === 'cong') add(`Peak congestion at most ${R.max}%`, left ? 0 : Math.max(0, cong - R.max) / 10, [], left > 0);
    if (R.t === 'side') {
      const t = `${nm(R.id)} on the ${R.sides.map(d => DIR[d]).join(' or ')} edge, bumps out${R.corner ? `, ${R.corner} cell${R.corner > 1 ? 's' : ''} from corners` : ''}`;
      if (!on(R.id)) { add(t, 0, [], true); continue; }
      const s = S[R.id], q = P[R.id];
      let v = Math.min(...R.sides.map(d => [q.y, W - q.x - s.w, H - q.y - s.h, q.x][d] + (s.f === d ? 0 : 3)));
      if (R.corner) { const [X, Y, DW, DH] = box(R.id), [a, n, T] = s.f % 2 ? [q.y - Y, s.h, DH] : [q.x - X, s.w, DW]; v += Math.max(0, R.corner - a) + Math.max(0, R.corner - (T - a - n)); }
      add(t, v, [R.id]);
    }
    if (R.t === 'touch') { const t = `${nm(R.b)} touches ${nm(R.a)}`; if (!on(R.a) || !on(R.b)) add(t, 0, [], true); else {
      let n = 0; for (const [x, y] of S[R.a].abs) for (const [u, v] of S[R.b].abs) if (Math.abs(x - u) + Math.abs(y - v) === 1) n++;
      add(t, n ? 0 : Math.max(1, gap(R.a, R.b)), [R.a, R.b]); } }
    if (R.t === 'opp') { const t = `${nm(R.a)} and ${nm(R.b)} on opposite sides`; if (!on(R.a) || !on(R.b)) add(t, 0, [], true);
      else add(t, (padSide(L, P[R.a]) + 2) % 4 === padSide(L, P[R.b]) ? 0 : 2, [R.a, R.b]); }
    if (R.t === 'gap') {
      let v = 0, wait = false; const bad = new Set();
      for (const a of R.a) for (const b of R.b) { if (!on(a) || !on(b)) { wait = true; continue; } const g = R.n - gap(a, b); if (g > 0) { v += g; bad.add(a).add(b); } }
      add(`${R.n} clear cell${R.n > 1 ? 's' : ''} between ${list(R.a.map(nm))} and ${list(R.b.map(nm)).replace(' and ', R.b.length > 1 ? ' or ' : ' and ')}`, v, [...bad], wait);
    }
    if (R.t === 'island') {
      const g = ids(R.dom), up = g.filter(on), seen = new Set(up.slice(0, 1)); let grew = true, v = 0;
      while (grew) { grew = false; for (const a of up) if (!seen.has(a) && [...seen].some(b => touches(a, b))) { seen.add(a); grew = true; } }
      const out = up.filter(a => !seen.has(a)); for (const a of out) v += 1 + Math.min(...[...seen].map(b => Math.max(0, gap(a, b))));
      add(`${R.dom}: ${L.doms[R.dom]} blocks form one island`, v, out, up.length < g.length);
    }
    if (R.t === 'feed') {
      const g = ids(R.dom).filter(on), t = `${nm(R.id)} touches a block in ${R.dom}`;
      if (!on(R.id) || !g.length) add(t, 0, [], true); else add(t, g.some(b => touches(R.id, b)) ? 0 : Math.max(1, Math.min(...g.map(b => gap(R.id, b)))), [R.id], false);
    }
    if (R.t === 'skew') {
      const g = ids(R.dom), up = g.filter(on), t = `${R.dom}: distances to ${nm(R.id)} differ by at most ${R.n}`;
      if (!on(R.id) || !up.length) { add(t, 0, [], true); continue; }
      const P0 = S[R.id].at, d = up.map(i => Math.abs(S[i].at[0] - P0[0]) + Math.abs(S[i].at[1] - P0[1])), lo = Math.min(...d), hi = Math.max(...d);
      add(`${t} (now ${+(hi - lo).toFixed(1)})`, Math.max(0, hi - lo - R.n), [up[d.indexOf(lo)], up[d.indexOf(hi)]], up.length < g.length);
    }
    if (R.t === 'copy') {
      const up = R.ids.filter(on), a = up.filter(i => P[i].r % 2), b = up.filter(i => !(P[i].r % 2)), odd = a.length < b.length ? a : b;
      add(`All ${R.what} face the same way, flips allowed`, odd.length * 2, odd, up.length < R.ids.length);
    }
    if (R.t === 'row') {
      const up = R.ids.filter(on), r = k => up.length ? Math.max(...up.map(i => P[i][k])) - Math.min(...up.map(i => P[i][k])) : 0;
      add(`${R.what} line up in one row or column`, Math.min(r('x'), r('y')), up, up.length < R.ids.length);
    }
    if (R.t === 'mirror') {
      const t = `Pairs mirror across the centre of ${nm(R.c)}`; if (!on(R.c)) { add(t, 0, [], true); continue; }
      const mid = i => [P[i].x + S[i].w / 2, P[i].y + S[i].h / 2], m = mid(R.c), up = R.pairs.filter(p => p.every(on));
      const off = ([a, b], k) => { const A = mid(a), B = mid(b); return Math.abs(A[k] + B[k] - 2 * m[k]) + Math.abs(A[1 - k] - B[1 - k]) + (S[a].w === S[b].w && S[a].h === S[b].h ? 0 : 2); };
      const sum = k => up.reduce((s, p) => s + off(p, k), 0), k = sum(0) <= sum(1) ? 0 : 1;
      add(t, sum(k), up.filter(p => off(p, k)).flat(), up.length < R.pairs.length);
    }
    if (R.t === 'd2d') {
      const t = `${nm(R.a)} and ${nm(R.b)} face each other across the gap`; if (!on(R.a) || !on(R.b)) { add(t, 0, [], true); continue; }
      const [a, b] = P[R.a].x <= P[R.b].x ? [R.a, R.b] : [R.b, R.a], A = box(a), B = box(b), i = L.dies.indexOf(A), j = L.dies.indexOf(B);
      add(t, (i >= 0 && j === i + 1 ? 0 : 6) + Math.abs(A[0] + A[2] - P[a].x - S[a].w) + Math.abs(P[b].x - B[0]) + Math.abs(P[a].y - P[b].y) + (S[a].f === 1 ? 0 : 3) + (S[b].f === 3 ? 0 : 3), [a, b]);
    }
    if (R.t === 'link') {
      const d = L.rules.filter(r => r.t === 'd2d').map(r => r.a + r.b), x = nets.filter(n => n.cross && !d.includes(n.a + n.b)), w = x.reduce((s, n) => s + n.w, 0);
      add(R.max ? `At most ${R.max} other wires cross the gap (now ${w})` : 'Only D2D links cross the gap', Math.max(0, w - R.max) / 2, x.flatMap(n => [n.a, n.b]), left > 0);
    }
    if (R.t === 'macro' || R.t === 'pins') {
      const M = L.parts.filter(p => p.pin !== undefined), up = M.filter(p => on(p.id)), wait = up.length < M.length, bad = new Set(); let v = 0;
      if (R.t === 'macro') { up.forEach((p, i) => up.slice(i + 1).forEach(q => { const g = R.n - gap(p.id, q.id); if (g > 0) { v += g; bad.add(p.id).add(q.id); } })); add('One-cell channel between macros', v, [...bad], wait); }
      else {
        for (const p of up) { const s = S[p.id], [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][s.f], q = P[p.id];
          for (const [x, y] of s.abs) if ([y === q.y, x === q.x + s.w - 1, y === q.y + s.h - 1, x === q.x][s.f]) {
            const u = x + dx, w = y + dy, o = u < 0 || w < 0 || u >= W || w >= H ? -2 : occ[w * W + u];
            if (o === -2 || (o >= 0 && L.parts[o].pin !== undefined)) { v++; bad.add(p.id); } } }
        add('Macro pins face logic or a channel', v, [...bad], wait);
      }
    }
  }
  const crit = L.nets.filter(n => n[3]);
  if (crit.length) add('Critical paths meet timing', nets.reduce((a, n) => a + (n.late ? n.len - n.max : 0), 0), nets.filter(n => n.late).flatMap(n => [n.a, n.b]), crit.some(n => !on(n[0]) || !on(n[1])));

  // Largest connected patch of empty cells
  let free = 0; const seen = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) if (occ[k] < 0 && !seen[k]) {
    let n = 0; const st = [k]; seen[k] = 1;
    while (st.length) { const c = st.pop(), x = c % W; n++; for (const d of [x ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) if (d >= 0 && d < W * H && occ[d] < 0 && !seen[d]) { seen[d] = 1; st.push(d); } }
    free = Math.max(free, n);
  }
  const val = { wl: Math.round(wl), cong: Math.round(cong), heat: Math.round(heat), free, moves };
  const goals = L.goals.map(g => ({ ...g, val: val[g.m], met: !left && (g.max !== undefined ? val[g.m] <= g.max : val[g.m] >= g.min) }));
  const pass = rules.every(r => r.ok), met = goals.filter(g => g.met).length;
  return { rules, goals, val, nets, dem, cap, temp, S, left, pass, stars: pass ? 1 + Math.floor(2 * met / goals.length) : 0 };
}
// Reference floorplans for hints, each a verified three-star layout: [x, y, rotation, mirrored]
const REF = {"0":{"cpu":[4,2,1,0],"gpu":[0,0,2,0],"ram":[4,0,3,1],"io":[0,4,2,1]},"1":{"cpu":[0,2,1,1],"l2":[0,6,2,0],"ram":[4,5,1,0],"dma":[4,3,0,0],"uart":[5,1,1,1]},"2":{"cpu":[0,3,1,0],"gpu":[4,4,2,1],"dsp":[4,0,0,1],"l2":[0,0,2,0],"ram":[4,2,1,0],"vid":[0,5,1,0]},"3":{"cpu":[5,4,2,0],"ram":[10,4,2,1],"per":[5,1,0,1],"usbc":[11,1,3,0],"pll":[7,9,0,0],"gpio":[5,0,0,0],"usb":[11,0,0,0],"clk":[7,11,0,0],"v1":[0,5,1,0],"v2":[14,5,1,0]},"4":{"phy":[0,0,3,1],"mc":[2,1,3,1],"cpu":[8,1,2,0],"l2":[4,1,2,0],"dma":[2,6,1,1],"per":[2,9,0,1],"gpio":[2,11,0,0],"clk":[10,0,0,0]},"5":{"pphy":[2,0,2,0],"pc":[3,2,2,1],"phy":[0,6,3,0],"mc":[2,7,1,1],"cpu":[8,7,3,1],"l2":[4,7,2,0],"dma":[3,4,2,1],"gpio":[8,12,0,0],"clk":[15,8,1,0]},"6":{"m1":[1,3,1,1],"m2":[5,0,2,0],"m3":[12,2,3,0],"m4":[9,7,0,0],"rom":[5,7,2,1],"cpu":[4,3,0,1],"dsp":[9,3,1,0]},"7":{"cpu":[12,2,2,1],"gpu":[7,2,2,1],"noc":[6,6,2,0],"l2":[12,6,0,0],"r0":[4,3,2,1],"r1":[8,8,3,0],"vid":[3,9,2,1],"isp":[3,6,0,0],"dma":[8,0,0,0],"sec":[11,0,1,0]},"8":{"cpu":[11,2,1,0],"gpu":[3,7,3,1],"l2":[10,7,3,1],"phy":[15,7,1,1],"mc":[13,8,1,0],"pll":[1,3,0,1],"adc":[6,1,0,0],"sen":[6,3,1,1],"ain":[6,0,0,0],"clk":[0,3,1,0]},"9":{"cpu":[7,1,2,0],"gpu":[14,4,1,0],"npu":[4,7,3,0],"noc":[6,6,0,1],"slc":[8,8,3,1],"d0":[0,3,3,0],"mc0":[2,4,1,0],"d1":[0,9,3,0],"mc1":[2,10,3,1],"pphy":[2,0,2,0],"pc":[5,2,3,0],"pll":[13,1,2,0],"usbc":[8,12,2,0],"usb":[9,14,0,0],"clk":[13,0,0,0],"gpio":[5,14,0,0]},"10":{"cpu":[2,6,1,1],"gpu":[1,0,2,0],"l2":[2,3,0,1],"dsp":[8,3,3,0],"sen":[6,7,3,0],"ram":[9,7,2,1],"aud":[10,3,0,1],"noc":[6,1,3,1]},"11":{"pmu":[3,9,2,1],"rtc":[1,10,1,0],"aon":[5,10,2,1],"isp":[8,1,1,0],"vid":[9,5,3,1],"dma":[6,6,2,1],"cpu":[1,5,2,1],"l2":[2,2,2,1],"noc":[6,1,3,0],"va":[2,12,0,0],"vb":[8,0,0,0],"vc":[0,5,1,0],"gpio":[5,12,0,0]},"12":{"pll":[8,8,1,1],"cpu":[11,8,3,1],"l2":[11,5,0,1],"noc":[9,3,3,0],"dsp":[5,5,3,0],"vid":[8,1,2,1],"ram":[5,2,0,1],"clk":[8,12,0,0],"gpio":[8,0,0,0]},"13":{"p0":[9,10,2,0],"p1":[11,10,3,0],"cpu":[10,6,0,1],"l2":[7,6,1,1],"npu":[4,8,3,1],"mc":[2,5,3,1],"ram":[5,1,2,1],"dma":[4,4,1,0],"fifo":[4,7,2,0],"phy":[0,4,3,0],"clk":[9,12,0,0]},"14":{"c0":[14,6,0,0],"c1":[11,6,2,1],"c2":[3,6,0,0],"c3":[6,6,2,1],"l3":[7,0,2,1],"noc":[9,3,1,1],"mc":[4,0,1,0],"gpu":[11,3,2,0],"io":[6,3,0,1]},"15":{"noc":[11,6,0,1],"a0":[2,2,3,1],"a1":[2,9,1,1],"g0":[16,2,1,0],"g1":[16,9,3,1],"s0":[9,2,3,0],"s1":[9,9,1,0],"m0":[13,4,2,0],"m1":[13,9,2,1]},"16":{"cpu":[4,6,0,0],"gpu":[1,2,3,1],"l2":[5,2,3,0],"x0":[8,2,1,0],"x1":[12,2,3,1],"dma":[14,2,2,0],"mc":[13,0,2,1],"usb":[14,5,2,0],"per":[17,2,1,0]},"17":{"x0":[11,7,3,0],"x1":[7,7,1,1],"cpu":[13,0,2,1],"npu":[5,0,1,0],"l2":[13,4,2,0],"buf":[5,4,0,1],"isp":[4,7,2,1],"vid":[13,7,0,1],"dma":[11,4,1,1],"sec":[17,0,1,0],"dsp":[2,0,1,1],"per":[11,1,3,1]},"18":{"c0":[19,2,1,0],"c1":[3,2,3,0],"l0":[20,7,3,0],"l1":[3,7,1,0],"a0":[18,7,3,1],"b0":[14,7,1,0],"a1":[10,7,3,1],"b1":[6,7,1,0],"hub":[12,7,2,1],"pp":[10,0,2,0],"pc":[11,2,0,1]},"19":{"c0":[6,8,0,1],"c1":[6,5,0,1],"c2":[1,7,2,1],"c3":[1,10,0,1],"pll":[3,4,0,0],"l3":[9,5,1,0],"gpu":[8,0,2,0],"npu":[9,11,0,0],"dsp":[7,11,1,0],"x0":[11,7,1,0],"x1":[15,7,3,0],"hub":[17,7,0,0],"mc":[20,5,3,0],"ddr":[22,4,1,0],"pc":[17,10,2,1],"pp":[17,12,0,1]}};
if (typeof module !== 'undefined') module.exports = { LEVELS, shape, snap, check, REF };
