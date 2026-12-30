import { test, expect, devices, type Page } from '@playwright/test';
import { watchGlErrors, listenGlErrors, dragOnStage } from './helpers';

// シンプル表示(ui/simpleMode.ts)。E2E は ?simple を付けたときだけシンプル表示で始まる
watchGlErrors();

/** シンプル表示で起動する。画像は開かれず、写真を開く・サンプルが出る */
async function bootSimple(page: Page): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  listenGlErrors(page);
  await page.goto('/?e2e&simple');
  await page.waitForFunction(() => (window as any).popstage?.paused);
  await expect(page.locator('#emptyStart')).toBeVisible();
  expect(errors).toEqual([]);
}
/** サンプルを開く */
async function openSample(page: Page): Promise<void> {
  await page.locator('#emptyStart [data-cmd="sample"]').click();
  await page.waitForFunction(() => { const a = (window as any).popstage; return a.doc && a.stage.hasDocument; });
  await expect(page.locator('#emptyStart')).toBeHidden();
}
const app = (page: Page) => page.evaluate(() => {
  const a = (window as any).popstage;
  return { tool: a.tool, overlay: a.view.overlay, simple: a.simpleUi, auto: a.project.autoSwing.enabled, preset: a.activeLayer?.physics.preset };
});

test('シンプル表示: 画像が無いときは写真を開く・サンプルだけを大きく出し、ツールは5つ', async ({ page }) => {
  await bootSimple(page);
  expect(await page.evaluate(() => (window as any).popstage.doc)).toBeUndefined();
  await expect(page.locator('#emptyStart [data-cmd="open"]')).toBeVisible();
  // メニューバーは隠れ、「…」が出る
  await expect(page.locator('#menubar .dropdown[data-pro]').first()).toBeHidden();
  // 画像が無い間は、視点のリセットは押せない
  await expect(page.locator('#toolNav .simple-act[data-cmd="resetView"]')).toBeDisabled();
  const tools = page.locator('#toolNav > .tool:visible');
  await expect(tools).toHaveCount(5);
  expect(await tools.evaluateAll(els => els.sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map(e => e.querySelector('.nav-label')!.textContent))).toEqual(['塗る', '消す', '膨らみ', '動かす', '回す']);
  await expect(page.locator('#swingChip')).toBeHidden();
  await openSample(page);
  await expect(page.locator('#swingChip')).toBeVisible();
  await expect(page.locator('#chipName')).toHaveText('ぷるぷる');
});

test('シンプル表示: 塗る・消すの間だけ塗った所を重ね、目のボタンで消せる', async ({ page }) => {
  await bootSimple(page);
  await openSample(page);
  expect((await app(page)).overlay).toBe(false);
  await page.locator('#toolNav .tool[data-tool="brush"]').click();
  expect((await app(page)).overlay).toBe(true);
  await expect(page.locator('#simpleEye')).toBeVisible();
  await dragOnStage(page, [0.4, 0.5], [0.6, 0.5]);
  await page.locator('#simpleEye button').click();
  expect((await app(page)).overlay).toBe(false);
  await expect(page.locator('#simpleEye button')).toHaveAttribute('aria-pressed', 'false');
  // 消しゴムに替えても消したまま。動かすに替えて戻しても消したまま
  await page.locator('#toolNav .tool[data-tool="erase"]').click();
  expect((await app(page)).overlay).toBe(false);
  await page.locator('#simpleEye button').click();
  expect((await app(page)).overlay).toBe(true);
  await page.locator('#toolNav .tool[data-tool="pan"]').click();
  expect((await app(page)).overlay).toBe(false);
  await page.locator('#toolNav .tool[data-tool="brush"]').click();
  expect((await app(page)).overlay).toBe(true);
});

test('シンプル表示: 揺れの帯と右パネルの「揺れ」で、揺れ方・自動の揺れを変えられる', async ({ page }) => {
  await bootSimple(page);
  await openSample(page);
  // 揺れ方のタイル
  await page.locator('#sPresets [data-preset="yura"]').click();
  expect((await app(page)).preset).toBe('yura');
  await expect(page.locator('#chipName')).toHaveText('ゆらゆら');
  await expect(page.locator('#sPresets [data-preset="yura"]')).toHaveAttribute('aria-checked', 'true');
  // 帯の止めるボタンと、右パネルの「自動」は同じ設定
  await page.locator('#chipToggle').click();
  expect((await app(page)).auto).toBe(false);
  await expect(page.locator('#swingChip')).toHaveClass(/off/);
  await expect(page.locator('#sAuto')).not.toBeChecked();
  await page.locator('#sAuto').click();
  expect((await app(page)).auto).toBe(true);
  // 強さ・速さは Pro の右パネルの値と同じ
  await page.locator('#sStr').fill('80');
  expect(await page.evaluate(() => (window as any).popstage.project.autoSwing.strength)).toBeCloseTo(0.8);
  await page.locator('#sSpeed').fill('83');
  expect(await page.evaluate(() => (window as any).popstage.project.autoSwing.period)).toBeCloseTo(2);
  // 帯の名前を押すと、右パネルを開いて「揺れ」を光らせる
  await page.evaluate(() => (window as any).popstage.setPanelClosed(true));
  await page.locator('#chipLabel').click();
  expect(await page.evaluate(() => (window as any).popstage.panelClosed)).toBe(false);
  await expect(page.locator('#simplePanel')).toHaveClass(/flash/);
});

