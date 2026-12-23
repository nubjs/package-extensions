const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export const packumentUrl = name => `https://registry.npmjs.org/${encodeURIComponent(name)}`;

/** Whether a package is published. `null` when the registry gave no answer. */
export function registryStatus(name, options) {
  return ask(packumentUrl(name), 'HEAD', response => response.ok, options);
}

/** What `read` makes of a registry document, or `null` when there is none. Throws when the registry gave no answer. */
export async function fromRegistry(url, read, options) {
  const answer = await ask(url, 'GET', async response => ({ value: response.ok ? await read(response) : null }), options);
  if (!answer) throw new Error(`no answer from the registry for ${url}`);
  return answer.value;
}

async function ask(url, method, read, { request = fetch, wait = sleep } = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await request(url, {
        method,
        headers: { accept: 'application/vnd.npm.install-v1+json' },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok || response.status === 404) return await read(response);
      if (response.status !== 429 && response.status < 500) return null;
    } catch {
      // A failed request provides no evidence about whether a package exists.
    }
    if (attempt < 3) await wait(500 * 2 ** attempt);
  }
  return null;
}

export function assertVerifiedTargets(targets, cache, label) {
  const absent = [...targets].filter(name => cache[name] === false);
  const unresolved = [...targets].filter(name => cache[name] !== true && cache[name] !== false);
  if (absent.length) throw new Error(`${label}: target(s) are not published on npm: ${absent.join(', ')}`);
  if (unresolved.length) throw new Error(`${label}: unable to verify target(s) against npm; retry the build: ${unresolved.join(', ')}`);
}
