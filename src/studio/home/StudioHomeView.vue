<template>
  <div class="flex min-h-full shrink-0 flex-col">
    <!-- 起稿区按实际内容撑开，短窗滚动时快捷入口仍完整可见。 -->
    <section
      class="studio-hero-stage shrink-0 border-b border-border px-6 pt-8 pb-7 [@media(max-height:820px)]:pt-5 [@media(max-height:820px)]:pb-5"
    >
      <div class="mx-auto max-w-[880px] space-y-5 [@media(max-height:820px)]:space-y-4">
        <!-- 标题直接引导起稿，能力说明放在输入区上方作为补充。 -->
        <div class="stagger-in space-y-2.5 text-center" style="--stagger: 0">
          <h1
            class="text-[27px] font-semibold tracking-[-0.03em] text-foreground sm:text-[32px] leading-[1.2]"
          >
            <template v-if="isEn">
              What would you like to
              <span>present?</span>
            </template>
            <template v-else> 今天想和大家分享什么？ </template>
          </h1>
          <p class="text-sm leading-relaxed text-muted-foreground">
            {{
              isEn
                ? 'Start with a topic, a template, or your own source material.'
                : '从一个主题开始，也可以带上模板和自己的资料。'
            }}
          </p>
        </div>

        <!-- Tactile Multi-Modal AI Composer with Rotating Aurora Beam -->
        <form
          :class="[
            'composer-surface stagger-in p-4 space-y-3',
            composerFlashing && 'composer-flash',
          ]"
          style="--stagger: 1"
          @submit.prevent="submitPrompt"
        >
          <!-- Selected Context Chips -->
          <div
            v-if="store.state.composerTemplateName || store.state.composerLibraries.length"
            class="flex flex-wrap items-center gap-1.5 pb-1"
          >
            <span
              v-if="store.state.composerTemplateName"
              class="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11.5px] font-medium text-sky-900 dark:border-sky-400/30 dark:bg-sky-500/14 dark:text-sky-200"
            >
              <LayoutTemplate class="size-3" aria-hidden="true" />
              <span>{{ store.state.composerTemplateName }}</span>
              <button
                type="button"
                :aria-label="isEn ? 'Remove template' : '移除模板'"
                class="ml-0.5 cursor-pointer rounded p-0.5 hover:bg-black/10"
                @click="clearTemplate()"
              >
                <X class="size-2.5" aria-hidden="true" />
              </button>
            </span>

            <span
              v-for="kb in store.state.composerLibraries"
              :key="kb.id"
              class="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11.5px] font-medium text-blue-900 dark:border-blue-400/30 dark:bg-blue-500/14 dark:text-blue-200"
            >
              <BookOpen class="size-3" aria-hidden="true" />
              <span>{{ kb.name }}</span>
              <button
                type="button"
                :aria-label="(isEn ? 'Remove ' : '移除知识库 ') + kb.name"
                class="ml-0.5 cursor-pointer rounded p-0.5 hover:bg-black/10"
                @click="removeLibrary(kb.id)"
              >
                <X class="size-2.5" aria-hidden="true" />
              </button>
            </span>
          </div>

          <!-- Prompt Input -->
          <div>
            <label :for="promptId" class="sr-only">
              {{ isEn ? 'Presentation topic or outline' : '演示文稿主题或要求' }}
            </label>
            <textarea
              :id="promptId"
              ref="promptTextareaRef"
              v-model="store.state.composerTopic"
              rows="3"
              maxlength="4000"
              :placeholder="
                fullAccess
                  ? isEn
                    ? 'Describe your slides. Generation will start without confirmation.'
                    : '输入演示主题和要求，直接开始制作，无需确认。'
                  : isEn
                    ? 'Ask a question or describe a presentation. We will review the plan before generating slides.'
                    : '输入演示主题，或先问个问题。制作 PPT 前，我会和你确认方案。'
              "
              class="w-full resize-none bg-transparent px-1 text-[14.5px] leading-relaxed text-foreground placeholder:text-muted-foreground outline-none"
              @keydown.enter="handlePromptEnter"
            />
          </div>

          <!-- Composer Bottom Bar -->
          <div
            class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-900/[0.06] pt-2.5 dark:border-white/[0.07]"
          >
            <div class="flex flex-wrap items-center gap-1.5">
              <!-- Knowledge Base Picker Dropdown -->
              <DropdownMenuRoot :modal="false" @update:open="onKbDropdownOpen">
                <DropdownMenuTrigger as-child>
                  <button
                    type="button"
                    class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-secondary/70 px-2.5 text-[12px] font-medium text-foreground transition-all hover:border-blue-600/40 hover:bg-blue-50/70 active:scale-[0.97] dark:hover:border-blue-400/40 dark:hover:bg-blue-500/12"
                  >
                    <BookOpen
                      class="size-3.5 text-blue-600 dark:text-blue-400"
                      aria-hidden="true"
                    />
                    <span>
                      {{
                        store.state.composerLibraries.length
                          ? isEn
                            ? `${store.state.composerLibraries.length} Knowledge Base(s)`
                            : `已挂载 ${store.state.composerLibraries.length} 个知识库`
                          : isEn
                            ? 'Ground Knowledge'
                            : '挂载知识库'
                      }}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent
                    align="start"
                    :side-offset="6"
                    class="studio-menu z-50 w-64 rounded-xl border border-border bg-popover/95 p-1.5 text-popover-foreground shadow-[var(--shadow-floating)] backdrop-blur-xl"
                  >
                    <div class="px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                      {{ isEn ? 'Select Grounding Datasets' : '选择创作引用的知识库' }}
                    </div>
                    <template v-if="!session.me">
                      <div class="px-2.5 py-3 text-[12px] text-muted-foreground">
                        {{
                          isEn
                            ? 'Sign in to attach private knowledge bases.'
                            : '登录后可挂载个人或团队私有知识库。'
                        }}
                      </div>
                    </template>
                    <template v-else-if="availableKbs.length">
                      <DropdownMenuItem
                        v-for="kb in availableKbs"
                        :key="kb.id"
                        class="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                        @select.prevent="toggleLibrary(kb)"
                      >
                        <span class="truncate">{{ kb.name }}</span>
                        <Check
                          v-if="store.state.composerLibraries.some((i) => i.id === kb.id)"
                          class="size-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                        />
                      </DropdownMenuItem>
                    </template>
                    <div v-else class="px-2.5 py-3 text-[12px] text-muted-foreground">
                      {{ isEn ? 'No knowledge bases yet.' : '当前空间暂无知识库' }}
                    </div>
                    <DropdownMenuSeparator class="my-1 h-px bg-border" />
                    <DropdownMenuItem
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-blue-700 outline-none data-[highlighted]:bg-secondary dark:text-blue-300"
                      @select="store.navigate('knowledge')"
                    >
                      <ArrowUpRight class="size-3.5" aria-hidden="true" />
                      <span>{{ isEn ? 'Manage Knowledge Studio' : '前往知识库工作台管理' }}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>

              <!-- Template Selector Shortcut -->
              <button
                type="button"
                class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-secondary/70 px-2.5 text-[12px] font-medium text-foreground transition-all hover:border-sky-600/40 hover:bg-sky-50/70 active:scale-[0.97] dark:hover:border-sky-400/40 dark:hover:bg-sky-500/12"
                @click="store.navigate('templates')"
              >
                <LayoutTemplate
                  class="size-3.5 text-sky-600 dark:text-sky-400"
                  aria-hidden="true"
                />
                <span>{{ isEn ? 'Choose Template' : '选用版式模板' }}</span>
              </button>

              <AuthoringMode v-model="fullAccess" :is-en="isEn" />
            </div>

            <div class="flex items-center gap-2">
              <span v-if="createError" class="text-[12px] text-destructive">
                {{ createError }}
              </span>
              <button
                type="submit"
                :disabled="creating || !store.state.composerTopic.trim()"
                class="btn-aurora inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl px-4 text-[13px] font-semibold disabled:cursor-not-allowed disabled:bg-[var(--disabled-bg)] disabled:bg-none disabled:text-[var(--disabled-text)] disabled:shadow-none"
              >
                <Sparkles class="size-3.5" aria-hidden="true" />
                <span>
                  {{
                    creating ? (isEn ? 'Creating…' : '正在创建…') : isEn ? 'Start chat' : '开始对话'
                  }}
                </span>
                <kbd class="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px] leading-none">
                  Enter
                </kbd>
              </button>
            </div>
          </div>
        </form>

        <!-- Starter Inspiration Chips with Ripple Trigger -->
        <div
          class="stagger-in flex flex-wrap items-center justify-center gap-2"
          style="--stagger: 2"
        >
          <button
            v-for="chip in starterPrompts"
            :key="chip.short"
            type="button"
            class="group inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-slate-900/[0.08] bg-white/85 px-3.5 py-1.5 text-[12px] font-medium text-ink-secondary shadow-2xs backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-600/40 hover:bg-white hover:text-foreground hover:shadow-xs active:scale-95 dark:border-white/[0.1] dark:bg-white/[0.05] dark:hover:border-blue-400/45 dark:hover:bg-white/[0.1]"
            @click="applyStarterChip(chip.full)"
          >
            <component :is="chip.icon" class="size-3.5 text-primary" aria-hidden="true" />
            <span>{{ chip.short }}</span>
          </button>
        </div>

        <!-- 4 Tactile Bento Quick-Launch Cards with Spotlight + Interactive Micro-Art -->
        <div class="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4">
          <button
            v-for="(card, idx) in quickLaunchCards"
            :key="card.id"
            v-spotlight
            type="button"
            :style="{ '--stagger': idx + 3 }"
            class="stagger-in spring-lift group flex cursor-pointer flex-col gap-3 overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-card/95 p-3.5 text-left shadow-[var(--shadow-card)] backdrop-blur-md hover:border-blue-600/35 hover:shadow-[var(--shadow-bento)] dark:border-white/[0.09] dark:hover:border-blue-400/35"
            @click="card.run()"
          >
            <!-- Top Row: Icon + Interactive Micro-Stage Graphic -->
            <div class="flex w-full items-center justify-between gap-2">
              <span
                :class="[
                  'grid size-9 shrink-0 place-items-center rounded-xl border shadow-2xs transition-transform duration-250 ease-[var(--ease-spring)] group-hover:scale-108',
                  card.iconTone,
                ]"
              >
                <component :is="card.icon" class="size-4" aria-hidden="true" />
              </span>

              <!-- 专属微缩交互动效插画 -->
              <div class="relative flex h-9 w-16 items-center justify-end" aria-hidden="true">
                <!-- 1. 扇形展开 16:9 画布叠层 -->
                <template v-if="card.id === 'blank'">
                  <span
                    class="absolute right-3 h-6 w-9 rounded border border-blue-500/25 bg-blue-500/10 transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-translate-x-2.5 group-hover:-rotate-8"
                  />
                  <span
                    class="absolute right-1.5 h-6 w-9 rounded border border-sky-500/30 bg-sky-500/15 transition-transform duration-300 ease-[var(--ease-spring)] group-hover:-translate-y-1"
                  />
                  <span
                    class="relative h-6 w-9 rounded border border-blue-600/40 bg-gradient-to-br from-blue-500/25 to-sky-500/25 shadow-2xs transition-transform duration-300 ease-[var(--ease-spring)] group-hover:translate-x-1 group-hover:rotate-6"
                  />
                </template>

                <!-- 2. 激光扫描解析 PPTX -->
                <template v-else-if="card.id === 'import'">
                  <div
                    class="relative h-7 w-11 overflow-hidden rounded border border-sky-500/35 bg-sky-500/10 p-1"
                  >
                    <div class="h-1 w-5 rounded-full bg-sky-600/50 dark:bg-sky-300/60" />
                    <div class="mt-1 flex gap-0.5">
                      <span class="h-2.5 w-3 rounded-xs bg-sky-500/30" />
                      <span class="h-2.5 flex-1 rounded-xs bg-blue-500/30" />
                    </div>
                    <span
                      class="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-sky-500 to-transparent opacity-0 group-hover:animate-[laser-scan_1.3s_ease-in-out_infinite]"
                    />
                  </div>
                </template>

                <!-- 3. 模板色板层叠 -->
                <template v-else-if="card.id === 'templates'">
                  <div class="flex items-end gap-1">
                    <span
                      class="h-4 w-3 rounded-sm bg-gradient-to-t from-blue-600 to-blue-400 transition-all duration-300 group-hover:h-6"
                    />
                    <span
                      class="h-6 w-3 rounded-sm bg-gradient-to-t from-sky-600 to-sky-400 transition-all duration-300 group-hover:h-7"
                    />
                    <span
                      class="h-5 w-3 rounded-sm bg-gradient-to-t from-amber-500 to-amber-300 transition-all duration-300 group-hover:h-6.5"
                    />
                  </div>
                </template>

                <!-- 4. 知识图谱脉冲节点 -->
                <template v-else>
                  <div class="relative flex items-center gap-1.5">
                    <span
                      class="size-2.5 rounded-full bg-amber-500/80 ring-3 ring-amber-500/20 transition-transform duration-300 group-hover:scale-125"
                    />
                    <span class="h-[1.5px] w-3 bg-blue-500/50" />
                    <span
                      class="size-3 rounded-full bg-blue-500 ring-4 ring-blue-500/20 transition-transform duration-300 group-hover:scale-125"
                    />
                  </div>
                </template>
              </div>
            </div>

            <!-- Title & Subtitle -->
            <div class="w-full min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="truncate text-[13px] font-semibold text-foreground">
                  {{ card.title }}
                </span>
                <ArrowUpRight
                  class="size-3.5 shrink-0 text-blue-600 opacity-0 -translate-x-1 translate-y-1 transition-all duration-200 group-hover:translate-x-0 group-hover:translate-y-0 group-hover:opacity-100 dark:text-blue-400"
                  aria-hidden="true"
                />
              </div>
              <span class="mt-0.5 line-clamp-1 block text-[11.5px] text-muted-foreground">
                {{ card.desc }}
              </span>
            </div>
          </button>
        </div>
      </div>

      <input ref="pptxInputRef" type="file" accept=".pptx" class="sr-only" @change="onPickPptx" />
    </section>

    <!-- 下半部分：演示文稿画廊与全功能列表管理 -->
    <section class="workspace-frame flex-1 space-y-4 py-[var(--workspace-top)]">
      <!-- Toolbar: Status Filter Pills + Search + View Switcher -->
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2">
          <h2 class="workspace-section-title mr-2">
            {{
              session.me
                ? isEn
                  ? 'Presentations'
                  : '演示文稿库'
                : isEn
                  ? 'Featured Slide Showcases'
                  : '精选演示样稿（免登录可直接打开体验）'
            }}
          </h2>

          <div
            v-if="session.me"
            class="inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-border bg-secondary/75 p-0.5"
          >
            <button
              v-for="tab in statusTabs"
              :key="tab.value"
              type="button"
              :class="[
                'h-7 cursor-pointer rounded-lg px-2.5 text-[12px] font-medium transition-all duration-180',
                statusFilter === tab.value
                  ? 'bg-card text-foreground shadow-2xs ring-1 ring-slate-900/[0.05] dark:ring-white/[0.08]'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              :aria-pressed="statusFilter === tab.value"
              @click="changeStatusFilter(tab.value)"
            >
              {{ tab.label }}
            </button>
          </div>
        </div>

        <div v-if="session.me" class="flex flex-wrap items-center gap-2">
          <div class="relative w-56">
            <Search
              class="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              v-model="searchQuery"
              :aria-label="isEn ? 'Search presentations' : '搜索文稿标题'"
              type="search"
              :placeholder="isEn ? 'Search decks…' : '搜索文稿标题…'"
              class="h-8.5 w-full rounded-xl border border-border bg-card pl-8 pr-3 text-[12.5px] text-foreground placeholder:text-muted-foreground outline-none transition-all focus:border-blue-600 focus:ring-3 focus:ring-blue-500/12"
              @keydown.enter="applySearch()"
            />
          </div>

          <div
            class="inline-flex items-center rounded-xl border border-border bg-secondary/75 p-0.5"
          >
            <button
              type="button"
              :aria-label="isEn ? 'Grid view' : '画廊视图'"
              :aria-pressed="viewMode === 'grid'"
              :class="[
                'inline-flex size-7 cursor-pointer items-center justify-center rounded-lg transition-all',
                viewMode === 'grid'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              @click="viewMode = 'grid'"
            >
              <LayoutGrid class="size-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              :aria-label="isEn ? 'Table view' : '列表视图'"
              :aria-pressed="viewMode === 'table'"
              :class="[
                'inline-flex size-7 cursor-pointer items-center justify-center rounded-lg transition-all',
                viewMode === 'table'
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground',
              ]"
              @click="viewMode = 'table'"
            >
              <List class="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <Alert v-if="listError" tone="error" class="my-0">{{ listError }}</Alert>

      <div
        v-if="!session.me"
        class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      >
        <button
          v-for="(sample, idx) in guestShowcaseCards"
          :key="sample.id"
          v-spotlight
          type="button"
          :style="{ '--stagger': idx + 5 }"
          :aria-label="(isEn ? 'Open sample: ' : '打开样例：') + sample.title"
          class="stagger-in spring-lift group flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-[var(--shadow-card)] hover:border-blue-600/35 hover:shadow-[var(--shadow-bento)] dark:hover:border-blue-400/45"
          @click="store.openLocalCanvas({ title: sample.title, document: sample.document })"
        >
          <div
            class="relative aspect-video w-full overflow-hidden border-b border-border"
            aria-hidden="true"
          >
            <ProposalPreviewSlide
              :slide="sample.document.slides[0]!"
              :width="sample.document.width"
              :height="sample.document.height"
            />
          </div>
          <div class="flex w-full items-center justify-between gap-2 px-3.5 py-3">
            <div class="min-w-0 space-y-0.5">
              <span class="line-clamp-2 font-semibold text-foreground">
                {{ sample.title }}
              </span>
              <span class="block text-xs text-muted-foreground">
                {{ sample.document.slides.length }}
                {{ isEn ? 'pages · Open in canvas' : '页 · 打开体验' }}
              </span>
            </div>
            <ArrowUpRight class="size-4 shrink-0 text-primary" aria-hidden="true" />
          </div>
        </button>
      </div>

      <!-- Authenticated User Decks -->
      <template v-else>
        <!-- Loading Skeletons -->
        <div
          v-if="loadingDecks && !decks.length"
          class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          <div
            v-for="i in 4"
            :key="i"
            class="overflow-hidden rounded-2xl border border-border bg-card"
          >
            <Skeleton class="aspect-video w-full rounded-none" />
            <div class="p-3.5 space-y-2">
              <Skeleton class="h-4 w-2/3" />
              <Skeleton class="h-3 w-1/3" />
            </div>
          </div>
        </div>

        <!-- Empty State -->
        <div v-else-if="listError && !decks.length" class="flex justify-center py-6">
          <Button size="sm" variant="outline" @click="loadDecks()">{{
            isEn ? 'Retry loading presentations' : '重新读取文稿'
          }}</Button>
        </div>
        <div
          v-else-if="!decks.length"
          class="catalog-empty flex flex-col items-center justify-center px-6 py-8 text-center"
        >
          <div
            class="grid size-12 place-items-center rounded-2xl border border-blue-500/25 bg-blue-500/10 text-blue-700 shadow-2xs dark:text-blue-300"
          >
            <Presentation class="size-5.5" aria-hidden="true" />
          </div>
          <h3 class="mt-3 text-[14.5px] font-semibold text-foreground">
            {{
              searchQuery || statusFilter
                ? isEn
                  ? 'No matching presentations'
                  : '没有匹配的演示文稿'
                : isEn
                  ? 'No presentations yet'
                  : '还没有创建演示文稿'
            }}
          </h3>
          <p
            v-if="!searchQuery.trim() && !statusFilter"
            class="mt-1 max-w-sm text-[12.5px] text-muted-foreground"
          >
            {{
              isEn
                ? 'Enter a topic above to generate with AI, or launch a blank 16:9 canvas.'
                : '在上方输入任意主题交由 AI 生成，或直接创建空白 16:9 演示画布。'
            }}
          </p>
          <div class="mt-4 flex items-center gap-2">
            <Button
              v-if="searchQuery.trim() || statusFilter"
              size="sm"
              variant="outline"
              @click="clearDeckFilters()"
            >
              {{ isEn ? 'Clear filters' : '清除筛选' }}
            </Button>
            <Button v-else size="sm" @click="createBlankCloudDeck()">
              <Plus class="size-3.5" aria-hidden="true" />
              {{ isEn ? 'New Blank Deck' : '新建空白文稿' }}
            </Button>
          </div>
        </div>

        <!-- Grid Gallery View -->
        <div
          v-else-if="viewMode === 'grid'"
          class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          <article
            v-for="(deck, idx) in decks"
            :key="deck.id"
            v-spotlight
            :style="{ '--stagger': Math.min(idx, 10) }"
            class="stagger-in spring-lift group flex flex-col overflow-hidden rounded-2xl border border-slate-900/[0.08] bg-card shadow-[var(--shadow-card)] hover:border-blue-600/35 hover:shadow-[var(--shadow-bento)] dark:border-white/[0.09]"
          >
            <div
              class="relative aspect-video w-full cursor-pointer overflow-hidden border-b border-border bg-secondary"
              @click="store.openCloudDeck(deck.id)"
            >
              <div
                class="h-full w-full transition-transform duration-500 ease-[var(--ease-apple)] group-hover:scale-[1.035]"
              >
                <DeckCover :deck-id="deck.id" :title="deck.title" :updated-at="deck.updatedAt" />
              </div>

              <div
                class="absolute inset-0 flex items-center justify-center bg-slate-950/32 opacity-0 backdrop-blur-[2px] transition-opacity duration-220 group-hover:opacity-100 group-focus-within:opacity-100"
              >
                <span
                  class="inline-flex translate-y-2 items-center gap-1.5 rounded-xl bg-white px-3.5 py-1.5 text-[12px] font-semibold text-slate-950 shadow-lg transition-transform duration-250 ease-[var(--ease-spring)] group-hover:translate-y-0"
                >
                  {{ isEn ? 'Open Canvas' : '打开画布' }}
                  <ArrowUpRight class="size-3.5 text-blue-600" />
                </span>
              </div>
            </div>

            <div class="flex items-center justify-between gap-2 px-3.5 py-2.5">
              <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5">
                  <Star
                    v-if="deck.favorite"
                    class="size-3.5 shrink-0 fill-amber-400 text-amber-500"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    :title="deck.title"
                    class="cursor-pointer truncate text-left text-[13.5px] font-semibold text-foreground transition-colors hover:text-blue-700 dark:hover:text-blue-300"
                    @click="store.openCloudDeck(deck.id)"
                  >
                    {{ deck.title }}
                  </button>
                </div>
                <div class="mt-0.5 flex items-center gap-2 text-[11.5px] text-muted-foreground">
                  <CapabilityBadge :tone="deckStatusTone(deck.status)" dot>
                    {{ deckStatusName(deck.status) }}
                  </CapabilityBadge>
                  <span class="tabular-nums">{{ formatDateTime(deck.updatedAt) }}</span>
                </div>
              </div>

              <!-- Quick Row Menu -->
              <DropdownMenuRoot :modal="false">
                <DropdownMenuTrigger as-child>
                  <button
                    type="button"
                    :aria-label="isEn ? `More actions for ${deck.title}` : `${deck.title} 更多操作`"
                    class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    <MoreHorizontal class="size-4" aria-hidden="true" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent
                    align="end"
                    :side-offset="4"
                    class="studio-menu z-50 w-44 rounded-xl border border-border bg-popover/95 p-1 text-popover-foreground shadow-[var(--shadow-floating)] backdrop-blur-xl"
                  >
                    <DropdownMenuItem
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                      @select="store.openCloudDeck(deck.id)"
                    >
                      <ArrowUpRight class="size-3.5 text-muted-foreground" />
                      <span>{{ isEn ? 'Open Studio' : '进入编辑画布' }}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                      @select="toggleStar(deck)"
                    >
                      <Star class="size-3.5 text-muted-foreground" />
                      <span>
                        {{
                          deck.favorite
                            ? isEn
                              ? 'Remove Star'
                              : '取消星标'
                            : isEn
                              ? 'Star Deck'
                              : '设为星标'
                        }}
                      </span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                      @select="promptRename(deck)"
                    >
                      <Pencil class="size-3.5 text-muted-foreground" />
                      <span>{{ isEn ? 'Rename' : '重命名' }}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      v-if="deck.status !== 'trashed'"
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] outline-none data-[highlighted]:bg-secondary"
                      @select="duplicateDeck(deck)"
                    >
                      <Copy class="size-3.5 text-muted-foreground" />
                      <span>{{ isEn ? 'Duplicate' : '复制副本' }}</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator class="my-1 h-px bg-border" />
                    <DropdownMenuItem
                      v-if="deck.status === 'trashed'"
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-blue-700 outline-none data-[highlighted]:bg-secondary dark:text-blue-300"
                      @select="restoreFromTrash(deck)"
                    >
                      <RotateCcw class="size-3.5" />
                      <span>{{ isEn ? 'Restore Deck' : '从回收站恢复' }}</span>
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      v-else
                      class="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-destructive outline-none data-[highlighted]:bg-destructive/10"
                      @select="moveToTrash(deck)"
                    >
                      <Trash2 class="size-3.5" />
                      <span>{{ isEn ? 'Move to Trash' : '移入回收站' }}</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </DropdownMenuRoot>
            </div>
          </article>
        </div>

        <!-- High-Density Table View -->
        <div v-else class="data-table-frame">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ isEn ? 'Title' : '文稿标题' }}</th>
                <th class="w-32">{{ isEn ? 'Status' : '状态' }}</th>
                <th class="w-44">{{ isEn ? 'Updated' : '最近更新' }}</th>
                <th class="w-28 text-right">{{ isEn ? 'Actions' : '操作' }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="deck in decks" :key="deck.id">
                <td>
                  <div class="flex min-w-0 items-center gap-2.5">
                    <Star
                      v-if="deck.favorite"
                      class="size-3.5 shrink-0 fill-amber-400 text-amber-500"
                    />
                    <button
                      type="button"
                      class="cursor-pointer truncate font-medium text-foreground hover:text-blue-700 hover:underline dark:hover:text-blue-300"
                      @click="store.openCloudDeck(deck.id)"
                    >
                      {{ deck.title }}
                    </button>
                  </div>
                </td>
                <td>
                  <CapabilityBadge :tone="deckStatusTone(deck.status)" dot>
                    {{ deckStatusName(deck.status) }}
                  </CapabilityBadge>
                </td>
                <td class="tabular-nums text-[12px] text-muted-foreground">
                  {{ formatDateTime(deck.updatedAt) }}
                </td>
                <td class="text-right">
                  <div class="inline-flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      class="h-7 px-2 text-[12px]"
                      @click="store.openCloudDeck(deck.id)"
                    >
                      {{ isEn ? 'Open' : '打开' }}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      class="h-7 px-2 text-[12px]"
                      @click="promptRename(deck, $event)"
                    >
                      {{ isEn ? 'Rename' : '重命名' }}
                    </Button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <PaginationBar
          :page="pageIndex + 1"
          :page-size="pageSize"
          :total="totalCount"
          :has-next="!!nextCursor"
          :disabled="loadingDecks"
          @update:pageSize="changePageSize"
          @first="goFirstPage"
          @prev="goPrevPage"
          @next="goNextPage"
        />
      </template>
    </section>

    <!-- Rename Dialog -->
    <Dialog
      :open="!!renamingDeck"
      :title="isEn ? 'Rename Presentation' : '重命名演示文稿'"
      :trigger="renameTrigger"
      :close-disabled="renameSaving"
      show-close
      class="max-w-[420px]"
      @dismiss="renamingDeck = null"
    >
      <form class="space-y-4 pt-1" @submit.prevent="submitRename">
        <Alert v-if="renameError" tone="error" class="my-0">{{ renameError }}</Alert>
        <Input
          v-model="renameTitle"
          :aria-label="isEn ? 'Presentation name' : '文稿名称'"
          autofocus
          required
          maxlength="160"
        />
        <div class="flex justify-end gap-2">
          <Button
            variant="outline"
            type="button"
            :disabled="renameSaving"
            @click="renamingDeck = null"
          >
            {{ isEn ? 'Cancel' : '取消' }}
          </Button>
          <Button type="submit" :disabled="renameSaving || !renameTitle.trim()">
            {{ isEn ? 'Save' : '保存' }}
          </Button>
        </div>
      </form>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, markRaw, onMounted, ref, useId, watch } from 'vue'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import {
  ArrowUpRight,
  BookOpen,
  ChartColumn,
  Network,
  Rocket,
  Check,
  Copy,
  FilePlus2,
  FileUp,
  LayoutGrid,
  LayoutTemplate,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from '@lucide/vue'
import type {
  Accepted,
  Deck,
  DeckCreated,
  DeckList,
  DeckVersion,
  KnowledgeBase,
  KnowledgeList,
  SourcePolicyRevision,
  Task,
  WorkspaceSnapshot,
} from '@aippt/protocol/types'
import Alert from '@/components/ui/Alert.vue'
import Button from '@/components/ui/Button.vue'
import Dialog from '@/components/ui/Dialog.vue'
import Input from '@/components/ui/Input.vue'
import Skeleton from '@/components/ui/Skeleton.vue'
import { readPPTXFile } from '@/hooks/useImport'
import { conversationRecovery } from '@/modules/authoring/conversation-recovery'
import AuthoringMode from '../components/AuthoringMode.vue'
import ProposalPreviewSlide from '@/modules/authoring/ProposalPreviewSlide.vue'
import { isTaskFinished } from '@/modules/authoring/task-state'
import { blankLocalPptistDocument } from '@/modules/exports/local-document'
import { useLocale } from '@/modules/i18n'
import { useSession } from '@/modules/identity/session'
import { api } from '@/modules/shared/api'
import { formatDateTime } from '@/modules/shared/format'
import { pollWhile } from '@/modules/shared/wait-until'
import { useWorkspaceScope } from '@/modules/shell/workspace-scope'
import DeckCover from '@/modules/workbench/DeckCover.vue'
import CapabilityBadge, { type CapabilityTone } from '../components/CapabilityBadge.vue'
import PaginationBar from '../components/PaginationBar.vue'
import { vSpotlight } from '../directives/v-spotlight'
import { useStudioStore } from '../state/studio-store'
import { showcaseDocument, type ShowcaseSample } from './showcase-document'

const store = useStudioStore()
const session = useSession()
const { activeScope } = useWorkspaceScope()
const { locale } = useLocale()
const isEn = computed(() => locale.value === 'en-US')
const promptId = useId()

function scopeParam() {
  return activeScope.value === 'personal' ? {} : { workspaceId: activeScope.value }
}

const pptxInputRef = ref<HTMLInputElement | null>(null)
const promptTextareaRef = ref<HTMLTextAreaElement | null>(null)
const composerFlashing = ref(false)
const creating = ref(false)
const fullAccess = ref(false)
const parsingPptx = ref(false)
const createError = ref('')
const availableKbs = ref<KnowledgeBase[]>([])

// Decks Pagination & Filtering State
const decks = ref<Deck[]>([])
const loadingDecks = ref(false)
const listError = ref('')
const viewMode = ref<'grid' | 'table'>('grid')
const statusFilter = ref<string>('')
const searchQuery = ref('')
const pageSize = ref(12)
const pageIndex = ref(0)
const totalCount = ref<number | null>(null)
const nextCursor = ref<string | null>(null)
let cursorHistory: (string | null)[] = [null]

// Rename modal state
const renamingDeck = ref<Deck | null>(null)
const renameTrigger = ref<HTMLElement | null>(null)
const renameTitle = ref('')
const renameSaving = ref(false)
const renameError = ref('')

function applyStarterChip(fullPrompt: string) {
  store.state.composerTopic = fullPrompt
  composerFlashing.value = false
  requestAnimationFrame(() => {
    composerFlashing.value = true
    promptTextareaRef.value?.focus()
    window.setTimeout(() => {
      composerFlashing.value = false
    }, 520)
  })
}

const starterPrompts = computed(() => [
  {
    icon: ChartColumn,
    short: isEn.value ? 'Q4 Executive Business Review' : '2026 Q4 经营战略复盘汇报',
    full: isEn.value
      ? 'Create a 10-slide Q4 Executive Business Review covering revenue growth, unit economics, product milestones, key risks, and 2027 strategic priorities.'
      : '生成一份 10 页《2026 Q4 经营战略复盘与 2027 年度规划》高管汇报演示文稿，涵盖核心财务指标、增长飞轮、产品里程碑、关键风险与下季度资源投入。',
  },
  {
    icon: Network,
    short: isEn.value ? 'Enterprise RAG Architecture Deck' : '企业级知识库与 Agent 架构白皮书',
    full: isEn.value
      ? 'Design a technical architecture presentation for an Enterprise RAG & Multi-Agent platform, with hybrid retrieval, citation verification, and latency benchmarks.'
      : '设计一份《企业级混合检索（Hybrid RAG）与多智能体协作架构白皮书》技术方案演示，包含分块索引流水线、重排策略、逐页溯源核验与性能基准。',
  },
  {
    icon: Rocket,
    short: isEn.value ? 'Series A Investor Pitch Deck' : 'A 轮融资商业路演 Deck',
    full: isEn.value
      ? 'Build a crisp 12-slide Series A pitch deck highlighting market inflection, product moat, ARR traction, customer case studies, and use of proceeds.'
      : '制作一份 12 页《新一代垂直行业 AI 工作台 A 轮融资路演》演示文稿，突出行业拐点、核心产品壁垒、商业化留存数据、标杆客户案例与融资规划。',
  },
])

const quickLaunchCards = computed(() => [
  {
    id: 'blank',
    title: isEn.value ? 'Blank 16:9 Canvas' : '空白 16:9 演示画布',
    desc: isEn.value ? 'Open native PPTist studio directly' : '从空白页开始自由编辑',
    icon: FilePlus2,
    iconTone:
      'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/14 dark:text-blue-300',
    run: () => {
      if (session.me) void createBlankCloudDeck()
      else openBlankInLocal(isEn.value ? 'Untitled Presentation' : '未命名演示文稿')
    },
  },
  {
    id: 'import',
    title: parsingPptx.value
      ? isEn.value
        ? 'Parsing PPTX…'
        : '正在解析 PPTX…'
      : isEn.value
        ? 'Import Local PPTX'
        : '导入本地 PPTX',
    desc: parsingPptx.value
      ? isEn.value
        ? 'Extracting slides, layouts & elements'
        : '正在提取幻灯片页面、图形与版式'
      : isEn.value
        ? 'Parse slides & edit directly with AI Copilot'
        : '保留原有版式，支持 AI 改稿',
    icon: FileUp,
    iconTone:
      'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/14 dark:text-sky-300',
    run: () => {
      if (!parsingPptx.value) pptxInputRef.value?.click()
    },
  },
  {
    id: 'templates',
    title: isEn.value ? 'Template Gallery' : '探索精品模板画廊',
    desc: isEn.value ? 'Start from structured master layouts' : '预览版式与配色，选用模板起稿',
    icon: LayoutTemplate,
    iconTone:
      'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/14 dark:text-blue-300',
    run: () => store.navigate('templates'),
  },
  {
    id: 'knowledge',
    title: isEn.value ? 'Knowledge Grounding' : '挂载私有知识库',
    desc: isEn.value ? 'Chunking, indexing & cited slides' : '上传研报文档，生成带出处结论',
    icon: BookOpen,
    iconTone:
      'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/14 dark:text-amber-300',
    run: () => store.navigate('knowledge'),
  },
])

const guestShowcaseCards = computed(() => {
  const samples: ShowcaseSample[] = [
    {
      id: 'strategy',
      title: isEn.value ? 'Annual business review' : '年度经营战略与增长路线图',
      category: isEn.value ? 'Strategy' : '战略汇报',
      description: isEn.value ? 'Business results and priorities' : '经营结果与下一阶段重点',
      points: isEn.value
        ? [
            'Compare results with annual targets',
            'Review what drove growth',
            'Set next quarter’s priorities',
          ]
        : ['对照年度目标回看经营结果', '拆解增长来源与主要风险', '明确下季度优先事项'],
      color: '#f0fdfa',
      accent: '#99f6e4',
      background: '#0c3538',
    },
    {
      id: 'architecture',
      title: isEn.value ? 'Enterprise knowledge retrieval' : '企业知识检索技术架构',
      category: isEn.value ? 'Architecture' : '技术方案',
      description: isEn.value
        ? 'From source documents to cited answers'
        : '从原始文档到可追溯的回答',
      points: isEn.value
        ? [
            'Index documents by section',
            'Combine keyword and vector search',
            'Verify the cited passage',
          ]
        : ['按章节解析和索引原件', '结合关键词与向量检索', '回到文档核对引用片段'],
      color: '#17314c',
      accent: '#075985',
      background: '#e5f0fa',
    },
    {
      id: 'pitch',
      title: isEn.value ? 'Product funding pitch' : '新产品融资路演',
      category: isEn.value ? 'Pitch' : '融资路演',
      description: isEn.value
        ? 'Customer needs, product and funding'
        : '客户需求、产品方案与融资计划',
      points: isEn.value
        ? [
            'Define the customer problem',
            'Explain the product and business model',
            'Describe how funding will be used',
          ]
        : ['说明目标客户和实际问题', '介绍产品方案与商业模式', '列出资金用途与预期里程碑'],
      color: '#3b251b',
      accent: '#94420e',
      background: '#f9ebdc',
    },
    {
      id: 'roadmap',
      title: isEn.value ? 'Quarterly product roadmap' : '季度产品路线图',
      category: isEn.value ? 'Product' : '产品规划',
      description: isEn.value
        ? 'Feedback, milestones and outcomes'
        : '用户反馈、版本里程碑与验收指标',
      points: isEn.value
        ? [
            'Group the most frequent user issues',
            'Assign an owner to each milestone',
            'Agree how to measure release outcomes',
          ]
        : ['归纳高频用户反馈', '为里程碑明确负责人', '约定发布后的验收指标'],
      color: '#202443',
      accent: '#4338a0',
      background: '#efedf9',
    },
  ]
  return samples.map((sample) => ({
    ...sample,
    document: markRaw(showcaseDocument(sample, isEn.value ? 'Sample' : '演示样例')),
  }))
})

const statusTabs = computed(() => [
  { value: '', label: isEn.value ? 'All' : '全部' },
  { value: 'draft', label: isEn.value ? 'Draft' : '草稿' },
  { value: 'generating', label: isEn.value ? 'Generating' : '生成中' },
  { value: 'completed', label: isEn.value ? 'Completed' : '已完成' },
  { value: 'needs_attention', label: isEn.value ? 'Attention' : '需关注' },
  { value: 'archived', label: isEn.value ? 'Archived' : '已归档' },
  { value: 'trashed', label: isEn.value ? 'Trash' : '回收站' },
])

function deckStatusName(status: Deck['status']): string {
  return statusTabs.value.find((tab) => tab.value === status)?.label ?? status
}

function deckStatusTone(status: Deck['status']): CapabilityTone {
  if (status === 'completed') return 'emerald'
  if (status === 'generating') return 'teal'
  if (status === 'needs_attention') return 'amber'
  if (status === 'trashed') return 'rose'
  return 'zinc'
}

function clearTemplate() {
  store.state.composerTemplateVersionId = null
  store.state.composerTemplateName = ''
}

function removeLibrary(id: string) {
  store.state.composerLibraries = store.state.composerLibraries.filter((i) => i.id !== id)
}

function toggleLibrary(kb: KnowledgeBase) {
  const exists = store.state.composerLibraries.some((i) => i.id === kb.id)
  if (exists) {
    removeLibrary(kb.id)
  } else {
    store.state.composerLibraries = [...store.state.composerLibraries, { id: kb.id, name: kb.name }]
  }
}

async function onKbDropdownOpen(open: boolean) {
  if (!open || !session.me) return
  try {
    const wsId = activeScope.value === 'personal' ? undefined : activeScope.value
    const res = await api.request<KnowledgeList>('/knowledge-bases?limit=50', {
      schema: 'KnowledgeList',
      ...(wsId ? { workspaceId: wsId } : {}),
    })
    if ((wsId ?? 'personal') !== activeScope.value) return
    availableKbs.value = res.data.items
  } catch {
    availableKbs.value = []
  }
}

function openBlankInLocal(title: string) {
  store.openLocalCanvas(
    {
      title,
      document: blankLocalPptistDocument(title),
    },
    session.me?.user.id
  )
}

async function onPickPptx(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || parsingPptx.value) return
  createError.value = ''
  parsingPptx.value = true
  try {
    const parsed = await readPPTXFile(file)
    store.openLocalCanvas(
      {
        title: file.name.replace(/\.pptx$/i, '') || '导入演示文稿',
        document: parsed,
        file,
      },
      session.me?.user.id
    )
  } catch (failure) {
    createError.value =
      failure instanceof Error ? failure.message : 'PPTX 文件解析失败，请检查文件格式。'
  } finally {
    parsingPptx.value = false
  }
}

