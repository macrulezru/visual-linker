# Visual Linker — technical spec

Version **0.5.5**. Overlay mode only: you position the blocks; the engine
measures them and draws SVG connectors. Auto-layout is **not**
implemented (roadmap; out of scope for this release).

This file is the in-repo spec. Human READMEs and `CHANGELOG.md` must
match it. VueCraft’s AI reference lives in `macrulezru/npm-center`, not
here.

## Status

| Version | Surface |
| --- | --- |
| 0.5.0 | Grow/shrink (`lines.draw` / `linker.draw`) |
| 0.5.1 | Live `getBoundingClientRect` follow, `ports.nudge` |
| 0.5.2 | `ConnectionDraw.opacity` fade (stroke / flow / markers); static line opacity layers |
| 0.5.3 | Same fade covers `.vl-port`, engine labels, Vue overlay-slot `opacity` |
| 0.5.4 | Optional `easing`, `maskWidth: 'auto'`, `fps` as stop-motion only; keep vsync rAF |
| 0.5.5 | Reveal mask `stroke-dashoffset` is a CSS animation; JS supplies duration and easing |

**0.5.4 is additive.** Omit the new fields → byte-identical to 0.5.3
(linear time, mask 64, one `requestAnimationFrame` per display refresh).
Do not default `easing` / `'auto'` / `fps` in the packages or the Nuxt
module.

**0.5.5** keeps the public `draw` API. In the browser the mask dashoffset
runs as CSS; fade, ports, labels, and the `draw` event still follow the
same progress clock.

## 3.11 Growing / shrinking a connector

`lines.draw` / `style.draw`: `boolean | ConnectionDraw`. Off unless
requested. `true` is `{}` and keeps lower layers. `false` opts out of
inherited draw. `duration` / `opacity` / `easing` / `maskWidth` / `fps`
merge field-by-field (`mergeDraw`).

`play` / `reverse` without any `draw` config: duration 400, **no** fade,
**no** easing, **no** fps quantize, mask 64 — same as 0.5.3.

`draw` event / `ConnectionLayout.draw.progress`: **eased** (and
fps-quantized if `fps` is on) — what `paintDraw` used that frame.

`prefers-reduced-motion`: duration 0, jump to `to` / `from` as today;
ignore `fps`.

### A. Easing

`ConnectionDraw.easing?: string | { x1, y1, x2, y2 }`

Maps raw time 0..1 → progress 0..1. Omit / `'linear'` = 0.5.3 linear.
CSS `cubic-bezier(x1, y1, x2, y2)` or `{ x1, y1, x2, y2 }`. Invalid
string → linear + a dev warning.

At raw `u = clamp((now - start) / duration)`,
`progress = lerp(from, to, ease(u))`. Reverse still lerps `from → to`
with the **same** `ease(u)` (do not invert control points).

### B. Mask

Reveal is an SVG mask whose stroke is the same path as the connector
(`pathLength="1"`, round cap/join). The visible line keeps its own dash
pattern; the mask dashoffset is `1 - progress`.

In the browser the mask `stroke-dashoffset` is a CSS animation
(`@keyframes vl-draw-reveal`). JS writes duration and easing onto the
mask (`--vl-draw-duration`, `--vl-draw-easing`) and the from/to offsets.
`requestAnimationFrame` still samples progress for opacity, ports,
labels, markers, and the `draw` event. Remeasure length on `d` change
(`syncDrawPath`); `pathLength="1"` keeps the CSS animation valid when
the live path grows or shrinks. No extra mask stack.

`fps` stop-motion still steps dashoffset from JS. Environments without
`Element.animate` (unit tests) keep the rAF dashoffset writer.

`ConnectionDraw.maskWidth?: number | 'auto'`

- Omit = `DRAW_MASK_STROKE_WIDTH` **64** (0.5.3). A 64px mask + round
  cap (~32px along-path) is a large fraction of an 80–200px bezier.
- `'auto'` = `max(current stroke width * 8, 8)` so a short overlay edge
  does not get that ~32px cap. A 100px edge can still show a residual
  cap of about 10% of length at a 2.5px stroke.

Progress is **arc length**. A bezier is not even in screen space (slow
near the ports, faster on the bow) even when `t` is smooth.

### C. Keep vsync

