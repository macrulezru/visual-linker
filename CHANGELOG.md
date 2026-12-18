# Changelog

## Unreleased

### Draw mask animated in CSS

The grow/shrink reveal still uses an SVG mask path. In the browser that
mask’s `stroke-dashoffset` is a CSS animation; JS only supplies duration,
easing, and the from/to offsets. Fade, ports, labels, and the `draw`
event still follow the same progress clock. Public `draw` API is unchanged.

## 0.5.4

### Draw easing, short-edge mask, keep vsync

Additive `ConnectionDraw` fields. Omit them and draw is byte-identical to
0.5.3 (linear time, mask 64, one `requestAnimationFrame` per display
refresh). None of these are defaults in the packages or the Nuxt module.

- **`easing`** — CSS `cubic-bezier(x1, y1, x2, y2)` string or
  `{ x1, y1, x2, y2 }`. Maps raw time 0..1 onto progress. Reverse still
  lerps `from → to` with the same `ease(u)` (it does not invert control
  points). `linear` / omit = 0.5.3. Invalid string → linear + a dev warning.
- **`maskWidth`** — omit = 64. `'auto'` tracks the current stroke
  (`max(width * 8, 8)`) so an 80–200px overlay edge does not get a ~32px
  along-path round cap. A 100px edge still has a residual cap of about
  10% of length at a 2.5px stroke.
- **`fps`** — optional stop-motion. Omit / 0 / ≥ display refresh = every
  rAF. A positive N below refresh quantizes **visual** progress to N
  steps per second. This is not a smoother and not a performance budget:
  when `fps` is unset the engine does not skip `paintDraw`.

Draw progress is **arc length**. A bezier is not even in screen space
(slow near the ports, faster on the bow). Vue `#port` / `#marker`
opacity ticks from the `draw` event — do not re-render the application
from that event; overlay slots already patch in place.

`paintDraw` only dirties the drawing connection’s ports and labels (and
skips them entirely when fade is off). Marker hide rules are unchanged.

Spec, gotchas, and the tests that must hold: [`docs/TECH_SPEC.md`](docs/TECH_SPEC.md)
§3.11.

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