async function createBlankCloudDeck() {
  if (!session.me) {
    openBlankInLocal(isEn.value ? 'Untitled Presentation' : '未命名演示文稿')
    return
  }
  creating.value = true
  createError.value = ''
  try {
    const created = await api.request<DeckCreated>('/decks', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'DeckCreated',
      ...scopeParam(),
      body: {
        title: isEn.value ? 'Untitled Presentation' : '未命名演示文稿',
        origin: 'blank',
      },
    })
    store.openCloudDeck(created.data.deck.id)
  } catch (failure) {
    createError.value = failure instanceof Error ? failure.message : '创建文稿失败'
  } finally {
    creating.value = false
  }
}

function handlePromptEnter(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229 || event.shiftKey || event.altKey) return
  event.preventDefault()
  if (!event.repeat) void submitPrompt()
}

async function submitPrompt() {
  const mode = fullAccess.value
  const text = store.state.composerTopic.trim()
  if (!text || creating.value) return
  if (!session.me) {
    store.openLogin(
      isEn.value
        ? 'Sign in to generate slides with AI — your prompt is preserved.'
        : '登录后继续对话，已保留你的消息。'
    )
    return
  }

  creating.value = true
  createError.value = ''
  try {
    const title = Array.from(text.split('\n')[0] ?? text)
      .slice(0, 100)
      .join('')
    const created = await api.request<DeckCreated>('/decks', {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'DeckCreated',
      ...scopeParam(),
      body: {
        title,
        ...(store.state.composerTemplateVersionId
          ? { origin: 'template', templateVersionId: store.state.composerTemplateVersionId }
          : { origin: 'blank' }),
      },
    })
    const deckId = created.data.deck.id

    if (store.state.composerLibraries.length) {
      const currentPolicy = await api.request<SourcePolicyRevision>(
        `/decks/${deckId}/source-policy`,
        { schema: 'SourcePolicyRevision', ...scopeParam() }
      )
      await api.request<SourcePolicyRevision>(`/decks/${deckId}/source-policies`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        etag: currentPolicy.etag ?? undefined,
        schema: 'SourcePolicyRevision',
        ...scopeParam(),
        body: {
          mode: 'selected_only',
          knowledgeBaseIds: store.state.composerLibraries.map((k) => k.id),
          sourceVersionIds: [],
          webSearch: false,
          knowledgeBaseImages: false,
          imageSearch: false,
          priority: ['user_material', 'knowledge', 'web'],
        },
      })
    }

    conversationRecovery(session.me.user.id, deckId).seed(text, [], mode)
    fullAccess.value = false
    store.state.composerTopic = ''
    store.openCloudDeck(deckId)
  } catch (failure) {
    createError.value = failure instanceof Error ? failure.message : '发起 AI 创作失败'
  } finally {
    creating.value = false
  }
}

