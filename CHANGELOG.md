# Changelog

## 0.5.3

### Draw fade covers ports and labels

`ConnectionDraw.opacity` now fades every visible decoration of that
connection, on the same rAF clock as the stroke: built-in `.vl-port`
dots, engine labels, and Vue `#port` / `#marker` / `#connection-label`
slot `opacity`. No new flags — opt-in remains `opacity: true` /
`{ from, to }`. Omitting it is byte-identical to 0.5.2.

A physical port shared by several connections uses the **max** factor of
its occupants, so a hub dot next to a resting line stays opaque. The
target port is not gated on progress 1 (unlike the end marker). Engine
labels wait until `progress >= position` along the path. `ports.fadeEdge`
still multiplies, independently. Hit path and connect handles are
unchanged.

The `layout` event may include `draw: { progress, opacity }` on a
connection that has a draw state, and `opacity` on a `PortLayout` when
the point factor is not 1. Vue slots always receive `opacity` (1 when
fade is off).

## 0.5.2

### Draw opacity fade

Optional fade of the visible connector with `lines.draw` / `style.draw` progress.
Off unless requested — omitting `opacity` is byte-identical to 0.5.1 (mask only,
stroke opacity unchanged).

`ConnectionDraw.opacity` is the start/end opacity of the animation:
`true` is `{ from: 0, to: 1 }`, `{ from, to }` sets those ends (clamped
0..1), `false` opts out of an inherited group setting. `duration` and
`opacity` merge field-by-field, and so do `from` / `to`, so a connection
can set `duration` and still inherit group `opacity: true`, or set only
`to` and keep the group's `from`.

`play` / autoplay lerp opacity with the grow; `reverse` follows progress back
(at 0, opacity is `from`). Same rAF clock as the reveal mask, linear, same
`duration`. `prefers-reduced-motion` jumps to `to` on play and `from` on reverse.

The fade multiplies line opacity (and flow tint) onto the visible stroke, the
flow overlay, and endpoint markers. The hit path is not faded. `play` /
`reverse` without any `draw` config still use duration 400 and do **not** fade.

### Static line opacity

Stroke translucency without draw, same overlay as other style fields
(`mergeConfig`): `config.lines.opacity` → source `BlockDescriptor.opacity`
→ `style.opacity`. A static connector can set opacity on any of those
layers. Vue: `v-vl-block="{ opacity }"`, `data-vl-opacity`, and the
`blocks` prop. The draw fade multiplies this value; it does not replace it.

## 0.5.1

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
