<script setup lang="ts">
/**
 * Home (T054, 011/T025): Smart Check alone (011 FR-062, amended 2026-12-13: the tool grids were
 * dropped, the header already links every tool). Smart Check replaces the old suggestion card: it
 * says first what it sees in the link, and then which tool gives the detail, with the link already
 * filled in. Two URLs still lead to URL Diff.
 */
import CheckIsland from './CheckIsland.vue';
import type { Lang } from '../lib/i18n.ts';

defineProps<{ lang: Lang }>();
</script>

<template>
  <CheckIsland :lang="lang" input-id="home-input" />
</template>