let deckListRequest = 0
async function loadDecks() {
  const request = ++deckListRequest
  listError.value = ''
  if (!session.me) {
    decks.value = []
    loadingDecks.value = false
    return
  }
  loadingDecks.value = true
  try {
    const params = new URLSearchParams({ limit: String(pageSize.value) })
    if (searchQuery.value.trim()) params.set('q', searchQuery.value.trim())
    if (statusFilter.value) params.set('status', statusFilter.value)
    const cur = cursorHistory[pageIndex.value]
    if (cur) params.set('cursor', cur)

    const res = await api.request<DeckList>(`/decks?${params}`, {
      schema: 'DeckList',
      ...scopeParam(),
    })
    if (request !== deckListRequest) return
    if (!res.data.items.length && pageIndex.value > 0) {
      resetAndLoad()
      return
    }
    decks.value = res.data.items
    nextCursor.value = res.data.nextCursor
    totalCount.value = res.data.totalCount ?? null
  } catch (failure) {
    if (request !== deckListRequest) return
    decks.value = []
    totalCount.value = nextCursor.value = null
    listError.value = failure instanceof Error ? failure.message : '读取文稿列表失败'
  } finally {
    if (request === deckListRequest) loadingDecks.value = false
  }
}

function resetAndLoad() {
  pageIndex.value = 0
  cursorHistory = [null]
  void loadDecks()
}

