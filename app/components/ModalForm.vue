<script setup lang="ts">
const { title, submit = 'save', busy = false, error = '', wide = false } = defineProps<{
  title: string
  submit?: string
  busy?: boolean
  error?: string
  wide?: boolean
}>()
const emit = defineEmits<{ submit: [], close: [] }>()
const dialog = useTemplateRef('dialog')
const heading = useId()
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="panel w-[calc(100vw-24px)] p-0"
    :class="wide ? 'max-w-2xl' : 'max-w-md'"
    :aria-labelledby="heading"
    @close="emit('close')"
    @click.self="dialog?.close()"
  >
    <form class="flex max-h-[85dvh] flex-col" @submit.prevent="emit('submit')">
      <h2 :id="heading" class="border-b border-line px-4 py-3 text-base">
        {{ title }}
      </h2>
      <div class="flex flex-col gap-3 overflow-y-auto px-4 py-4">
        <slot />
      </div>
      <div class="flex items-center gap-2 border-t border-line px-4 py-3">
        <p v-if="error" class="mr-auto text-bad" role="alert">
          {{ error }}
        </p>
        <slot v-else name="aside">
          <span class="mr-auto" />
        </slot>
        <button type="button" class="btn" @click="dialog?.close()">
          cancel
        </button>
        <button class="btn btn-main" :disabled="busy">
          {{ submit }}
        </button>
      </div>
    </form>
  </dialog>
</template>