test('シンプル表示: 左のツールバーのリセットで視点を戻せる(向き・位置・拡大をまとめて戻す)', async ({ page }) => {
  await bootSimple(page);
  await openSample(page);
  await page.evaluate(() => { const a = (window as any).popstage; a.project.camera = { ...a.project.camera, yaw: 0.5, pitch: 0.3, roll: 0.2, zoom: 1.5, target: { x: 0.2, y: 0.1, z: 0 } }; });
  // PC は左のツールバーのツールの下に置き、「…」メニューには置かない
  await expect(page.locator('#menubar [data-cmd="resetView"]:not(.dropdown[data-pro] *)')).toHaveCount(0);
  await page.locator('#toolNav .simple-act[data-cmd="resetView"]').click();
  await expect.poll(() => page.evaluate(() => { const c = (window as any).popstage.project.camera; return [c.yaw, c.pitch, c.roll, c.zoom, c.target.x, c.target.y]; })).toEqual([0, 0, 0, 1, 0, 0]);
});

test('シンプル表示とPro表示を切り替えられ、Pro だけのツールはシンプル表示では動かすに戻る', async ({ page }) => {
  await bootSimple(page);
  await openSample(page);
  await page.locator('#uiMode [data-cmd="setPro"]').click();
  expect((await app(page)).simple).toBe(false);
  await expect(page.locator('#menubar .dropdown[data-pro]').first()).toBeVisible();
  await expect(page.locator('#simplePanel')).toBeHidden();
  await expect(page.locator('#toolNav .simple-act')).toBeHidden();
  await expect(page.locator('#toolNav .tool[data-tool="brush"] .nav-label')).toHaveText('ブラシ');
  // 帯は Pro 表示でも出る
  await expect(page.locator('#swingChip')).toBeVisible();
  // Pro で入れた重ね表示(全レイヤー)と3面図は、シンプル表示の間は切り、Pro に戻すと戻る
  await page.evaluate(() => { const a = (window as any).popstage; a.setOverlayMode('all'); a.setViewOption('multi', true); });
  await page.locator('#toolNav .tool[data-tool="grab"]').click();
  await page.locator('#uiMode [data-cmd="setSimple"]').click();
  expect(await app(page)).toMatchObject({ simple: true, tool: 'pan', overlay: false });
  expect(await page.evaluate(() => (window as any).popstage.view.multi)).toBe(false);
  await expect(page.locator('#toolNav .tool[data-tool="brush"] .nav-label')).toHaveText('塗る');
  // シンプル表示に無いツールと3面図は、ショートカットでも選べない
  await page.locator('#view').hover();
  await page.keyboard.press('g');
  await page.keyboard.press('m');
  expect((await app(page)).tool).toBe('pan');
  expect(await page.evaluate(() => (window as any).popstage.view.multi)).toBe(false);
  await page.locator('#uiMode [data-cmd="setPro"]').click();
  expect(await page.evaluate(() => { const a = (window as any).popstage; return [a.overlayMode, a.view.multi]; })).toEqual(['all', true]);
});

test('埋め込みモードではシンプル表示にしない', async ({ page }) => {
  await page.goto('/?e2e&simple&embed');
  await page.waitForFunction(() => (window as any).popstage);
  expect(await page.evaluate(() => { const a = (window as any).popstage; a.setSimpleUi(true); return a.simpleUi; })).toBe(false);
  await expect(page.locator('html')).not.toHaveClass(/(^|\s)simple(\s|$)/);
});

test.describe('スマホ', () => {
  const { defaultBrowserType: _, ...pixel } = devices['Pixel 7'];
  test.use({ ...pixel, deviceScaleFactor: 1 });

  test('シンプル表示: 下のバーはツール5つとリセットで、シートはタブなしに揺れ(塗るツールではブラシの設定も)を出す', async ({ page }) => {
    await bootSimple(page);
    // 画像が無い間は、リセットは押せない
    await expect(page.locator('#mTools [data-cmd="resetView"]')).toBeDisabled();
    await openSample(page);
    await expect(page.locator('#mTools [data-mtool]:visible')).toHaveCount(5);
    await expect(page.locator('#mTools [data-cmd="resetView"]')).toBeVisible();
    await expect(page.locator('#mSheet .m-tabs')).toBeHidden();
    await page.locator('#mGrip').click();
    await expect(page.locator('#mPanes #simplePanel')).toBeVisible();
    await expect(page.locator('#mPanes [data-mpane="tool"]')).toBeHidden();
    await page.locator('#mTools [data-mtool="brush"]').click();
    await expect(page.locator('#mPanes [data-mpane="tool"]')).toBeVisible();
    await expect(page.locator('#mPanes #simpleEye')).toBeVisible();
    await page.locator('#mTools [data-mtool="pan"]').click();
    await expect(page.locator('#mPanes [data-mpane="tool"]')).toBeHidden();
    // 下のバーの「リセット」で視点を戻せる(上の「…」メニューには置かない)
    await expect(page.locator('#mTop [data-cmd="resetView"]')).toHaveCount(0);
    await page.evaluate(() => { const a = (window as any).popstage; a.project.camera = { ...a.project.camera, yaw: 0.5, roll: 0.2, zoom: 1.5 }; });
    await page.locator('#mTools [data-cmd="resetView"]').click();
    await expect.poll(() => page.evaluate(() => { const c = (window as any).popstage.project.camera; return [c.yaw, c.roll, c.zoom]; })).toEqual([0, 0, 1]);
  });
});
