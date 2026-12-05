// 1.41: two panel columns on a wide screen (Instellingen → Panelen): news 44%, Dagelijks 28%,
// Achtergrond 28%, from 1600 px; the columns follow each panel's phone page.
import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const OUT = process.env.E2E_OUT || '/tmp/ndb-e2e';
const BASEURL = process.env.BASE || 'http://127.0.0.1:8090/';
const b = await chromium.launch();
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const ctxFor = async (prefs, opts = {}) => {
  const c = await b.newContext({ viewport: { width: 1920, height: 1080 }, serviceWorkers: 'block', ...opts });
  await c.addInitScript(p => { if (!sessionStorage.getItem('t-init')) { sessionStorage.setItem('t-init', '1'); localStorage.setItem('ndb:prefs', JSON.stringify({ v: 2, onboarded: true, ...p })); } }, prefs);
  return c;
};
const state = p => p.evaluate(() => {
  const r = s => document.querySelector(s)?.getBoundingClientRect();
  const col = id => [...document.querySelectorAll(`#${id} > .panel`)].map(x => ({ id: x.id.replace('panel-', ''), page: x.dataset.page }));
  return { pcols: document.documentElement.dataset.pcols || null, a: col('pcol-a'), b: col('pcol-b'), news: r('#news')?.width, side: r('#side')?.width,
    ca: r('#pcol-a')?.width, cb: r('#pcol-b')?.width, layout: r('.layout')?.width, top: r('.top-in')?.width, sw: document.documentElement.scrollWidth,
    panels: document.querySelectorAll('#side .panel').length, prefs: JSON.parse(localStorage.getItem('ndb:prefs')) };
});
const settle = p => p.waitForTimeout(400);

