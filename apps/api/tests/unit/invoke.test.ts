/**
 * 005/T010 (research R3): one place builds the context of each tool, for the routes and for the
 * batch worker. Each tool gets exactly the context its route gave it before, and the bucket its
 * route charged.
 */
import { describe, expect, it } from 'vitest';
import {
  cleanTool,
  diffTool,
  dnsTool,
  explainTool,
  headersTool,
  inspectTool,
  metadataTool,
  parseTool,
  reputationTool,
  checkTool,
  securityTool,
  tlsTool,
  STORABLE_TOOL_IDS,
  TOOL_IDS,
} from '@urlkit/core';
import { parseHtml } from '@urlkit/core/html';
import { bucketOf, invokeTool } from '../../src/tools/invoke.ts';
import { testApp } from '../helpers.ts';

/** The deps of the test app, counting how often each adapter factory is asked for. */
function countingDeps() {
  const { deps } = testApp();
  const calls: Record<string, number> = {};
  const count =
    <A extends unknown[], R>(name: string, factory: (...args: A) => R) =>
    (...args: A) => {
      calls[name] = (calls[name] ?? 0) + 1;
      return factory(...args);
    };
  return {
    calls,
    deps: {
      ...deps,
      inspectFetcher: count('inspectFetcher', deps.inspectFetcher),
      chainFetcher: count('chainFetcher', deps.chainFetcher),
      tlsProber: count('tlsProber', deps.tlsProber),
      dnsQuerier: count('dnsQuerier', deps.dnsQuerier),
      securityAdapters: count('securityAdapters', deps.securityAdapters),
    },
  };
}

const URL_IN = 'https://shop.example/p?id=1&utm_source=mail';

describe('invokeTool (005, research R3)', () => {
  it('runs each of the eleven tools with the context its route builds', async () => {
    const { deps } = testApp();
    const { catalog } = deps;
    const cases = [
      [
        'clean',
        { url: URL_IN, mode: 'safe', keep: [] },
        () => cleanTool.run({ url: URL_IN, mode: 'safe', keep: [] }, { catalog }),
      ],
      ['parse', { url: URL_IN }, () => parseTool.run({ url: URL_IN }, {})],
      [
        'diff',
        {
          a: URL_IN,
          b: 'https://shop.example/p?id=2',
          options: { ignoreParamOrder: true, ignoreTracking: false, normalize: true },
        },
        () =>
          diffTool.run(
            {
              a: URL_IN,
              b: 'https://shop.example/p?id=2',
              options: { ignoreParamOrder: true, ignoreTracking: false, normalize: true },
            },
            { catalog },
          ),
      ],
      ['explain', { url: URL_IN }, () => explainTool.run({ url: URL_IN }, { catalog })],
      [
        'inspect',
        { url: URL_IN },
        () => inspectTool.run({ url: URL_IN }, { fetchHop: deps.inspectFetcher(), catalog }),
      ],
      [
        'headers',
        { url: URL_IN },
        () => headersTool.run({ url: URL_IN }, { fetchChain: deps.chainFetcher(), catalog }),
      ],
      [
        'metadata',
        { url: URL_IN },
        () =>
          metadataTool.run(
            { url: URL_IN },
            { fetchChain: deps.chainFetcher(), parseHtml, catalog },
          ),
      ],
      [
        'tls',
        { target: 'shop.example' },
        () => tlsTool.run({ target: 'shop.example' }, { probeTls: deps.tlsProber(), catalog }),
      ],
      [
        'dns',
        { target: 'shop.example', scope: 'host' },
        () =>
          dnsTool.run({ target: 'shop.example', scope: 'host' }, { queryDns: deps.dnsQuerier() }),
      ],
      [
        'security',
        { url: URL_IN },
        () => securityTool.run({ url: URL_IN }, { ...deps.securityAdapters(), catalog }),
      ],
      [
        'reputation',
        { url: URL_IN },
        () =>
          reputationTool.run(
            { url: URL_IN },
            {
              fetchChain: deps.chainFetcher(),
              lookupReputation: deps.reputation.lookup,
              catalog,
            },
          ),
      ],
      // 011: phase 1 of Smart Check needs only the catalog
      ['check', { url: URL_IN }, () => checkTool.run({ url: URL_IN }, { catalog })],
    ] as const;
    expect(cases.map(([tool]) => tool).sort()).toEqual([...TOOL_IDS].sort());
    for (const [tool, input, direct] of cases)
      expect(await invokeTool(tool, input as never, deps), tool).toEqual(await direct());
  });

  it('asks each network tool for its own adapters, once per run, and the local ones for none', async () => {
    const expected = {
      clean: {},
      parse: {},
      diff: {},
      explain: {},
      inspect: { inspectFetcher: 1 },
      headers: { chainFetcher: 1 },
      metadata: { chainFetcher: 1 },
      tls: { tlsProber: 1 },
      dns: { dnsQuerier: 1 },
      security: { securityAdapters: 1 },
      reputation: { chainFetcher: 1 },
      check: {},
    };
    const inputs = {
      clean: { url: URL_IN, mode: 'safe', keep: [] },
      parse: { url: URL_IN },
      diff: {
        a: URL_IN,
        b: URL_IN,
        options: { ignoreParamOrder: true, ignoreTracking: false, normalize: true },
      },
      explain: { url: URL_IN },
      inspect: { url: URL_IN },
      headers: { url: URL_IN },
      metadata: { url: URL_IN },
      tls: { target: 'shop.example' },
      dns: { target: 'shop.example', scope: 'host' },
      security: { url: URL_IN },
      reputation: { url: URL_IN },
      check: { url: URL_IN },
    };
    for (const tool of TOOL_IDS) {
      const { calls, deps } = countingDeps();
      await invokeTool(tool, inputs[tool] as never, deps);
      expect(calls, tool).toEqual(expected[tool]);
    }
  });

  it('charges the bucket each route charges', () => {
    expect(Object.fromEntries(STORABLE_TOOL_IDS.map((tool) => [tool, bucketOf(tool)]))).toEqual({
      clean: 'local',
      parse: 'local',
      diff: 'local',
      explain: 'local',
      inspect: 'inspect',
      headers: 'headers',
      metadata: 'metadata',
      tls: 'tls',
      dns: 'dns',
      security: 'security',
      reputation: 'reputation',
    });
  });
});
