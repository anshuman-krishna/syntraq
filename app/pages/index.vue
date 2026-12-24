<script setup lang="ts">
definePageMeta({ layout: false })
useHead({
  title: 'a roster for crews that drive, dig and haul',
  meta: [{ name: 'description', content: 'scheduling for trucking, hydrovac and field crews. it checks rest hours, double bookings and shop visits while you move a shift.' }],
})
const { has, plans, reload } = useViewer()
const { busy, error, save } = useSave()

async function openDemo() {
  if (!await save(() => $fetch('/api/demo', { method: 'POST', body: { timezone: browserTimezone() } }))) return
  await reload()
  await navigateTo('/today')
}

const checks = [
  ['one person on two shifts at once', true],
  ['more people on a truck than it has seats', true],
  ['less rest between shifts than your minimum', false],
  ['a week over your hour limit', false],
  ['a truck that is in the shop that day', false],
  ['a truck whose inspection has run out', false],
  ['someone who is marked inactive', false],
] as const
const rest = [
  ['today', 'who is out, who hasn\'t started, and what needs sorting before friday.'],
  ['history', 'every change to a week, by whom and when. step back through it, or undo your own.'],
  ['fleet', 'inspections, repairs and mileage. a truck in the shop shows up on the roster by itself.'],
  ['checklists', 'pre-trips and end-of-day lists, filled in on a phone, tied to the truck.'],
  ['hours', 'rostered and worked hours per person, with nights and weekends, as a csv for payroll.'],
  ['api', 'read-only keys, signed webhooks, and rules that tell someone when a thing happens.'],
] as const
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 md:px-8">
    <header class="flex items-center gap-2 py-4">
      <BrandMark class="mr-auto" />
      <NuxtLink to="/login" class="btn text-ink">
        sign in
      </NuxtLink>
    </header>

    <main>
      <div class="pb-6 pt-10 md:pt-16">
        <h1 class="max-w-[18ch] text-[34px] leading-[1.08] tracking-[-0.01em] md:text-[52px]">
          a roster for crews that drive, dig and haul
        </h1>
        <p class="mt-4 max-w-[56ch] text-base text-pretty text-ink-2">
          move a shift and it tells you what that breaks: who is double-booked, who hasn't slept, which truck is in the shop. this is the real board, so try it.
        </p>
      </div>
      <SampleBoard />
      <div class="mt-4 flex flex-wrap items-center gap-2">
        <button v-if="has.demo" class="btn btn-main" :disabled="busy" @click="openDemo">
          open a sample company
        </button>
        <NuxtLink to="/register" class="btn" :class="has.demo ? 'text-ink' : 'btn-main text-on-accent'">
          set up your own
        </NuxtLink>
        <span v-if="has.demo" class="note">no sign-up. your copy is deleted after a day.</span>
        <span v-if="error" class="text-bad" role="alert">{{ error }}</span>
      </div>

      <section class="mt-16 grid gap-10 md:grid-cols-2">
        <div>
          <h2 class="text-lg">
            what it checks
          </h2>
          <table class="grid-table mt-3 border-t border-line">
            <tbody>
              <tr v-for="[check, blocks] in checks" :key="check">
                <td class="pl-0!">
                  {{ check }}
                </td>
                <td class="num pr-0!">
                  <span class="tag" :class="blocks ? 'tag-bad' : 'tag-warn'">{{ blocks ? 'stops you' : 'warns you' }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div>
          <h2 class="text-lg">
            around the roster
          </h2>
          <dl class="mt-3 border-t border-line">
            <div v-for="[name, text] in rest" :key="name" class="grid grid-cols-[84px_1fr] border-b border-line py-1.5 last:border-0">
              <dt class="font-medium">
                {{ name }}
              </dt>
              <dd class="text-ink-2">
                {{ text }}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section id="plans" class="mt-16">
        <h2 class="text-lg">
          plans
        </h2>
        <div class="panel mt-3 overflow-x-auto" role="region" aria-label="plans" tabindex="0">
          <table class="grid-table min-w-[560px]">
            <thead>
              <tr>
                <th scope="col">
                  plan
                </th>
                <th scope="col" class="text-right!">
                  a month
                </th>
                <th scope="col" class="text-right!">
                  active crew
                </th>
                <th scope="col" class="text-right!">
                  sign-ins
                </th>
                <th scope="col" class="text-right!">
                  shifts a month
                </th>
                <th scope="col" class="text-right!">
                  checklists
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="plan in plans" :key="plan.id">
                <td class="font-medium">
                  {{ plan.name }}
                </td>
                <td class="num">
                  {{ plan.price ? `$${plan.price}` : 'nothing' }}
                </td>
                <td class="num">
                  {{ plan.maxEmployees.toLocaleString('en') }}
                </td>
                <td class="num">
                  {{ plan.maxUsers.toLocaleString('en') }}
                </td>
                <td class="num">
                  {{ plan.maxShiftsPerMonth.toLocaleString('en') }}
                </td>
                <td class="num">
                  {{ plan.maxWorkflows.toLocaleString('en') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>

    <footer class="mt-16 flex flex-wrap gap-x-4 border-t border-line py-6 text-ink-2">
      <span class="mr-auto">a personal project by Anshuman Krishna</span>
      <a href="https://github.com/anshuman-krishna/syntraq">source</a>
    </footer>
  </div>
</template>