{ // default: one panel column, also at 1920
  const c = await ctxFor({});
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASEURL); await p.waitForSelector('#panel-weather'); await settle(p);
  let s = await state(p);
  ok(!s.pcols && !s.a.length && s.layout <= 1440, `off by default: one panel column, page 1440 px (${s.layout})`);
  // switch it on in Instellingen → Panelen
  await p.click('#open-settings'); await p.waitForSelector('#settings[open]');
  ok(await p.isVisible('#opt-pcols') && !(await p.isChecked('#opt-pcols')), 'the switch is in Instellingen, off');
  const ax = await new AxeBuilder({ page: p }).include('#opt-pcols').analyze();
  ok(ax.violations.length === 0, `switch axe: ${ax.violations.map(v => v.id).join(', ') || 0}`);
  const ppage = '#panel-order select[aria-label="Dagelijks of Achtergrond voor Weer"]';
  ok(!(await p.isVisible(ppage)), 'desktop, one column: no Dagelijks/Achtergrond choice per panel');
  await p.click('label:has(#opt-pcols)'); await settle(p);
  ok(await p.isVisible(ppage), 'two columns on: each panel gets the Dagelijks/Achtergrond choice');
  await p.click('#settings-close'); await settle(p);
  s = await state(p);
  ok(s.pcols === '2' && s.prefs.panelCols === 2, 'switched on and remembered');
  ok(s.a.length > 3 && s.b.length > 3 && s.a.every(x => x.page === 'a') && s.b.every(x => x.page === 'b'), `Dagelijks left (${s.a.length}), Achtergrond right (${s.b.length})`);
  ok(s.a.length + s.b.length === s.panels, 'every panel is in a column');
  const order = s.prefs.panels.order.filter(id => !s.prefs.panels.hidden[id]);
  ok(s.a.map(x => x.id).join() === order.filter(id => s.a.some(x => x.id === id)).join() && s.b.map(x => x.id).join() === order.filter(id => s.b.some(x => x.id === id)).join(), 'each column keeps the panel order');
  const r44 = s.news / (s.layout - 32), r28a = s.ca / (s.layout - 32), r28b = s.cb / (s.layout - 32);
  ok(Math.abs(r44 - 0.44) < 0.04 && Math.abs(r28a - 0.28) < 0.04 && Math.abs(r28b - 0.28) < 0.04, `44/28/28: ${[r44, r28a, r28b].map(x => Math.round(x * 100)).join('/')}`);
  ok(s.layout > 1800 && Math.abs(s.top - s.layout) < 2 && s.sw <= 1920, `the page uses the screen (${s.layout} px), header as wide, no horizontal scroll`);
  await p.screenshot({ path: `${OUT}/pcols-1920.png` });
  // a panel moved to Achtergrond moves to the right column
  await p.click('#open-settings'); await p.waitForSelector('#settings[open]');
  await p.selectOption('#panel-order select[aria-label="Dagelijks of Achtergrond voor Weer"]', 'b'); await settle(p);
  await p.click('#settings-close'); await settle(p);
  s = await state(p);
  ok(s.b.some(x => x.id === 'weather') && !s.a.some(x => x.id === 'weather'), 'Weer moved to the Achtergrond column');
  // Ga naar paneel still finds a panel in the right column
  await p.click('#pb-jump'); await p.fill('#pb-q', 'Ransomware'); await p.keyboard.press('Enter'); await settle(p);
  const vis = await p.$eval('#panel-ransomware', el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.top < innerHeight; });
  ok(vis, 'Ga naar paneel scrolls to a panel in the Achtergrond column');
  // collapsing still works
  await p.click('#panel-sightings .ptoggle'); await settle(p);
  ok(await p.getAttribute('#panel-sightings .ptoggle', 'aria-expanded') === 'false', 'collapse works in a column');
  // narrower than 1600: back to one column; wider again: two
  await p.setViewportSize({ width: 1440, height: 1000 }); await settle(p);
  s = await state(p);
  ok(!s.pcols && !s.a.length && s.panels > 10 && s.layout <= 1440, 'at 1440 px: one panel column');
  await p.setViewportSize({ width: 1600, height: 1000 }); await settle(p);
  s = await state(p);
  ok(s.pcols === '2' && s.a.length && s.sw <= 1600, 'at 1600 px: two columns again, no horizontal scroll');
  ok(errs.length === 0, `no page errors ${errs.join('|')}`);
  await c.close();
}
{ // all panels on one page: one column; dark mode; English
  const c = await ctxFor({ panelCols: 2, lang: 'en', panels: { order: [], collapsed: {}, hidden: {}, page: Object.fromEntries(['economy', 'politics', 'nlthreat', 'threats', 'advisories', 'breaches', 'ransomware', 'utilities', 'outages', 'ap', 'health'].map(id => [id, 'a'])) } }, { colorScheme: 'dark' });
  const p = await c.newPage(); await p.goto(BASEURL); await p.waitForSelector('#panel-weather'); await settle(p);
  const s = await state(p);
  ok(!s.pcols && !s.a.length && s.panels > 10, 'everything on Dagelijks: one column, no empty second column');
  await p.click('#open-settings'); await p.waitForSelector('#settings[open]');
  ok(/Two panel columns on a wide screen/.test(await p.textContent('label:has(#opt-pcols)')) && await p.isChecked('#opt-pcols'), 'English label; the switch shows the stored choice');
  await c.close();
}
{ // phone and tablet are untouched
  const c = await ctxFor({ panelCols: 2 }, { viewport: { width: 390, height: 800 }, isMobile: true, hasTouch: true });
  const p = await c.newPage(); await p.goto(BASEURL); await p.waitForSelector('#panel-weather', { state: 'attached' }); await settle(p);
  const s = await state(p);
  ok(!s.pcols && !s.a.length && s.sw <= 390, 'phone: swipe pages as before');
  await c.close();
}
{ // kiosk on a wide screen
  const c = await ctxFor({ panelCols: 2, mode: 'kiosk' });
  const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(BASEURL); await p.waitForSelector('#panel-weather'); await settle(p);
  const s = await state(p);
  ok(s.pcols === '2' && s.a.length && s.b.length && errs.length === 0, `kiosk: two panel columns ${errs.join('|')}`);
  await p.screenshot({ path: `${OUT}/pcols-kiosk.png` });
  await c.close();
}
await b.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
