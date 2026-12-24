<template>
  <main class="mx-auto flex min-h-dvh w-full max-w-sm flex-col justify-center px-5 py-10">
    <NuxtLink to="/" class="mb-6 self-start text-ink no-underline hover:no-underline">
      <BrandMark />
    </NuxtLink>
    <slot />
  </main>
</template>