function changeStatusFilter(val: string) {
  statusFilter.value = val
  resetAndLoad()
}

function clearDeckFilters() {
  searchQuery.value = ''
  changeStatusFilter('')
}

function applySearch() {
  resetAndLoad()
}

function changePageSize(size: number) {
  pageSize.value = size
  resetAndLoad()
}

function goFirstPage() {
  pageIndex.value = 0
  void loadDecks()
}

function goPrevPage() {
  if (pageIndex.value > 0) {
    pageIndex.value -= 1
    void loadDecks()
  }
}

function goNextPage() {
  if (!nextCursor.value) return
  cursorHistory[pageIndex.value + 1] = nextCursor.value
  pageIndex.value += 1
  void loadDecks()
}

async function toggleStar(deck: Deck) {
  try {
    const fresh = await api.request<Deck>(`/decks/${deck.id}`, {
      schema: 'Deck',
      ...scopeParam(),
    })
    await api.request<Deck>(`/decks/${deck.id}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
      schema: 'Deck',
      ...scopeParam(),
      body: { favorite: !deck.favorite },
    })
    await loadDecks()
  } catch (failure) {
    listError.value = failure instanceof Error ? failure.message : '更新星标失败'
  }
}

function promptRename(deck: Deck, event?: MouseEvent) {
  renameTrigger.value = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
  renameError.value = ''
  renamingDeck.value = deck
  renameTitle.value = deck.title
}

async function submitRename() {
  const target = renamingDeck.value
  if (!target || !renameTitle.value.trim() || renameSaving.value) return
  renameSaving.value = true
  renameError.value = ''
  try {
    const fresh = await api.request<Deck>(`/decks/${target.id}`, {
      schema: 'Deck',
      ...scopeParam(),
    })
    await api.request<Deck>(`/decks/${target.id}`, {
      method: 'PATCH',
      etag: fresh.etag ?? undefined,
      schema: 'Deck',
      ...scopeParam(),
      body: { title: renameTitle.value.trim() },
    })
    renamingDeck.value = null
    await loadDecks()
  } catch (failure) {
    renameError.value =
      failure instanceof Error
        ? failure.message
        : isEn.value
          ? 'Could not rename the presentation.'
          : '重命名失败'
  } finally {
    renameSaving.value = false
  }
}

async function waitDeckTask(taskId: string) {
  const readTask = async () =>
    (await api.request<Task>(`/tasks/${taskId}`, { schema: 'Task', ...scopeParam() })).data
  await readTask()
    .then((initial) => pollWhile(initial, readTask, (t) => !isTaskFinished(t), 10000))
    .catch(() => undefined)
}

async function duplicateDeck(deck: Deck) {
  try {
    let sourceVersionId = deck.currentVersionId
    if (!sourceVersionId) {
      const ws = await api.request<WorkspaceSnapshot>(`/decks/${deck.id}/workspace`, {
        schema: 'WorkspaceSnapshot',
        ...scopeParam(),
      })
      const saved = await api.request<DeckVersion>(`/decks/${deck.id}/versions`, {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        schema: 'DeckVersion',
        ...scopeParam(),
        body: {
          expectedContentRevision: ws.data.documentModel.contentRevision,
          reason: 'manual',
        },
      })
      sourceVersionId = saved.data.id
    }
    const accepted = await api.request<Accepted>(`/decks/${deck.id}/copies`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      schema: 'Accepted',
      ...scopeParam(),
      body: {
        sourceVersionId,
        title: Array.from(`${deck.title} (副本)`).slice(0, 160).join(''),
      },
    })
    await waitDeckTask(accepted.data.taskId)
    await loadDecks()
  } catch (failure) {
    listError.value = failure instanceof Error ? failure.message : '复制副本失败'
  }
}

async function moveToTrash(deck: Deck) {
  try {
    const fresh = await api.request<Deck>(`/decks/${deck.id}`, {
      schema: 'Deck',
      ...scopeParam(),
    })
    const accepted = await api.request<Accepted>(`/decks/${deck.id}/trash`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      etag: fresh.etag ?? undefined,
      schema: 'Accepted',
      ...scopeParam(),
      body: { runningTaskPolicy: 'cancel_and_wait' },
    })
    await waitDeckTask(accepted.data.taskId)
    await loadDecks()
  } catch (failure) {
    listError.value = failure instanceof Error ? failure.message : '移入回收站失败'
  }
}

async function restoreFromTrash(deck: Deck) {
  try {
    const fresh = await api.request<Deck>(`/decks/${deck.id}`, {
      schema: 'Deck',
      ...scopeParam(),
    })
    await api.request<Deck>(`/decks/${deck.id}/restore`, {
      method: 'POST',
      idempotencyKey: crypto.randomUUID(),
      etag: fresh.etag ?? undefined,
      schema: 'Deck',
      ...scopeParam(),
      body: {},
    })
    await loadDecks()
  } catch (failure) {
    listError.value = failure instanceof Error ? failure.message : '恢复文稿失败'
  }
}

watch([() => session.me?.user.id, activeScope], () => {
  // 旧空间的文稿和分页游标不能沿用到新空间。
  decks.value = []
  availableKbs.value = []
  renamingDeck.value = null
  totalCount.value = nextCursor.value = null
  resetAndLoad()
})

onMounted(() => void loadDecks())
</script>
