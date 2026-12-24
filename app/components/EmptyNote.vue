<script setup lang="ts">
defineProps<{ title: string }>()
</script>

<template>
  <div class="panel px-5 py-8">
    <h2 class="text-base">
      {{ title }}
    </h2>
    <div class="mt-1 max-w-prose text-ink-2">
      <slot />
    </div>
    <div v-if="$slots.action" class="mt-4 flex flex-wrap gap-2">
      <slot name="action" />
    </div>
  </div>
</template>
