<script>
  import { fade } from 'svelte/transition';
  import { untrack } from 'svelte';
  import { store } from '../data/store.js';
  import { createLocalRepository, readGuestBootstrap } from '../data/localRepository.js';
  import { formatDuration } from '../lib/time.js';
  import { entryDurationMin } from '../lib/entries.js';
  import { entriesToCsv } from '../lib/csv.js';
  import { clickOutside } from '../lib/actions.js';
  import Icon from '../lib/Icon.svelte';
  import TimerBar from '../components/TimerBar.svelte';
  import WorkspaceSelector from '../components/WorkspaceSelector.svelte';
  import TimelineView from '../components/TimelineView.svelte';
  import ListView from '../components/ListView.svelte';
  import ReportsView from '../components/ReportsView.svelte';
  import ProjectsModal from '../components/ProjectsModal.svelte';
  import TagsModal from '../components/TagsModal.svelte';
  import SettingsModal from '../components/SettingsModal.svelte';
  import WorkspacesModal from '../components/WorkspacesModal.svelte';
  import TeamModal from '../components/TeamModal.svelte';
  import GuestBanner from '../components/GuestBanner.svelte';

  // Report range presets shown in the header for the reports view (kept lean —
  // arbitrary windows are covered by Custom). State lives on the store so the
  // charts in ReportsView read the same range this picker sets.
  const REPORT_PRESETS = [
    { key: 'day', label: 'Day' },
    { key: 'week', label: 'Week' },
    { key: 'month', label: 'Month' },
    { key: 'year', label: 'Year' },
    { key: 'custom', label: 'Custom' },
  ];
  let rangeOpen = $state(false);
  let reportPresetLabel = $derived(
    REPORT_PRESETS.find((p) => p.key === store.reportPreset)?.label ?? 'Range',
  );

  // The visible date range for the reports view, mirroring the timeline's range
  // label. Shown for the fixed presets; Custom shows its own date pickers instead.
  let reportRangeLabel = $derived.by(() => {
    const { from, to } = store.reportRange;
    if (store.reportPreset === 'day')
      return from.toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });
    if (store.reportPreset === 'year') return String(from.getFullYear());
    if (store.reportPreset === 'month')
      return from.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const last = new Date(to.getTime() - 1); // inclusive last day
    const mo = (d) => d.toLocaleDateString(undefined, { month: 'short' });
    return from.getMonth() === last.getMonth()
      ? `${mo(from)} ${from.getDate()} – ${last.getDate()}`
      : `${mo(from)} ${from.getDate()} – ${mo(last)} ${last.getDate()}`;
  });

  // Download the current report range as CSV (one row per entry). Fetched
  // fresh rather than lifted out of ReportsView, so the export always covers
  // the whole range regardless of what the charts are hovering/scoped to.
  let exporting = $state(false);
  async function exportReportCsv() {
    if (exporting) return;
    exporting = true;
    try {
      const { from, to } = store.reportRange;
      const rows = await store.queryEntries({ from: from.toISOString(), to: to.toISOString() });
      const csv = entriesToCsv(rows, store);
      // BOM so Excel opens it as UTF-8 (project names/notes may be non-ASCII).
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const ymd = (d) => d.toLocaleDateString('en-CA'); // YYYY-MM-DD, local
      const last = new Date(to.getTime() - 1);
      const ws = (store.currentWorkspace?.name || 'swish').replace(/[^\w-]+/g, '-').toLowerCase();
      const a = document.createElement('a');
      a.href = url;
      a.download =
        ymd(from) === ymd(last)
          ? `${ws}-${ymd(from)}.csv`
          : `${ws}-${ymd(from)}-to-${ymd(last)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      exporting = false;
    }
  }

  let { data } = $props();
  // One-time seed. For a real account the bootstrap comes from the server load;
  // for a guest there's no server data, so we point the store at a local
  // (localStorage) repository and build the bootstrap from there. Either way
  // it's synchronous (localStorage is too), so the page renders with content
  // rather than the not-ready placeholder. Reads the initial values only
  // (untrack).
  untrack(() => {
    if ('guest' in data) {
      store.useRepository(createLocalRepository(), { guest: true });
      store.hydrate(readGuestBootstrap());
    } else {
      store.hydrate(data);
    }
  });

  // Reflect the user's theme onto <html>; 'auto' drops the attribute so app.css
  // falls back to the OS preference. Mirror it to localStorage so the pre-paint
  // bootstrap in app.html can apply the same palette on the next load and on the
  // server-rendered auth screens — keeping the theme consistent across reloads.
  $effect(() => {
    const el = document.documentElement;
    if (store.theme === 'auto') el.removeAttribute('data-theme');
    else el.setAttribute('data-theme', store.theme);
    try {
      localStorage.setItem('swish.theme', store.theme);
    } catch {
      /* storage blocked: theme just won't persist across reloads */
    }
  });

  let showProjects = $state(false);
  let showTags = $state(false);
  let showSettings = $state(false);
  let showWorkspaces = $state(false);
  let showTeam = $state(false);

  // Range label: a single day, or "Jun 7 – 13" for a week (month always first).
  let rangeLabel = $derived.by(() => {
    const days = store.visibleDays;
    if (store.view === 'day') {
      return new Date(days[0]).toLocaleDateString(undefined, {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      });
    }
    const first = days[0];
    const last = days[days.length - 1];
    const sameMonth = new Date(first).getMonth() === new Date(last).getMonth();
    const mo = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short' });
    const d = (iso) => new Date(iso).getDate();
    return sameMonth
      ? `${mo(first)} ${d(first)} – ${d(last)}`
      : `${mo(first)} ${d(first)} – ${mo(last)} ${d(last)}`;
  });

  // Anchor formatted as YYYY-MM-DD for the date picker's value.
  let anchorInput = $derived.by(() => {
    const d = new Date(store.anchor);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });

  function pickDate(value) {
    if (!value) return; // ignore a cleared input
    const [y, m, d] = value.split('-').map(Number);
    store.goToDate(new Date(y, m - 1, d)); // local date, no UTC shift
  }

  // Owner of the currently-viewed shared workspace (null when viewing your own).
  let sharedOwner = $derived(
    store.sharedWorkspaces.find((w) => w.id === store.currentWorkspaceId)?.ownerUsername ?? null,
  );

  // Total tracked minutes across the visible range (completed entries only).
  // `stableTotalMin` is the last value computed from a fully-loaded range so we
  // can fall back to it while a new range is loading (avoids the flash of a
  // wrong intermediate total when the view range expands, e.g. day → week).
  let stableTotalMin = $state(0);

  let totalMin = $derived.by(() => {
    const from = new Date(store.rangeStart).getTime();
    const to = new Date(store.rangeEnd).getTime();
    // Entries cover the visible range only when the loaded range is at least as
    // wide. If they're stale (loaded for a narrower range), fall back to the
    // last stable value so we don't briefly show a too-small total.
    const covered =
      store.loadedRangeStart !== null &&
      store.loadedRangeEnd !== null &&
      new Date(store.loadedRangeStart).getTime() <= from &&
      new Date(store.loadedRangeEnd).getTime() >= to;
    if (!covered) return stableTotalMin;
    return store.entries
      .filter((e) => {
        if (!e.end) return false;
        const t = new Date(e.start).getTime();
        return t >= from && t < to;
      })
      .reduce((sum, e) => sum + entryDurationMin(e), 0);
  });

  $effect(() => {
    if (!store.loading) stableTotalMin = totalMin;
  });
</script>

<svelte:head>
  <title>Time Tracker</title>
</svelte:head>

{#if !store.ready}
  <!-- Loading the signed-in user's data; hooks.server.js already gated access. -->
{:else}
  {#if store.isGuest}
    <GuestBanner />
  {/if}
  <header class="topbar">
    <WorkspaceSelector
      onOpenSettings={() => (showSettings = true)}
      onManageWorkspaces={() => (showWorkspaces = true)}
      onOpenTeam={() => (showTeam = true)}
    />
    <div class="timer-slot">
      {#if store.readOnly}
        <div class="readonly-banner" role="status">
          <Icon name="users" size={15} />
          <span>Read-only{sharedOwner ? ` · shared by ${sharedOwner}` : ''}</span>
        </div>
      {:else}
        <TimerBar />
      {/if}
    </div>
    <div class="topbar-actions">
      <button class="nav-btn" onclick={() => (showProjects = true)}>Projects</button>
      <button class="nav-btn" onclick={() => (showTags = true)}>Tags</button>
    </div>
  </header>

  <nav class="day-nav">
    <!-- Reports has its own range, so the timeline's date controls and week total
       don't apply; a range dropdown (+ date pickers when Custom) takes their place. -->
    {#if store.view === 'reports'}
      <div class="nav-left">
        <span class="control-label" id="range-label">Range</span>
        <div class="range-picker" use:clickOutside={() => (rangeOpen = false)}>
          <button
            class="range-trigger"
            aria-haspopup="listbox"
            aria-expanded={rangeOpen}
            aria-labelledby="range-label"
            onclick={() => (rangeOpen = !rangeOpen)}
          >
            <span>{reportPresetLabel}</span>
            <span class="caret" class:open={rangeOpen}><Icon name="chevron-down" size={16} /></span>
          </button>

          {#if rangeOpen}
            <div class="range-panel dropdown-panel" role="listbox" aria-labelledby="range-label">
              {#each REPORT_PRESETS as p (p.key)}
                {@const current = store.reportPreset === p.key}
                <button
                  class="range-option"
                  class:current
                  role="option"
                  aria-selected={current}
                  onclick={() => {
                    store.setReportPreset(p.key);
                    rangeOpen = false;
                  }}
                >
                  <span class="check"
                    >{#if current}<Icon name="check" size={14} />{/if}</span
                  >
                  {p.label}
                </button>
              {/each}
            </div>
          {/if}
        </div>

        <!-- Always rendered (width-collapsed off-custom) so the row reserves the
           date inputs' native height and switching to Custom doesn't shift the
           layout — the inputs are taller than the trigger by a couple of pixels. -->
        <div class="custom-range" class:reserved={store.reportPreset !== 'custom'}>
          <input
            class="date-input"
            type="date"
            aria-label="From date"
            max={store.reportTo}
            value={store.reportFrom}
            onchange={(e) => (store.reportFrom = e.currentTarget.value || store.reportFrom)}
          />
          <span class="dash">–</span>
          <input
            class="date-input"
            type="date"
            aria-label="To date"
            min={store.reportFrom}
            value={store.reportTo}
            onchange={(e) => (store.reportTo = e.currentTarget.value || store.reportTo)}
          />
        </div>

        {#if store.reportPreset !== 'custom'}
          <button class="nav-btn" aria-label="Previous" onclick={() => store.shiftReport(-1)}>
            <Icon name="chevron-left" />
          </button>
          <h2 class="range-label">{reportRangeLabel}</h2>
          <button class="nav-btn" aria-label="Next" onclick={() => store.shiftReport(1)}>
            <Icon name="chevron-right" />
          </button>
        {/if}

        <button
          class="nav-btn export-btn"
          disabled={exporting}
          title="Download this range's entries as CSV"
          onclick={exportReportCsv}
        >
          <Icon name="download" size={16} />
          {exporting ? 'Exporting…' : 'Export CSV'}
        </button>
      </div>
    {:else}
      <div class="nav-left">
        <button class="nav-btn" aria-label="Previous" onclick={() => store.shift(-1)}>
          <Icon name="chevron-left" />
        </button>
        <input
          class="date-input"
          type="date"
          aria-label="Go to date"
          value={anchorInput}
          onchange={(e) => pickDate(e.currentTarget.value)}
        />
        <button class="nav-btn" aria-label="Next" onclick={() => store.shift(1)}>
          <Icon name="chevron-right" />
        </button>

        {#if store.view !== 'day'}
          <h2 class="range-label">{rangeLabel}</h2>
        {/if}
        <span class="total">{formatDuration(totalMin)} tracked</span>
      </div>
    {/if}

    <div
      class="seg"
      role="group"
      aria-label="View"
      style="--seg-active: {store.view === 'week'
        ? 0
        : store.view === 'day'
          ? 1
          : store.view === 'list'
            ? 2
            : 3}; --seg-count: 4"
    >
      <button class:active={store.view === 'week'} onclick={() => store.setView('week')}>
        Week
      </button>
      <button class:active={store.view === 'day'} onclick={() => store.setView('day')}>
        Day
      </button>
      <button class:active={store.view === 'list'} onclick={() => store.setView('list')}>
        List
      </button>
      <button class:active={store.view === 'reports'} onclick={() => store.setView('reports')}>
        Reports
      </button>
    </div>
  </nav>

  <main class="fill-col view-host">
    {#key store.view}
      <div class="fill-col view-layer" in:fade={{ duration: 160 }} out:fade={{ duration: 160 }}>
        {#if store.view === 'list'}
          <ListView />
        {:else if store.view === 'reports'}
          <ReportsView />
        {:else}
          <TimelineView />
        {/if}
      </div>
    {/key}
  </main>

  {#if showProjects}
    <ProjectsModal onClose={() => (showProjects = false)} />
  {/if}
  {#if showTags}
    <TagsModal onClose={() => (showTags = false)} />
  {/if}
  {#if showSettings}
    <SettingsModal onClose={() => (showSettings = false)} />
  {/if}
  {#if showWorkspaces}
    <WorkspacesModal onClose={() => (showWorkspaces = false)} />
  {/if}
  {#if showTeam}
    <TeamModal onClose={() => (showTeam = false)} />
  {/if}
{/if}

<style>
  :global(body) {
    display: flex;
    flex-direction: column;
    height: 100dvh;
  }
  :global(#app) {
    display: flex;
    flex-direction: column;
    height: 100dvh;
    overflow: hidden;
  }

  .topbar {
    display: flex;
    align-items: center;
    gap: var(--space-4);
    padding: var(--space-3) var(--space-5);
    background: var(--bg);
    border-bottom: 1px solid var(--border);
  }
  .topbar-actions {
    display: flex;
    gap: var(--space-2);
    flex: none;
  }
  /* The timer absorbs the topbar's spare/short space so the buttons keep
     their size; min-width:0 lets it actually shrink (not just its input).
     min-height encodes the timer bar's exact border-box height so the topbar
     stays the same height in read-only mode (no timer bar present):
       timer-bar border (2px) + outer padding (space-1 × 2)
       + toggle padding (space-2 × 2) + 1em (toggle line-height is 1).
     align-self:stretch lets the readonly-banner fill that height via flex. */
  .timer-slot {
    flex: 1;
    min-width: 0;
    display: flex;
    align-self: stretch;
    min-height: calc(2px + var(--space-1) * 2 + var(--space-2) * 2 + 1em);
  }
  .readonly-banner {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-1) var(--space-3);
    border: 1px dashed var(--border);
    border-radius: var(--radius);
    color: var(--muted);
    font-size: 14px;
    font-weight: 600;
  }
  /* Match the taller timer bar so the header controls line up. */
  .topbar-actions .nav-btn {
    padding: var(--space-2) var(--space-3);
  }
  .day-nav {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
    padding: var(--space-3) var(--space-5);
    background: var(--surface);
    border-bottom: 1px solid var(--border);
  }
  .nav-left {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    min-width: 0;
  }
  .nav-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: var(--radius);
    padding: 6px var(--space-3);
    color: var(--text);
    line-height: 1;
  }
  .nav-btn:hover {
    background: var(--bg);
  }
  .export-btn {
    gap: var(--space-2);
    margin-left: var(--space-2);
    white-space: nowrap;
  }
  .export-btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .date-input {
    background: var(--surface);
    padding: 6px var(--space-3);
  }
  .range-label {
    margin: 0 0 0 var(--space-1);
    font-size: 16px;
    font-weight: 600;
    white-space: nowrap;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .seg {
    flex: none;
  }

  .control-label {
    font-size: 13px;
    color: var(--muted);
    flex: none;
  }
  /* Range dropdown — mirrors the WorkspaceSelector pattern (trigger + caret +
     .dropdown-panel of options) so it matches the app's other dropdowns. */
  .range-picker {
    position: relative;
    flex: none;
  }
  .range-trigger {
    display: inline-flex;
    align-items: center;
    /* Fixed width (caret pinned right via space-between) so the trigger doesn't
       resize as the label changes between Week/Month/Year/Custom — no shift. */
    justify-content: space-between;
    width: 120px;
    gap: var(--space-2);
    border: 1px solid var(--border);
    background: var(--surface);
    border-radius: var(--radius);
    padding: 6px var(--space-3);
    color: var(--text);
    font-weight: 600;
    line-height: 1;
  }
  .range-trigger:hover {
    background: var(--bg);
  }
  .range-panel {
    z-index: 80;
    min-width: 160px;
    padding: var(--space-1);
  }
  .range-option {
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    text-align: left;
    border: none;
    background: none;
    border-radius: var(--radius-sm);
    padding: var(--space-2);
    font: inherit;
    color: inherit;
  }
  .range-option:hover {
    background: var(--bg);
  }
  .range-option.current {
    background: color-mix(in srgb, var(--accent) 8%, var(--surface));
  }
  .range-option .check {
    width: 14px;
    flex: none;
    text-align: center;
    color: var(--accent);
  }
  .custom-range {
    display: flex;
    align-items: center;
    gap: var(--space-2);
  }
  /* Off-custom: keep the inputs (so the row keeps their height) but take no
     width and stay hidden. The leftover flex gap is absorbed by the nav's
     space-between whitespace, so nothing visible remains. */
  .custom-range.reserved {
    width: 0;
    overflow: hidden;
    visibility: hidden;
  }
  .custom-range .dash {
    color: var(--muted);
  }

  .view-host {
    position: relative;
  }
  .view-layer {
    position: absolute;
    inset: 0;
  }

  .total {
    color: var(--muted);
    font-size: 13px;
    white-space: nowrap;
  }
  /* Separator dot only when the range label precedes the total (week/list). */
  .range-label + .total::before {
    content: '·';
    margin-right: var(--space-2);
  }

  /* On narrow windows, move the view toggle above the date controls so it's
     always visible at the top of the nav row. */
  @media (max-width: 768px) {
    .day-nav {
      flex-wrap: wrap;
      row-gap: var(--space-2);
    }
    .nav-left {
      flex-wrap: wrap;
      flex-basis: 100%;
    }
    .seg {
      order: -1;
      flex: 1;
      flex-basis: 100%;
    }
  }

  /* Phone: workspace + Projects/Tags on the first row, timer full-width below
     (gutters tighten in app.css; the timeline scrolls sideways). */
  @media (max-width: 640px) {
    .topbar {
      flex-wrap: wrap;
    }
    .timer-slot {
      order: 3;
      flex-basis: 100%;
    }
  }
</style>
