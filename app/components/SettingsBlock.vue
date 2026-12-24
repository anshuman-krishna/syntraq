<script setup lang="ts">
defineProps<{ title: string, about?: string }>()
</script>

<template>
  <section class="grid gap-x-8 gap-y-3 border-b border-line py-6 first:pt-0 last:border-0 md:grid-cols-[220px_minmax(0,1fr)]">
    <div class="min-w-0">
      <h2 class="text-base">
        {{ title }}
      </h2>
      <p v-if="about" class="mt-1 text-ink-2 wrap-anywhere">
        {{ about }}
      </p>
    </div>
    <div class="min-w-0">
      <slot />
    </div>
  </section>
</template>
