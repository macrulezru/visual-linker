# Changelog

## 0.6.0

### Live layout follow

Ports and lines recompute from each watched block's and `anchorEl`'s
`getBoundingClientRect` while that box is moving. A CSS `translate` /
`transform` / `scale` / `rotate` / `left` / `top` / `inset` / `margin` /
`padding` transition on an **ancestor inside the linker container** is
followed on rAF — including the first frame after `.is-in` / `.is-on` —
even when the block itself has `translate: none`. Transition and
animation events are observed on the container (capture and bubble).
Consumers do not call `refresh()` per frame.

The draw-on reveal mask always uses the **live** path `d` (length is
remeasured when the route changes). `prefers-reduced-motion` still jumps
the reveal to the end and does not rAF-follow.

No extra mask is stacked over a leftover compositor copy of an earlier
`d`. If a browser keeps a previous dash reveal for a frame after `d`
updates, that ghost is a known limitation, not something this release
paints over.

### Port `nudge`

`EdgeNudge` (`number` = outward along the resolved side normal, `{ x, y }`
in CSS pixels) on `config.ports.nudge`, `BlockDescriptor.nudge`, and
`PortDescriptor.nudge`. `offset` (0..1 along the side) is applied first;
`clearance` / `endGap` after. The port dot, line end, and arrow tip share
the nudged point. Object layers merge with `mergeConfig`.

Vue / Nuxt: same types on `VisualLinkerBlock`, `v-vl-block` / `v-vl-port`,
and `data-vl-nudge` (`"8"` or `"4 -2"`).