There is **no FPS cap** as a smoothness control. The mask dashoffset
runs as CSS when `fps` is unset; `startDraw` still keeps one
`requestAnimationFrame` per tick until done so fade / ports / labels /
`draw` stay in sync. Do not `setInterval`. Do not skip rAF to “save
work” when `fps` is unset.

If `paintDraw` drops frames, cheapen the per-frame path: only dirty that
connection’s ports/labels (skip them entirely when fade is off). Do not
throttle the engine to compensate for a consumer that re-renders the
world from the `draw` event.

Marker hide rules (start ≲ 0, end < 1) are unchanged; they pop by
design, not by low FPS.

### D. `fps` is stop-motion, not a smoother

`ConnectionDraw.fps?: number`

- Omit / 0 / ≥ display refresh = every rAF (0.5.3).
- Positive N below refresh: quantize **visual** progress to N steps per
  second (12 fps cartoon). rAF can still run.
- **Not** a performance budget. Do not default this. Do not use it to
  skip `paintDraw` when unset.

Opacity fade still multiplies **eased** progress. Hit path unchanged.

Nuxt JSON: `easing` as the CSS string, `maskWidth` as number or
`'auto'`, `fps` as number. Do not set any of these in module defaults.

## Acceptance

```ts
style: {
  draw: {
    duration: 200,
    opacity: true,
    maskWidth: 'auto',
    easing: 'cubic-bezier(0.2, 0, 0, 1)', // optional
  },
}
```

A ~120px bezier play/reverse must not stay visually full while a 200ms
node fade is near the end. Stroke and port opacity must not look 12 fps
unless `fps` is set. 0.5.3 identical if the new fields are omitted.

Playground **Draw**: easing preset, mask auto, fps slider labeled as
stepping (`vsync` at 0).

## Tests (must hold)

1. Omit new fields — mask 64, linear `t`, every vsync, same as 0.5.3.
2. Path length 100px, width 1.3, `maskWidth: 'auto'` — at progress 0.2
   the visible tip is not ~30px ahead from a 32px cap.
3. `easing: 'cubic-bezier(0.2, 0, 0, 1)'` — at raw time 0.2, progress
   matches that bezier (±0.02). Reverse 1→0 uses the same `ease(u)` on
   lerp.
4. Unset `fps` — number of `paintDraw` calls over 200ms is ~refresh×0.2,
   not ~8–12.
5. `fps: 8` — progress holds in ~8 steps over 1s; omit `fps` does not.
6. `opacity: true` still multiplies eased progress; hit path unchanged.
7. Vue/Nuxt JSON accepts `easing`, `maskWidth: 'auto'`, `fps`.

## Gotchas

- Progress is **arc length**; a bezier is not even in screen space.
- Mask 64 is large on short edges; `'auto'` exists.
- Easing is optional; omit = linear.
- Engine is vsync rAF; **`fps` is stop-motion, not a smoother**.
- Do not re-render the app from the `draw` event except overlay slots.
  Vue `#port` / `#marker` / `#connection-label` already patch `opacity`
  in place.

## Out of scope (0.5.5)

- Auto-layout
- Changing `play` / `reverse` signatures
- Defaulting easing / `'auto'` / `fps` in the library or Nuxt module
- SmartPic wiring (consumer opts in after release)

## 7. CSS custom properties

Default look is CSS variables on the engine `<svg>`. A consumer can
override them from outside without editing `packages/core/src/params.ts`.

| Variable | Fallback (`params.ts`) |
| --- | --- |
| `--vl-line-color` | `#2e8b57` |
| `--vl-line-width` | `1.5` |
| `--vl-line-color-active` | falls back to `--vl-line-color` |
| `--vl-line-color-selected` | falls back to `-active` |
| `--vl-selected-color` | `#1f6feb` |
| `--vl-focus-color` | `#1f6feb` |
| `--vl-port-fill` | `#fff` |
| `--vl-port-stroke-color` | line color |
| `--vl-port-stroke-width` | `1.5` |
| `--vl-port-radius` | `4` |
| `--vl-label-bg` / `-border` / `-color` | theme tokens |

`config.theme` writes the matching tokens onto the svg. A token the
theme leaves out writes nothing, so a pure-CSS override keeps working.
Typed JS overrides for ports live on `VisualLinkerConfig.ports`.
