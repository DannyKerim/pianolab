<script lang="ts">
  /**
   * Nombre en la notación activa y, si el ajuste está encendido, el de la otra notación
   * en pequeño. El segundo va oculto a lectores de pantalla para no leer el acorde dos veces.
   */
  let { primary, secondary = null }: { primary: string; secondary?: string | null } = $props();
</script>

{primary}{#if secondary && secondary !== primary}<span
    class="ml-1.5 align-baseline text-[0.62em] font-normal text-muted"
    aria-hidden="true"
    data-testid="alt-name">{secondary}</span
  >{/if}
