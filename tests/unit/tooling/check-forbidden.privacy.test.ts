// check:forbidden y la privacidad del usuario (015 T026, FR-035): un email en un User-Agent, una cabecera HTTP o una URL
// falla, en TS y JS (con el parser) y en scripts, YAML, Dockerfile y Makefile (por línea). Lo que tiene un email y no
// arma una petición pasa: Co-Authored-By, autores de licencias, git config, comentarios, registros y enlaces mailto.
// El email de las muestras se arma con join, así ningún literal de este archivo tiene uno entero: check:forbidden revisa
// tests/ sin excepciones. La prueba de cabeceras salientes del cliente HTTP del updater llega con 012 T021.
import { afterEach, describe, expect, it } from 'vitest';

import { scanPrivacyLines } from '../../../scripts/check-forbidden/line-rules.ts';
import type { RuleId } from '../../../scripts/check-forbidden/rules.ts';
import { scanScript } from '../../../scripts/check-forbidden/script-scan.ts';
import { makeTree, removeTrees, runNode } from './fixture-tree.ts';

const CLI = 'scripts/check-forbidden.ts';
const EMAIL = ['usuario', 'example.com'].join('@');
const BOT_EMAIL = ['noreply', 'anthropic.com'].join('@');
const RULE = 'user-data-in-request';

// Reglas que rompe un archivo TS revisado con el parser, con su línea.
function scriptRules(text: string, path = 'src/backend/infrastructure/updater/client.ts'): string[] {
  const found: string[] = [];
  scanScript({ path, extension: '.ts', text, engines: undefined }, (rule: RuleId, line: number) => {
    found.push(`${String(line)}:${rule}`);
  });
  return found.filter((entry) => entry.endsWith(RULE));
}

// Líneas que la regla por línea marca en un archivo de texto.
function textLines(text: string): number[] {
  const lines: number[] = [];
  scanPrivacyLines(text, (_rule, line) => {
    lines.push(line);
  });
  return lines;
}

afterEach(removeTrees);

describe('check:forbidden rejects an email sent in a request from TS and JS', () => {
  it.each([
    ['a User-Agent header line', `export const ua = 'User-Agent: ${EMAIL}';\n`],
    ['a User-Agent variable with a contact', `export const userAgent = \`DBMigrator/1.0 (+${EMAIL})\`;\n`],
    ['the userAgent property', `export const init = { userAgent: 'DBMigrator/1.0 ${EMAIL}' };\n`],
    ['a quoted user-agent key', `export const h = { 'user-agent': '${EMAIL}' };\n`],
    ['any header of fetch', `await fetch(url, { method: 'GET', headers: { From: '${EMAIL}' } });\n`],
    ['a header of https.request', `https.request({ hostname, headers: { 'X-Contact': ['${EMAIL}'] } });\n`],
    ['new Headers', `export const h = new Headers([['From', '${EMAIL}']]);\n`],
    ['Angular HttpHeaders', `export const h = new HttpHeaders().set('From', '${EMAIL}');\n`],
    ['headers.set', `init.headers.set('From', '${EMAIL}');\n`],
    ['res.setHeader', `res.setHeader('From', '${EMAIL}' as string);\n`],
    ['an assigned header', `headers['From'] = '${EMAIL}';\n`],
    ['a query in a URL', `export const u = 'https://api.example.com/v1/check?contact=${EMAIL}';\n`],
    ['an encoded email in a URL', `export const u = 'https://api.example.com/v1?c=${EMAIL.replace('@', '%40')}';\n`],
    ['a relative URL in fetch', `await fetch('/latest?contact=' + '${EMAIL}');\n`],
    ['a URL variable', `const endpointUrl = base ?? '${EMAIL}';\n`],
    ['searchParams.append', `url.searchParams.append('contact', '${EMAIL}');\n`],
    ['new URL', `export const u = new URL(\`/latest?mail=${EMAIL}&v=\${version}\`, base);\n`],
  ])('reports %s', (_label, text) => {
    expect(scriptRules(`const before = 1;\n${text}`)).toEqual([`2:${RULE}`]);
  });

  it('reports also in tests and scripts, not only in src/', () => {
    expect(scriptRules(`export const ua = 'User-Agent: ${EMAIL}';\n`, 'scripts/tool.ts')).toHaveLength(1);
  });

  it.each([
    [
      'the generic client name',
      "export const USER_AGENT = 'DBMigrator/1.0.0';\nheaders.set('User-Agent', USER_AGENT);\n",
    ],
    ['a comment', `// User-Agent: ${EMAIL} está prohibido\nexport const a = 1;\n`],
    ['a log message', `logger.info('escribile a ${EMAIL}');\n`],
    ['a non-request property', `export const owner = { from: '${EMAIL}', to: 'x' };\n`],
    ['a mailto link in a URL variable', `export const supportUrl = 'mailto:${EMAIL}';\n`],
    ['an ssh URL with a server account', "export const u = 'ssh://git@github.com/org/repo.git';\n"],
    ['an asset at double density', "export const u = 'https://cdn.example.com/img/logo@2x.png';\n"],
    ['a scoped package', "import { Component } from '@angular/core';\n"],
    ['an email outside a call that builds a request', `fetch(url, { body: format('${EMAIL}') });\n`],
    ['a Map.set that is not a header', `owners.set('admin', '${EMAIL}');\n`],
  ])('does not report %s', (_label, text) => {
    expect(scriptRules(text)).toEqual([]);
  });
});

