<script setup lang="ts">
/**
 * Puts its slot on the screen of a photographic iPhone X frame
 * (html5-device-mockups, MIT; license text in public/devices/LICENSE.txt).
 * The screen box follows the mockup's geometry, so it scales with the
 * frame width and the notch in the image covers the middle of the status row.
 * A `<sealpixel-editor>` inside lays itself out for a phone because its
 * container is narrower than 768 px.
 */
defineProps<{ width?: string }>();
</script>

<template>
  <figure class="phone-figure" :style="width ? { width } : undefined">
    <div class="phone" role="group" aria-label="Phone preview">
      <div class="phone-screen">
        <div class="phone-status" aria-hidden="true">
          <span>9:41</span>
          <span class="phone-signal">
            <svg viewBox="0 0 24 12" fill="currentColor"><rect x="0" y="8" width="4" height="4" rx="1"/><rect x="6" y="5" width="4" height="7" rx="1"/><rect x="12" y="2" width="4" height="10" rx="1"/><rect x="18" y="0" width="4" height="12" rx="1"/></svg>
            <svg viewBox="0 0 28 12" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="0.75" y="0.75" width="22" height="10.5" rx="3"/><rect x="2.5" y="2.5" width="16" height="7" rx="1.5" fill="currentColor" stroke="none"/><path d="M25.5 4v4" stroke-linecap="round"/></svg>
          </span>
        </div>
        <div class="phone-content"><slot /></div>
        <div class="phone-home" aria-hidden="true"><span></span></div>
      </div>
      <img class="phone-frame" src="/devices/iphone-x.png" alt="" width="726" height="1444" loading="lazy" decoding="async" />
    </div>
    <figcaption class="phone-caption">
      <slot name="caption" />
      <a href="https://github.com/pixelsign/html5-device-mockups" rel="noopener">Device frame: html5-device-mockups (MIT)</a>
    </figcaption>
  </figure>
</template>

<style scoped>
.phone-figure {
  width: min(100%, 340px);
  margin: 24px auto;
}
.phone {
  position: relative;
  aspect-ratio: 726 / 1444;
  filter: drop-shadow(0 24px 32px rgba(0, 0, 0, 0.3));
}
.phone-frame {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  user-select: none;
}
.phone-screen {
  position: absolute;
  top: 3.1856%;
  left: 6.887%;
  width: 86.226%;
  height: 93.629%;
  display: grid;
  grid-template-rows: 5.4% minmax(0, 1fr) 4.2%;
  overflow: hidden;
  border-radius: 11% / 5.2%;
  background: #0f1117;
  color: #eef0f6;
}
.phone-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 8% 0;
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.phone-signal {
  display: inline-flex;
  gap: 5px;
  align-items: center;
}
.phone-signal svg {
  height: 9px;
  width: auto;
}
.phone-content {
  min-height: 0;
}
.phone-content :deep(.live-editor) {
  height: 100%;
  margin: 0;
  border: 0;
  border-radius: 0;
}
.phone-home {
  display: grid;
  place-items: center;
}
.phone-home span {
  width: 36%;
  height: 4px;
  border-radius: 999px;
  background: rgba(238, 240, 246, 0.8);
}
.phone-caption {
  margin-top: 12px;
  text-align: center;
  font-size: 12.5px;
  color: var(--vp-c-text-2);
}
.phone-caption a {
  display: block;
  margin-top: 4px;
  font-size: 11.5px;
  color: var(--vp-c-text-3);
}
</style>
