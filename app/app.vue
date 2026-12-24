<script setup lang="ts">
const { theme } = useTheme()
useHead({
  titleTemplate: title => title ? `${title} · syntraq` : 'syntraq',
  htmlAttrs: { 'data-theme': theme },
})
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <ToastList />
</template>
