<script setup lang="ts">
import { STOPS } from '~/county/stops'

definePageMeta({ layout: false })
useHead({
  title: 'a roster for crews that drive, dig and haul',
  meta: [{ name: 'description', content: 'scheduling for trucking, hydrovac and field crews. it checks rest hours, double bookings and shop visits while you move a shift.' }],
})
const { has, plans, enter } = useViewer()
const { busy, error, save } = useSave()
const day = provideSampleDay()

async function openDemo() {
  if (await save(() => $fetch('/api/demo', { method: 'POST', body: { timezone: browserTimezone() } }))) await enter(error)
}

const rest = [
  ['today', 'who is out, who hasn\'t started, and what needs sorting before the end of next week.'],
  ['live boards', 'boards that are open somewhere else follow along. nothing moves while you are holding a shift.'],
  ['chat', 'three channels, and comments on a shift for whatever belongs to it.'],
  ['sign-offs', 'ask a manager to agree to a shift or to shop work. nobody can answer their own.'],
  ['rules', 'when something happens, tell someone. a checklist with a fail in it is a good first one.'],
  ['accounts', 'three roles, two-step sign-in, and a log of who changed what in the settings.'],
] as const
</script>

<template>
  <div class="relative" :data-scene="day.scene">
    <CountyScene />

    <div class="relative z-10 mx-auto max-w-[1256px] px-4 md:px-8">
      <div class="first" data-stop>
        <header class="flex items-center gap-2 py-4">
          <BrandMark class="mr-auto" />
          <a href="#plans" class="btn text-ink">plans</a>
          <NuxtLink to="/login" class="btn text-ink">
            sign in
          </NuxtLink>
        </header>
        <div class="words" data-words>
          <h1>a roster for crews that drive, dig and haul</h1>
          <p class="mt-4 max-w-[46ch] text-base text-pretty text-ink-2 md:text-[17px]">
            move a shift and it tells you what that breaks: who is double-booked, who hasn't slept, which truck is in the shop. this is the real board, and the trucks drive what it says. so try it.
          </p>
          <div class="mt-5 flex flex-wrap items-center gap-2">
            <button v-if="has.demo" class="btn btn-main" :disabled="busy" @click="openDemo">
              open a sample company
            </button>
            <NuxtLink to="/register" class="btn" :class="has.demo ? 'text-ink' : 'btn-main text-on-accent'">
              set up your own
            </NuxtLink>
            <span v-if="has.demo" class="basis-full text-[13px] text-ink-2">no sign-up. your copy is deleted after a day.</span>
            <span v-if="error" class="basis-full text-bad" role="alert">{{ error }}</span>
          </div>
        </div>
        <div class="view" />
        <SampleBoard />
      </div>

      <main>
        <DayStop :minute="STOPS[1]!.minute" title="before anybody leaves" side="left">
          <p class="mt-3 text-ink-2">
            the walk-round is a checklist on the driver's phone. it's written in the office, belongs to the truck, and a fail needs a word on what's wrong. this is Ray's.
          </p>
          <SampleTrip />
        </DayStop>

        <DayStop :minute="STOPS[2]!.minute" title="Priya calls in sick" side="right">
          <p class="mt-3 text-ink-2">
            Hydrovac 12 was going to leave at seven. give her shift to somebody else, and every board that is open somewhere moves along. each change is kept with who made it, so it can be taken back.
          </p>
          <SampleSick />
        </DayStop>

        <DayStop :minute="STOPS[3]!.minute" title="what it says no to" side="left">
          <p class="mt-3 text-ink-2">
            every change is checked while you drag it, and again on the server before it is saved. two things it won't save at all. the other five it saves, and keeps on a list until somebody has sorted them out.
          </p>
          <SampleChecks />
        </DayStop>

        <DayStop :minute="STOPS[4]!.minute" title="a truck has to go in" side="right">
          <p class="mt-3 text-ink-2">
            book shop work on the truck and the roster knows about it. nobody finds out at four that there is nothing to drive.
          </p>
          <SampleShop />
        </DayStop>

        <DayStop :minute="STOPS[5]!.minute" title="what payroll asks for" side="left">
          <p class="mt-3 text-ink-2">
            rostered and worked hours for each person, with nights and weekends counted apart, for any dates you pick. this is today so far. move a shift and it goes along.
          </p>
          <SampleHours />
        </DayStop>

        <DayStop :minute="STOPS[6]!.minute" title="after the office has gone home" side="right">
          <p class="mt-3 text-ink-2">
            other software can follow along: a signed webhook for every change, and a read-only api whose keys only open what you pick.
          </p>
          <SampleHook />
        </DayStop>

        <div class="last" data-stop>
          <section class="panel p-5 md:p-7">
            <h2 class="text-xl md:text-2xl">
              around the roster
            </h2>
            <dl class="mt-3 grid border-t border-line md:grid-cols-2 md:gap-x-10">
              <div v-for="[name, text] in rest" :key="name" class="grid grid-cols-[84px_minmax(0,1fr)] border-b border-line py-2">
                <dt class="font-medium">
                  {{ name }}
                </dt>
                <dd class="text-ink-2">
                  {{ text }}
                </dd>
              </div>
            </dl>
          </section>

          <section id="plans" class="panel mt-6 p-5 md:p-7">
            <h2 class="text-xl md:text-2xl">
              plans
            </h2>
            <div class="mt-3 overflow-x-auto" role="region" aria-label="plans" tabindex="0">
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

          <section v-if="has.demo" class="panel mt-6 flex flex-wrap items-center gap-x-6 gap-y-4 p-5 md:p-7">
            <div class="flex-1 basis-72">
              <h2 class="text-xl md:text-2xl">
                now with a whole company
              </h2>
              <p class="mt-2 max-w-[60ch] text-ink-2">
                Harrow Creek has eleven people, seven vehicles and three weeks of shifts, with five problems left in on purpose. the copy you get is yours alone, and nobody asks for an email address.
              </p>
            </div>
            <button class="btn btn-main" :disabled="busy" @click="openDemo">
              open it
            </button>
          </section>

          <footer class="panel mt-6 flex flex-wrap gap-x-4 px-5 py-4 text-ink-2 md:px-7">
            <span class="mr-auto">a personal project by Anshuman Krishna</span>
            <a href="https://github.com/anshuman-krishna/syntraq">source</a>
          </footer>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
/* the words at the top, the board at the bottom, and the county in between */
.first { display: flex; min-height: 100svh; flex-direction: column; padding-bottom: 20px; }
.words { max-width: 640px; padding-top: 24px; }
.view { flex: 1 0 36svh; }
h1 { font-size: clamp(36px, 4.7vw, 64px); line-height: 1.02; letter-spacing: -0.015em; }
.last { padding-block: 90svh 24px; }
@media (width >= 900px) {
  .words { padding-top: 32px; }
  .view { flex-basis: 40px; }
}
/* a laptop shows the whole board without scrolling */
@media (width >= 900px) and (height < 860px) {
  .words { padding-top: 12px; }
  .view { flex-basis: 16px; }
  h1 { font-size: clamp(36px, 4.7vw, 56px); }
}
/* without a county it is a page like any other */
[data-scene='none'] {
  .first { min-height: 0; padding-bottom: 24px; }
  .view { flex: 0 0 32px; }
  .last { padding-top: 0; grid-column: 1 / -1; }
  @media (width >= 900px) { main { display: grid; grid-template-columns: 1fr 1fr; column-gap: 24px; } }
}
@media (scripting: none) {
  .first { min-height: 0; padding-bottom: 24px; }
  .view { flex: 0 0 32px; }
  .last { padding-top: 0; }
}
</style>
