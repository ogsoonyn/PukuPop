/**
 * シンプル表示とPro表示(2026-12-28)。初めての人が「写真を開く → 塗る → 塗った所の色を消す → 動かして揺らす」を、
 * 説明を読まずに画面だけで進められるよう、シンプル表示では要る物だけを出す。説明の文は置かず、並び・色・絵で分かるようにする。
 *   - 出す・隠すは style.css(html.simple と、index.html の data-simple / data-pro)。ここは html のクラスと、文字・絵の入れ替えを受け持つ
 *   - 状態は App.simpleUi(画面だけの状態。ファイルには入れない。このブラウザに覚えるのは main.ts)
 *   - 3Dビューの左上の自動揺れの帯(#swingChip)は、どちらの表示でも出す(最初から揺れているのが、どの設定かを見せるため)
 *   - 画像が無いとき(シンプル表示で起動した直後)は、写真を開く・サンプルを大きく出す(#emptyStart)
 * 埋め込みモードではシンプル表示を使わない(App.setSimpleUi が断る)。
 */
import type { App } from '../app';
import { PRESETS } from '../model/project';
import { ui } from './ids';
import { icon, ICONS, type IconName } from './icons';

export interface SimpleModeDeps {
  /** 揺れの設定を出す(PC の Pro 表示は右パネルのレイヤーのタブ、スマホはシートを開く) */
  showSwing: () => void;
}

export function bindSimpleMode(app: App, deps: SimpleModeDeps): void {
  const root = document.documentElement;

  // 絵は icons.ts から入れる(index.html には data-sicon で名前だけを書く)
  for (const svg of document.querySelectorAll<SVGSVGElement>('svg[data-sicon]')) {
    const name = svg.dataset.sicon as IconName;
    if (!ICONS[name]) throw new Error(`アイコン「${name}」がありません`);
    const tmp = document.createElement('div');
    tmp.innerHTML = icon(name);
    const src = tmp.firstElementChild!;
    for (const a of ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']) svg.setAttribute(a, src.getAttribute(a)!);
    svg.innerHTML = ICONS[name];
  }

  /* ---------- 表示の切り替え ---------- */

  const toolButtons = [...ui.toolNav.querySelectorAll<HTMLButtonElement>('.tool[data-label-simple]')];
  let mode: boolean | null = null;
  function applyMode(): void {
    const on = app.simpleUi;
    if (mode === on) return;
    // 画像の無いまま Pro 表示にしたら、Pro 表示の起動と同じくサンプルを開く(何も無い画面にしない)
    if (mode !== null && !on && !app.doc && !app.busy) void app.whileOpening(() => app.loadSample());
    mode = on;
    root.classList.toggle('simple', on);
    for (const b of toolButtons) {
      const label = b.querySelector('.nav-label')!;
      label.textContent = (on ? b.dataset.labelSimple : b.dataset.labelPro) ?? '';
    }
    for (const b of ui.mTools.querySelectorAll<HTMLElement>('[data-mtool]')) {
      const t = b.querySelector('span');
      const nav = ui.toolNav.querySelector<HTMLElement>(`.tool[data-tool="${b.dataset.mtool}"]`);
      if (t && nav) t.textContent = (on ? nav.dataset.labelSimple : nav.dataset.labelPro) ?? '';
    }
    refreshEmpty();
  }

  /* ---------- 塗った所の表示(目の絵) ---------- */

  const eyeSvg = ui.simpleEye.querySelector('svg')!;
  function refreshEye(): void {
    const name: IconName = app.simpleOverlay ? 'eye' : 'eyeOff';
    if (eyeSvg.dataset.sicon !== name) { eyeSvg.dataset.sicon = name; eyeSvg.innerHTML = ICONS[name]; }
  }

  /* ---------- 画像が無いときの案内 ---------- */

  function refreshEmpty(): void {
    const show = app.simpleUi && !app.doc;
    root.classList.toggle('no-doc', show);
    if (ui.emptyStart.hidden === !show) return;
    ui.emptyStart.hidden = !show;
  }

  /* ---------- 自動揺れの帯 ---------- */

  const chipSvg = ui.chipToggle.querySelector('svg')!;
  function refreshChip(): void {
    const l = app.activeLayer, auto = app.project.autoSwing.enabled;
    // 3面図では左上が正面の図にかかるので出さない
    ui.swingChip.hidden = !l || app.view.multi;
    if (!l) return;
    // 揺れを一時停止している間は、波の絵も止める
    ui.swingChip.classList.toggle('still', app.paused);
    // 揺れ方は選んでいるレイヤーのもの(複数を選んでいて違うときは、最後に押したレイヤーのもの)
    const name = l.physics.preset === 'custom' ? 'カスタム' : PRESETS[l.physics.preset].label;
    if (ui.chipName.textContent !== name) ui.chipName.textContent = name;
    ui.swingChip.classList.toggle('off', !auto);
    const ico: IconName = auto ? 'halt' : 'go';
    if (chipSvg.dataset.icon !== ico) {
      chipSvg.dataset.icon = ico;
      for (const [a, v] of [['fill', 'none'], ['stroke', 'currentColor'], ['stroke-width', '1.8']]) chipSvg.setAttribute(a, v);
      chipSvg.innerHTML = ICONS[ico];
    }
    ui.chipToggle.setAttribute('aria-label', auto ? '自動の揺れを止める' : '自動で揺らす');
  }
  // 名前を押すと、揺れの設定を出して光らせる
  ui.chipLabel.addEventListener('click', () => {
    app.setPanelClosed(false);
    deps.showSwing();
    const target = app.simpleUi ? ui.simplePanel : ui.pPreset.closest('section')!;
    target.scrollIntoView({ block: 'nearest' });
    target.classList.remove('flash');
    void target.offsetWidth; // 続けて押しても光り直すように
    target.classList.add('flash');
  });

  app.on('view', () => { applyMode(); refreshEye(); refreshChip(); });
  app.on('active', refreshChip);
  app.on('file', () => { refreshEmpty(); refreshChip(); });
  app.on('tabs', refreshEmpty);
  app.store.on('replace', () => { refreshEmpty(); refreshChip(); });
  app.store.on('layers', refreshChip);
  app.store.on('layer', refreshChip);
  app.store.on('project', ({ keys }) => { if (keys.includes('autoSwing')) refreshChip(); });
  app.history.on('change', refreshChip);
  applyMode(); refreshEye(); refreshChip(); refreshEmpty();
}
