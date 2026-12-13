<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  VisualLinker,
  VLConnectionCurveEnum,
  type ConnectionDescriptor,
  type VisualLinkerConfig,
} from '@macrulez/visual-linker-vue'

const linker = ref<{
  draw: {
    play(id: string): boolean
    reverse(id: string): boolean
    pause(id: string): boolean
    restart(id: string): boolean
  }
} | null>(null)

const duration = ref(600)
const dashed = ref(true)
const autoplay = ref(true)
const fade = ref(true)
const fadeFrom = ref(0)
const fadeTo = ref(1)
const shifted = ref(false)
const resets = ref(0)

function drawConfig() {
  if (!autoplay.value) return false
  if (!fade.value) return { duration: duration.value }
  return { duration: duration.value, opacity: { from: fadeFrom.value, to: fadeTo.value } }
}

const config = computed<VisualLinkerConfig>(() => ({
  lines: {
    curve: VLConnectionCurveEnum.BEZIER,
    width: 2.5,
    draw: drawConfig(),
  },
  ports: { show: 'connected' },
  interaction: { hover: true },
}))

const connections = computed<ConnectionDescriptor[]>(() => [
  {
    id: 'ab',
    from: { blockId: 'a' },
    to: { blockId: 'b' },
    style: {
      color: '#2e8b57',
      dashed: dashed.value,
      draw: autoplay.value ? drawConfig() || undefined : undefined,
    },
    labels: [{ id: 'ab-mid', position: 0.5, text: 'draw' }],
  },
  {
    id: 'ac',
    from: { blockId: 'a' },
    to: { blockId: 'c' },
    style: {
      color: '#e0526c',
      dashed: true,
      draw: autoplay.value ? drawConfig() || undefined : undefined,
    },
  },
])

const sceneKey = computed(() => `${autoplay.value}-${fade.value}-${resets.value}`)

function playAll() {
  linker.value?.draw.play('ab')
  linker.value?.draw.play('ac')
}
function reverseAll() {
  linker.value?.draw.reverse('ab')
  linker.value?.draw.reverse('ac')
}
function pauseAll() {
  linker.value?.draw.pause('ab')
  linker.value?.draw.pause('ac')
}
function restartAll() {
  linker.value?.draw.restart('ab')
  linker.value?.draw.restart('ac')
}
</script>

<template>
  <section class="scene">
    <p class="intro">
      Lines grow from the source port to the target and shrink back.
      <code>draw.play</code> / <code>reverse</code> / <code>pause</code> / <code>restart</code> are per connection. Set
      <code>opacity: { from, to }</code> to fade the stroke, port dots and labels between those ends as it grows (<code
        >true</code
      >
      is 0→1). Static line opacity is a separate layer (<code>lines.opacity</code> / block / <code>style.opacity</code>)
      and does not need draw. Dashed strokes keep their dash pattern. Slide the right-hand block with a CSS
      <code>translate</code> on a <em>parent</em> wrapper (the block itself stays <code>translate: none</code>) — ports
      and lines follow the live box.
    </p>

    <div class="toolbar">
      <button type="button" @click="playAll">play</button>
      <button type="button" @click="reverseAll">reverse</button>
      <button type="button" @click="pauseAll">pause</button>
      <button type="button" @click="restartAll">restart</button>
      <label>
        duration
        <input v-model.number="duration" type="range" min="100" max="2000" step="50" />
        <span>{{ duration }}ms</span>
      </label>
      <label><input v-model="dashed" type="checkbox" /> dashed (green)</label>
      <label><input v-model="fade" type="checkbox" /> fade opacity</label>
      <label>
        from
        <input v-model.number="fadeFrom" type="range" min="0" max="1" step="0.05" :disabled="!fade" />
        <span>{{ fadeFrom }}</span>
      </label>
      <label>
        to
        <input v-model.number="fadeTo" type="range" min="0" max="1" step="0.05" :disabled="!fade" />
        <span>{{ fadeTo }}</span>
      </label>
      <label><input v-model="autoplay" type="checkbox" /> autoplay new lines</label>
      <button type="button" @click="shifted = !shifted">{{ shifted ? 'reset' : 'slide' }} CSS transform</button>
      <button type="button" @click="resets++">remount</button>
    </div>

    <div class="canvas">
      <VisualLinker :key="sceneKey" ref="linker" :connections="connections" :config="config">
        <div v-vl-block="'a'" class="card node node-a">Source</div>
        <div class="slide-wrap" :class="{ 'is-on': shifted }">
          <div v-vl-block="'b'" class="card node node-b">Target</div>
        </div>
        <div v-vl-block="'c'" class="card node node-c">Dashed</div>
      </VisualLinker>
    </div>
  </section>
</template>

<style scoped>
.scene {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.intro {
  color: var(--color-text-muted);
  font-size: 14px;
  max-width: 72ch;
}

.intro code {
  font-family: var(--font-mono);
  font-size: 12px;
  background: var(--color-surface-alt);
  padding: 1px 5px;
  border-radius: 4px;
}

.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  padding: 12px 16px;
  background: var(--color-surface);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  font-size: 12px;
  color: var(--color-text-muted);
}

.toolbar label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.toolbar button {
  font: inherit;
  padding: 4px 10px;
  border-radius: 6px;
  border: 1px solid var(--color-border);
  background: var(--color-surface-alt);
  cursor: pointer;
}

.canvas {
  position: relative;
  height: 280px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-border);
  background: var(--color-surface-alt);
}

.canvas :deep(.vl-container) {
  height: 100%;
}

.node {
  position: absolute;
  width: 120px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.card {
  background: var(--color-surface);
  border: 1.5px solid var(--color-text-faint);
  box-shadow: var(--shadow-md);
  font-weight: 600;
  border-radius: 10px;
}

.node-a {
  left: 32px;
  top: 110px;
}

.slide-wrap {
  position: absolute;
  left: 420px;
  top: 40px;
  transition: translate 600ms ease;
}

.slide-wrap.is-on {
  translate: 80px 70px;
}

.node-b {
  position: relative;
  left: 0;
  top: 0;
}

.node-c {
  left: 420px;
  top: 180px;
}
</style>
