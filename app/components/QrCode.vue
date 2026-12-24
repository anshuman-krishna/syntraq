<script setup lang="ts">
import { encode } from 'uqr'

const { text } = defineProps<{ text: string }>()
const code = computed(() => encode(text, { border: 2 }))
const path = computed(() => code.value.data.flatMap((row, y) => row.map((on, x) => on ? `M${x} ${y}h1v1h-1z` : '')).join(''))
</script>

<template>
  <!-- phones read dark on light, so this one keeps its colours in the dark theme -->
  <svg :viewBox="`0 0 ${code.size} ${code.size}`" class="size-44" shape-rendering="crispEdges" role="img" aria-label="qr code for an authenticator app">
    <rect :width="code.size" :height="code.size" fill="#fff" />
    <path :d="path" fill="#000" />
  </svg>
</template>