describe('check:forbidden rejects an email sent in a request from scripts and configuration', () => {
  it.each([
    ['curl -A', `curl -fsSL -A 'tool (${EMAIL})' https://api.example.com`],
    ['curl --user-agent', `curl --user-agent "${EMAIL}" "$URL"`],
    ['curl -H From', `curl -H "From: ${EMAIL}" https://example.com`],
    ['wget --header', `wget --header='X-Contact: ${EMAIL}' https://example.com/file`],
    ['a Python headers map', `headers = {"X-Contact": "${EMAIL}"}`],
    ['a YAML User-Agent', `          USER_AGENT: "bot ${EMAIL}"`],
    ['a URL query in a Makefile', `\tcurl https://api.example.com/v1?contact=${EMAIL}`],
  ])('reports %s', (_label, line) => {
    expect(textLines(`# antes\n${line}\n`)).toEqual([2]);
  });

  it.each([
    ['a Co-Authored-By trailer', `Co-Authored-By: Claude <${BOT_EMAIL}>`],
    ['a license author', `"author": "Persona <${EMAIL}>",`],
    ['git config', `git config user.email "${EMAIL}"`],
    ['an email that is not in a request', `echo "escribile a ${EMAIL}"`],
    ['a URL next to an email that is outside it', `# ver https://example.com/docs o ${EMAIL}`],
    ['the generic User-Agent', 'curl -A "DBMigrator/1.0.0" https://example.com'],
  ])('does not report %s', (_label, line) => {
    expect(textLines(`${line}\n`)).toEqual([]);
  });
});

describe('check:forbidden CLI applies the privacy rule', () => {
  it('fails with the User-Agent fixture and with a workflow, and reports file:line', () => {
    const result = runNode(CLI, [
      '--root',
      makeTree({
        'src/backend/infrastructure/updater/agent.ts': `export const UA = 'User-Agent: ${EMAIL}';\n`,
        '.github/workflows/ci.yml': `jobs:\n  a:\n    steps:\n      - run: curl -A "${EMAIL}" https://x.example\n`,
        'docker/dev/Dockerfile': `FROM scratch\nRUN wget --header="From: ${EMAIL}" https://x.example/f\n`,
        Makefile: `get:\n\tcurl -H "From: ${EMAIL}" https://x.example\n`,
      }),
    ]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`src/backend/infrastructure/updater/agent.ts:1: [${RULE}]`);
    expect(result.stderr).toContain(`.github/workflows/ci.yml:4: [${RULE}]`);
    expect(result.stderr).toContain(`docker/dev/Dockerfile:2: [${RULE}]`);
    expect(result.stderr).toContain(`Makefile:2: [${RULE}]`);
  });

  it('passes with the generic client name, a Co-Authored-By and a documentation file', () => {
    const result = runNode(CLI, [
      '--root',
      makeTree({
        'src/backend/infrastructure/updater/agent.ts': "export const UA = 'DBMigrator/1.0.0';\n",
        'scripts/dev/commit.sh': `git commit -m "x\n\nCo-Authored-By: Claude <${EMAIL}>"\n`,
        '.github/pull_request_template.md': `curl -A "${EMAIL}" https://x.example\n`,
      }),
    ]);

    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  });
});
