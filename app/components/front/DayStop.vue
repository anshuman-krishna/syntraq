<script setup lang="ts">
import { fromMinutes } from '#shared/time'

const { minute } = defineProps<{ minute: number, title: string, side: 'left' | 'right' }>()
const id = useId()
const time = fromMinutes(minute)
const day = useSampleDay()
</script>

<template>
  <section class="stop" :data-side="side" :data-plain="day.scene === 'none' || undefined" :aria-labelledby="id">
    <div class="panel sheet" data-stop>
      <h2 :id="id" class="flex items-baseline gap-3 text-xl leading-tight md:text-2xl">
        <span class="shrink-0 font-narrow font-medium text-ink-3">{{ time }}</span>{{ title }}
      </h2>
      <slot />
    </div>
  </section>
</template>

<style scoped>
/* room above, in which the county is all there is to see */
.stop { display: flex; justify-content: flex-start; padding-block: 62svh 8svh; }
.sheet { width: 100%; padding: 20px 20px 22px; }
@media (width >= 900px) {
  .stop { align-items: center; min-height: 170svh; padding-block: 20svh; }
  .stop[data-side='right'] { justify-content: flex-end; }
  .sheet { max-width: 468px; padding: 26px 28px 28px; }
}
/* no county, no reason to leave room for it */
.stop[data-plain] { min-height: 0; padding-block: 0 24px; align-items: stretch; }
.stop[data-plain] .sheet { max-width: none; }
@media (scripting: none) { .stop { min-height: 0; padding-block: 0 24px; } }
</style>
