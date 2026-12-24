<script setup lang="ts">
defineProps<{ title: string, sub?: string }>()
</script>

<template>
  <header class="mb-4 flex flex-wrap items-end gap-x-4 gap-y-2">
    <div class="mr-auto">
      <h1 class="text-xl leading-tight">
        {{ title }}
      </h1>
      <p v-if="sub" class="mt-0.5 text-ink-2">
        {{ sub }}
      </p>
    </div>
    <slot />
  </header>
</template>
