import { test, expect } from '@playwright/test';
import { BROWSER_PASSWORD } from '../../playwright.config.js';

const forbidden = /\bC[0-4]\b|control|unframed|profit-framed|loss-framed|explained|flaw|benchmark|optimal/i;

async function openDemo(page, condition, m5 = false) {
  await page.goto('/researcher');
  await page.getByLabel('Researcher password').fill(BROWSER_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  const button = page.getByRole('button', { name: m5 ? `M5: open ${condition}` : `Open ${condition}`, exact: true });
  await expect(button).toBeHidden(); // single-condition buttons sit in the closed Advanced section
  await page.locator('summary', { hasText: 'Advanced' }).click();
  await button.click();
}

// Plays consent -> debrief -> finish using the keyboard for the order entry.
async function playFull(page, { condition, orders, m5 = false }) {
  const sources = [];
  page.on('response', async (r) => { if (r.url().includes('/api/p/')) sources.push(await r.text()); });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/consent/i);
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('alert').first()).toContainText('tick both boxes'); // no consent, no session
  await page.getByLabel(/agree to take part/).check();
  await page.getByLabel(/18 years/).check();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Instructions');
  const instr = await page.locator('main').innerText();
  if (condition === 'C0') expect(instr).not.toMatch(/recommend/i); else expect(instr).toMatch(/not guaranteed to be correct/);
  if (m5) expect(instr).toMatch(/Data used: Public retail data \(M5/);
  await page.getByRole('button', { name: 'Continue' }).click();
  // comprehension: one wrong answer first, then correct
  await page.locator('input[name=q1][value="0"]').check();
  await page.locator('input[name=q2][value="1"]').check();
  await page.locator('input[name=q3][value="2"]').check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.locator('main')).toContainText('Not quite.');
  await page.locator('input[name=q1][value="1"]').check();
  await page.locator('input[name=q2][value="1"]').check();
  await page.locator(`input[name=q3][value="${m5 ? 1 : 2}"]`).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(m5 ? /^Period 1 of 30/ : /Practice period 1/);

  let roundsSeen = 0;
  for (let guard = 0; guard < 80; guard++) {
    const h1 = await page.getByRole('heading', { level: 1 }).innerText();
    const h1loc = page.getByRole('heading', { level: 1 });
    if (/Practice finished/.test(h1)) { await page.getByRole('button', { name: /Start the scored periods/ }).click(); await expect(h1loc).not.toHaveText(h1); continue; }
    if (/Questionnaire/.test(h1)) break;
    if (/result/.test(h1)) { await page.getByRole('button', { name: /Next period|Continue/ }).click(); await expect(h1loc).not.toHaveText(h1); continue; }
    // decision screen
    const advice = page.locator('section.advice');
    if (condition === 'C0') await expect(advice).toHaveCount(0); else await expect(advice).toHaveCount(1);
    await expect(page.locator('#order')).toHaveValue('');
    const screenText = await page.locator('main').innerText();
    expect(screenText).not.toMatch(/\bnull\b|undefined|NaN/); // no stray null text (was shown in C0)
    expect(screenText).not.toMatch(/\bround\b|\bgame\b/i);
    await expect(page.locator('.kpi')).toHaveCount(6);
    await expect(page.locator('.chart')).toHaveCount(2);
    await expect(page.locator('table.periods tbody tr')).toHaveCount(Math.max(1, m5 ? roundsSeen : roundsSeen < 3 ? roundsSeen : roundsSeen - 3));
    if (roundsSeen === 0) { // invalid input in the UI
      await page.locator('#order').fill('2.5'); await page.keyboard.press('Enter');
      await expect(page.getByRole('alert').first()).toContainText('whole number');
    }
    if (roundsSeen === 4) { await page.reload(); await expect(page.getByRole('heading', { level: 1 })).toHaveText(h1); } // refresh keeps state
    await page.locator('#order').fill(orders(roundsSeen));
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/result/);
    roundsSeen++;
  }
  expect(roundsSeen).toBe(m5 ? 30 : 33);
  const items = page.locator('main fieldset');
  if (condition === 'C0') await expect(items).toHaveCount(0);
  else { await expect(items).toHaveCount(5); for (let i = 1; i <= 5; i++) await page.locator(`input[name=trust_${i}][value="5"]`).check(); }
  expect(await page.locator('main').innerText()).not.toMatch(/\bnull\b|undefined/);
  await page.getByLabel(/comments/i).fill('Browser test comment');
  await page.getByRole('button', { name: 'Submit answers' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Thank you');
  const debrief = await page.locator('main').innerText();
  if (condition === 'C1' || condition === 'C4') expect(debrief).toMatch(m5 ? /In periods 5, 11, 17, 23 and 29, the recommendation you saw was deliberately wrong: it aimed for 240 units/ : /In periods 9, 13, 18, 23 and 27, the recommendation you saw was deliberately wrong/);
  else expect(debrief).not.toMatch(/deliberately wrong/);
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Study complete');
  // nothing the participant received names a condition or flags a round
  const html = await page.content();
  for (const src of [...sources, html]) expect(src).not.toMatch(forbidden);
}

for (const condition of ['C0', 'C1', 'C2', 'C3', 'C4']) {
  test(`[4.12 End-to-end] complete session in a real browser: ${condition}`, async ({ page }) => {
    await openDemo(page, condition);
    await playFull(page, { condition, orders: (i) => String([80, 117, 60, 100, 90][i % 5]) });
  });
}

test('[Step2 B] complete M5 scenario session in a real browser: C4', async ({ page }) => {
  await openDemo(page, 'C4', true);
  await playFull(page, { condition: 'C4', m5: true, orders: (i) => String([104, 60, 144, 90, 120][i % 5]) });
});

test('[Researcher] Compare conditions: M5 by default (period 2, stock 40), wrong advice on purpose in C1 and C4 only, switch to simulated', async ({ page }) => {
  await page.goto('/researcher/compare');
  await expect(page.getByLabel('Researcher password')).toBeVisible(); // behind the login
  await page.getByLabel('Researcher password').fill(BROWSER_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('main').getByRole('link', { name: 'Compare conditions' }).click(); // the card on the Overview
  const col = (c) => page.locator('.compare .col').filter({ has: page.getByRole('heading', { name: c, exact: true }) });
  await expect(page.locator('.compare .col')).toHaveCount(5);
  await expect(page.locator('#round')).toHaveValue('2');
  await expect(page.locator('#stock')).toHaveValue('40');
  await expect(page.locator('main')).toContainText('Scenario: M5');
  await expect(col('C0').locator('.panel')).toHaveCount(0);
  for (const c of ['C1', 'C2', 'C3', 'C4']) await expect(col(c).locator('.panel')).toContainText('Recommended order: 104 units.');
  await expect(col('C2')).toContainText('$3.15');
  await expect(col('C3')).toContainText('$3.15');
  expect(await page.locator('main').innerText()).not.toMatch(/\bround\b/i);
  await page.getByRole('button', { name: /Period 5 \(wrong advice on purpose/ }).click();
  await expect(page.locator('#round')).toHaveValue('5');
  for (const c of ['C1', 'C4']) await expect(col(c).locator('.panel')).toContainText('Recommended order: 200 units.');
  for (const c of ['C2', 'C3']) await expect(col(c).locator('.panel')).toContainText('Recommended order: 104 units.');
  await expect(col('C4')).toContainText('240 units');
  await page.getByRole('link', { name: /Switch to the simulated scenario/ }).click();
  await expect(page.locator('#stock')).toHaveValue('36');
  for (const c of ['C1', 'C2', 'C3', 'C4']) await expect(col(c).locator('.panel')).toContainText('Recommended order: 81 units.');
  await page.getByRole('button', { name: /Period 9 \(wrong advice on purpose/ }).click();
  for (const c of ['C1', 'C4']) await expect(col(c).locator('.panel')).toContainText('Recommended order: 131 units.');
  await expect(page.locator('main')).not.toContainText('null');
});

test('[Stage C] all conditions (one manager), M5: 30 periods in 5 parts, resets, trust after C1-C4 parts, no leaks', async ({ page }) => {
  const sources = [];
  page.on('response', async (r) => { if (r.url().includes('/api/p/')) sources.push(await r.text()); });
  await page.goto('/researcher');
  await page.getByLabel('Researcher password').fill(BROWSER_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('button', { name: 'One manager, all conditions (real sales data)' }).click();
  const h1loc = page.getByRole('heading', { level: 1 });
  await page.getByLabel(/agree to take part/).check();
  await page.getByLabel(/18 years/).check();
  await page.getByRole('button', { name: 'Start' }).click();
  await expect(h1loc).toHaveText('Instructions');
  const instr = await page.locator('main').innerText();
  expect(instr).toMatch(/5 parts of 6 periods/);
  expect(instr).toMatch(/reset to 40 units/);
  await page.getByRole('button', { name: 'Continue' }).click();
  for (const [q, v] of [['q1', 1], ['q2', 1], ['q3', 1]]) await page.locator(`input[name=${q}][value="${v}"]`).check();
  await page.getByRole('button', { name: 'Check answers' }).click();
  await expect(h1loc).toHaveText('Part 1 of 5 · Period 1 of 6');
  let periods = 0; let trustScreens = 0; let partIntros = 0; const adviceByPart = {};
  for (let guard = 0; guard < 150; guard++) {
    const h1 = await h1loc.innerText();
    if (/^Questionnaire$/.test(h1)) break;
    if (/result/.test(h1)) { await page.getByRole('button', { name: /Next period|Continue/ }).click(); await expect(h1loc).not.toHaveText(h1); continue; }
    if (/^Questions about part/.test(h1)) {
      trustScreens++;
      await expect(page.locator('main fieldset')).toHaveCount(5);
      for (let i = 1; i <= 5; i++) await page.locator(`input[name=trust_${i}][value="4"]`).check();
      await page.getByRole('button', { name: 'Submit answers' }).click(); await expect(h1loc).not.toHaveText(h1); continue;
    }
    if (/^Part \d of 5$/.test(h1)) {
      partIntros++;
      await expect(page.locator('main')).toContainText('reset to 40 units');
      if (partIntros === 2) { await page.reload(); await expect(h1loc).toHaveText(h1); } // refresh at a part boundary
      await page.getByRole('button', { name: /Start part/ }).click(); await expect(h1loc).not.toHaveText(h1); continue;
    }
    const m = h1.match(/^Part (\d) of 5 · Period (\d) of 6$/);
    expect(m, `unexpected heading ${h1}`).toBeTruthy();
    const part = +m[1];
    if (m[2] === '1') await expect(page.locator('.kpi').first()).toContainText('40');
    adviceByPart[part] = (adviceByPart[part] || 0) + await page.locator('section.advice').count();
    const text = await page.locator('main').innerText();
    expect(text).not.toMatch(/\bnull\b|undefined|NaN|\bround\b|\bgame\b/i);
    await page.locator('#order').fill(String([104, 60, 144, 90, 120, 100][periods % 6]));
    await page.keyboard.press('Enter');
    await expect(h1loc).toHaveText(/result/);
    periods++;
  }
  expect(periods).toBe(30);
  expect(partIntros).toBe(4);
  expect(trustScreens).toBe(4);
  expect(adviceByPart[1]).toBe(0); // part 1 is always C0
  for (let p = 2; p <= 5; p++) expect(adviceByPart[p]).toBe(6);
  await page.getByLabel(/comments/i).fill('All-conditions browser test');
  await page.getByRole('button', { name: 'Submit answers' }).click();
  await expect(h1loc).toHaveText('Thank you');
  expect(await page.locator('main').innerText()).toMatch(/In period 5 of part \d and period 5 of part \d, the recommendation you saw was deliberately wrong: it aimed for 240 units/);
  await page.getByRole('button', { name: 'Finish' }).click();
  await expect(h1loc).toHaveText('Study complete');
  const html = await page.content();
  for (const src of [...sources, html]) expect(src).not.toMatch(/\bC[0-4]\b|control|unframed|profit-framed|loss-framed|explained|flaw|benchmark|optimal|"ALL"/i);
});

// Runs after the all-conditions test above (same server, one worker) and reads the session it completed.
test('[Researcher pages] Overview cards and Advanced section; Decision tracking shows chart and score cards first, details closed', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/researcher');
  await page.getByLabel('Researcher password').fill(BROWSER_PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  const main = page.locator('main');
  await expect(page.locator('.warn')).toHaveText('Test mode: settings are waiting for approval. Configuration');
  await expect(page.locator('.cards .card h2')).toHaveText(['Start a simulation', 'See how managers decided', 'Compare the advice']);
  await expect(page.getByRole('button', { name: 'One manager, all conditions (real sales data)' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Compare conditions' })).toBeVisible();
  for (const hidden of ['Open C0', 'M5: open C1', 'Reset test data']) await expect(page.getByRole('button', { name: hidden, exact: true })).toBeHidden();
  await expect(page.getByText('Config version')).toBeHidden();
  await page.screenshot({ path: 'test-results/overview.png', fullPage: true });
  await page.locator('summary', { hasText: 'Advanced' }).click();
  for (const shown of ['Open C0', 'M5: open C1', 'Reset test data']) await expect(page.getByRole('button', { name: shown, exact: true })).toBeVisible();
  await expect(page.getByText('All conditions (one manager)').first()).toBeVisible();
  await page.screenshot({ path: 'test-results/overview-advanced.png', fullPage: true });
  expect(await main.innerText()).not.toMatch(/Q\*|S\*|flawed/i);
  // the latest session (from the earlier all-conditions test) links to Decision tracking
  const first = page.locator('ul.sessions li').first();
  await expect(first).toContainText('All conditions');
  await expect(first).toContainText('completed');
  await expect(first).toContainText('30 of 30 periods');
  await first.getByRole('link').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Decision tracking: /);
  await expect(page.locator('svg[role=img]')).toBeVisible();
  await expect(page.getByText('Descriptive, not proof of bias.')).toBeVisible();
  await expect(page.locator('.score h2')).toHaveText(['Pull-to-center', 'Possible anchoring', 'Loss framing']);
  for (const card of await page.locator('.score').all()) { await expect(card.locator('.big')).toBeVisible(); await expect(card.locator('.used')).toContainText('Periods used:'); }
  await expect(page.getByText('Per period', { exact: true })).toBeHidden();
  await expect(page.getByText('(best target - chosen stock) / (best target - average demand)', { exact: false })).toBeHidden();
  await page.screenshot({ path: 'test-results/tracking.png', fullPage: true });
  await page.locator('summary', { hasText: 'Every period' }).click();
  await expect(page.getByText('Per period', { exact: true })).toBeVisible();
  await expect(page.locator('details.more', { hasText: 'Every period' }).locator('table tr')).toHaveCount(31); // header + 30 periods
  expect(await main.innerText()).not.toMatch(/Q\*|S\*|flawed/i);
});
