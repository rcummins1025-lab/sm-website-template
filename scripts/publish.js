#!/usr/bin/env node
/*
 * One-step publish of ONE client's site to its own Cloudflare Pages project.
 *
 *   node scripts/publish.js <client-folder | config.json> [options]
 *
 * SAFE BY DEFAULT: with no flags this only PLANS. It builds, checks and prints what it would do. It
 * never talks to Cloudflare until you add --deploy --yes. Creating a Pages project needs --create-project.
 *
 * Options
 *   --preview            Build as a MOCKUP (noindex + "Preview" banner, form never sends) and deploy to the
 *                        project's `preview` branch, so the client can look at it. This is the default mode.
 *   --production         Build the real site (no banner, Google allowed) and deploy to the production branch.
 *                        Refuses unless the config is finished (see "Go-live checks").
 *   --project <name>     Pages project name. Default: sm-<client folder name>.
 *   --create-project     Create the Pages project first (only if it does not exist yet).
 *   --deploy             Actually upload to Cloudflare. Needs --yes and the two env vars below.
 *   --yes                Confirms you mean it (with --deploy / --create-project).
 *   --print-settings     Print the Cloudflare variable NAMES and the exact consent wording, then stop.
 *
 * Env var NAMES (values live in your shell or CI secrets, never in this repo):
 *   CLOUDFLARE_API_TOKEN    a token scoped to ONLY "Account > Cloudflare Pages > Edit" (Ryan makes it once)
 *   CLOUDFLARE_ACCOUNT_ID   the account id
 *
 * The form key and other site settings (WEBSITE_FORM_KEY ...) are NOT set by this script. They are set by
 * hand in the Pages project (Settings > Variables, encrypted). See docs/lead-form.md. This script never
 * reads, prints or sends any key.
 *
 * Real client folders (clients/) are git-ignored on purpose: this repo is public.
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { build, loadConfig, slugify } = require('./build');

const ROOT = path.resolve(__dirname, '..');
const SETTING_NAMES = [
  ['SM_INGEST_URL', 'https://<app host>/api/v1/booking-requests'],
  ['WEBSITE_FORM_KEY', "this client's own form key (shown once when it is made)"],
  ['RATE_LIMIT_HASH_SECRET', 'any long random string'],
  ['SM_CONSENT_VERSION', 'the consent version registered for this client'],
  ['BOOKING_FORM_ENABLED', '"true" only when ready for real leads'],
];

function parseArgs(argv) {
  const a = { target: '', mode: 'preview', project: '', createProject: false, deploy: false, yes: false, printSettings: false };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    if (x === '--preview') a.mode = 'preview';
    else if (x === '--production') a.mode = 'production';
    else if (x === '--project') a.project = argv[++i] || '';
    else if (x === '--create-project') a.createProject = true;
    else if (x === '--deploy') a.deploy = true;
    else if (x === '--yes') a.yes = true;
    else if (x === '--print-settings') a.printSettings = true;
    else if (!x.startsWith('--') && !a.target) a.target = x;
    else throw new Error(`Unknown option: ${x}`);
  }
  return a;
}


/** Things that must be true before the REAL site goes live. Returns a list of plain-English problems. */
function goLiveProblems(c) {
  const p = [];
  if (!c.formLive) p.push('formEndpoint is not set (use "/api/request").');
  if (c.formLive && !c.consent.version) p.push('consent.version is empty: register the consent wording in the Command Center first.');
  if (/example\./.test(c.siteUrl)) p.push('siteUrl is still example.com.');
  if (c.isSample || (c.reviews || []).some((r) => r.sample)) p.push('The config still has SAMPLE reviews or isSample. Use real Google reviews, word for word.');
  const text = JSON.stringify(c, (k, v) => (k.startsWith('_') ? undefined : v));
  if (/REPLACE:/.test(text)) p.push('Some fields still say "REPLACE:".');
  if (/PLACEHOLDER/.test(text.replace(/"formEndpoint":"[^"]*"/, ''))) p.push('Some fields still say PLACEHOLDER.');
  if (!c.logo) p.push('No logo (brand.logo).');
  if (/(\(\d{3}\)\s*|\b)555[-. ]01\d\d/.test(String(c.phone))) p.push('The phone number is a fake 555-01xx number.');
  return p;
}

function envProblems(env) {
  return ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'].filter((k) => !String(env[k] || '').trim()).map((k) => `${k} is not set in the environment.`);
}

function printSettings(c, project, log) {
  log(`\nCloudflare Pages project: ${project}`);
  log('Set these in the project (Settings > Variables and Secrets), as ENCRYPTED values, by hand:');
  for (const [n, d] of SETTING_NAMES) log(`  ${n.padEnd(24)} ${d}`);
  log(`\nConsent version in the config: ${c.consent.version || '(empty: not registered yet)'}`);
  log('Consent wording the form shows (must match the Command Center row word for word):');
  log(`  "${c.consent.text}"`);
}

function main(argv, env = process.env, deps = {}) {
  const log = deps.log || console.log;
  const run = deps.spawn || ((cmd, args, opts) => spawnSync(cmd, args, { stdio: 'inherit', ...opts }));
  const args = parseArgs(argv);
  if (!args.target) throw new Error('Usage: node scripts/publish.js clients/<name> [--preview|--production] [--deploy --yes]');
  const c0 = loadConfig(args.target);
  const dirName = fs.existsSync(args.target) && fs.statSync(args.target).isDirectory() ? path.basename(path.resolve(args.target)) : path.basename(path.dirname(path.resolve(args.target)));
  const project = slugify(args.project || `sm-${dirName}`).slice(0, 58).replace(/-+$/, '');
  if (!project) throw new Error('Could not make a project name. Pass --project <name>.');
  const production = args.mode === 'production';

  if (args.printSettings) { printSettings(c0, project, log); return { printed: true }; }

  const problems = production ? goLiveProblems(c0) : [];
  if (problems.length) {
    problems.forEach((x) => log('  ✗ ' + x));
    throw new Error('Not ready for production. Fix the items above, or use --preview.');
  }

  // Build into a folder inside the project (git-ignored). Real build for production, mockup for preview.
  const out = path.join('out-publish', project);
  const { c, outDir, pages } = build({ config: args.target, out, mockup: !production, quiet: true });
  const check = run('node', [path.join(ROOT, 'scripts', 'check.js'), outDir], { cwd: ROOT });
  if (check.status !== 0) throw new Error('npm run check found problems in the built site. Not publishing.');

  const branch = production ? 'main' : 'preview';
  log(`\nPLAN for "${c.businessName}"`);
  log(`  mode:     ${production ? 'PRODUCTION (real site, Google allowed)' : 'PREVIEW (mockup: noindex, banner, form never sends)'}`);
  log(`  built:    ${pages.length} pages into ${path.relative(ROOT, outDir)}/`);
  log(`  project:  ${project}${args.createProject ? ' (will be created)' : ' (must already exist)'}`);
  log(`  branch:   ${branch}`);
  log(`  Function: functions/api/request.js is uploaded with the site (quote form -> Command Center)`);
  printSettings(c, project, log);

  if (!args.deploy) {
    log('\nDRY RUN. Nothing was sent to Cloudflare. Add --deploy --yes to publish.');
    return { deployed: false, project, branch, outDir };
  }
  if (!args.yes) throw new Error('--deploy needs --yes.');
  const bad = envProblems(env);
  if (bad.length) throw new Error(bad.join(' '));
  if (args.createProject) {
    const r = run('npx', ['--yes', 'wrangler@4', 'pages', 'project', 'create', project, '--production-branch', 'main'], { cwd: ROOT, env });
    if (r.status !== 0) throw new Error('Creating the Pages project failed. Not deploying.');
  }
  // Run from the project root so wrangler picks up ./functions
  const r = run('npx', ['--yes', 'wrangler@4', 'pages', 'deploy', outDir, '--project-name', project, '--branch', branch, '--commit-dirty=true'], { cwd: ROOT, env });
  if (r.status !== 0) throw new Error('The Cloudflare deploy failed.');
  log(`\n✓ Deployed to the ${branch} branch of ${project}. The URL is printed above by wrangler.`);
  return { deployed: true, project, branch, outDir };
}

if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (e) { console.error('✗ ' + e.message); process.exit(1); }
}
module.exports = { main, parseArgs, goLiveProblems, envProblems };
