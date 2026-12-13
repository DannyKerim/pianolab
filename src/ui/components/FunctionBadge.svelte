<script lang="ts">
  import { TONE_INFO } from '../../content/functions';
  import type { FunctionTone } from '../../core/theory';

  let { tone }: { tone: FunctionTone } = $props();

  const info = $derived(TONE_INFO[tone]);
</script>

<span class="inline-flex flex-wrap items-center justify-center gap-x-1 text-xs font-medium">
  <span aria-hidden="true" style:color={info.color}>{info.glyph}</span>
  {info.label}
</span>
