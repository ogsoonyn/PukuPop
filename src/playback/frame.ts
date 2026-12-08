/**
 * 1フレームの物理の組み立てのうち、編集アプリ(App)と再生専用の部品(Player、src/player)で同じになる所。
 * App は、ここの関数の間に編集アプリだけの処理(「揺らす」ツールの量・操作の記録・計測・溜めたウェイトの転送など)を
 * 今までどおりの順番で差し込む。1フレームを丸ごと1つの関数にすると App の都合がここへ漏れるので、小さい単位にとどめている。
 *
 * 1フレームの並び(App.frame と Player で同じ):
 *   advanceSwing(物理を進め、刻みごとに LoopPlayback.step か ViewFeed.feed で入力を入れる → 揺れを Stage へ)
 *   → (App だけ: ウェイトの転送) → LoopPlayback.applyRig → Stage.render
 */
import { wrapAngle, type AutoSwing, type CameraState, type Document, type Layer, type Vec3 } from '../model/project';
import type { PhysicsWorld } from '../physics/world';
import type { StageSwing } from './stageSwing';

/**
 * 物理の準備。画像を差し替えたら呼ぶ。正規化座標の 1 が何ピクセルか(画像の長辺 / 2)と、レイヤーの重心の求め方
 * (StageSwing.centerOf)を物理へ渡す
 */
export function preparePhysics(world: PhysicsWorld, doc: Document, centerOf: (l: Layer) => { x: number; y: number }): void {
  world.unitPx = Math.max(doc.image.width, doc.image.height) / 2;
  world.centerOf = centerOf;
}

/**
 * 再生していないときに、今の視点を物理へ入れる(刻みごとに呼ぶ)。平行移動・回転・ズームの勢いで揺れる。
 * offset は注視点に足す量で、編集アプリの「揺らす」ツールで振った分(カメラを画像に付けたまま振る)
 */
export function feedView(world: PhysicsWorld, cam: CameraState, offset?: Vec3): void {
  const s = offset ?? ZERO;
  world.viewTarget = { x: cam.target.x + s.x, y: cam.target.y + s.y, z: cam.target.z + s.z };
  world.viewAngles = { yaw: cam.yaw, pitch: cam.pitch, roll: cam.roll, zoom: cam.zoom };
}

const ZERO: Vec3 = { x: 0, y: 0, z: 0 };

/**
 * 視点を刻みごとに物理へ入れるとき、1フレームの間の刻みへ、前のフレームの視点から今の視点までを割り振る。
 * 視点(とマウス・指の動き)は描画フレームごとにしか変わらないので、そのまま入れると、1フレームに何刻みも進むとき
 * 最初の刻みで一度に動き、残りの刻みでは止まった、階段のような動きになる。フレームの間隔がばらつくと(重い描画で
 * コマが落ちると)揺れが乱れるので、間をつないでならす。最後の刻みでは今の視点そのものになる。
 * 視点が飛んだとき(world.viewCut)・前のフレームの視点が無いときは、つながずに今の視点を入れる
 */
export class ViewFeed {
  private prev: { cam: CameraState; offset: Vec3 } | null = null;
  private readonly cur: CameraState = { fov: 0, yaw: 0, pitch: 0, roll: 0, zoom: 1, target: { x: 0, y: 0, z: 0 } };
  private readonly off: Vec3 = { x: 0, y: 0, z: 0 };

  /**
   * f(このフレームの刻みのうち何番目か、0〜1)の時点の視点を物理へ入れ、その視点を返す(返す値は次の呼び出しで書き換わる)。
   * offset は注視点に足す量(編集アプリの「揺らす」ツールで振った分)
   */
  feed(world: PhysicsWorld, cam: CameraState, f: number, offset?: Vec3): CameraState {
    // 視点が飛んだ(測り直す)ときは、飛ぶ前の視点からつながない
    if (world.viewCut) this.prev = null;
    const s = offset ?? ZERO, p = f >= 1 ? null : this.prev, c = this.cur, o = this.off;
    if (p) {
      const a = p.cam, lerp = (x: number, y: number) => x + (y - x) * f;
      c.fov = cam.fov;
      // 向き(yaw)は回した分を足し続ける量なのでそのままつなぎ、傾き(roll)は -π〜π に丸めた量なので短い向きにつなぐ
      c.yaw = lerp(a.yaw, cam.yaw);
      c.pitch = lerp(a.pitch, cam.pitch);
      c.roll = wrapAngle(a.roll + wrapAngle(cam.roll - a.roll) * f);
      c.zoom = a.zoom * Math.pow(cam.zoom / a.zoom, f);
      c.target.x = lerp(a.target.x, cam.target.x); c.target.y = lerp(a.target.y, cam.target.y); c.target.z = lerp(a.target.z, cam.target.z);
      o.x = lerp(p.offset.x, s.x); o.y = lerp(p.offset.y, s.y); o.z = lerp(p.offset.z, s.z);
    } else {
      c.fov = cam.fov; c.yaw = cam.yaw; c.pitch = cam.pitch; c.roll = cam.roll; c.zoom = cam.zoom; c.target.x = cam.target.x; c.target.y = cam.target.y; c.target.z = cam.target.z;
      o.x = s.x; o.y = s.y; o.z = s.z;
    }
    feedView(world, c, o);
    // このフレームの最後の刻みで、次のフレームのつなぎの元にする
    if (f >= 1) this.prev = { cam: { ...cam, target: { ...cam.target } }, offset: { ...s } };
    return c;
  }

  /** つなぎの元を捨てる(ループ再生で、視点の代わりに記録を入れた刻みのあと) */
  reset(): void { this.prev = null; }
}

/**
 * 物理を dt 秒進め、揺れを Stage へ当てる(画像全体のずれもならして入れる)。
 * beforeStep は刻みごとの入力(ループ再生中は LoopPlayback.step、そうでなければ ViewFeed.feed など)。引数はこのフレームの刻みのうち何番目か(0〜1)
 * 自動揺らしの設定は、毎フレーム今のプロジェクトのものを物理へ渡す(切り替え・お気に入りの適用をすぐ効かせる)
 */
export function advanceSwing(dt: number, world: PhysicsWorld, swing: StageSwing, autoSwing: AutoSwing, doc: Document, beforeStep: (f: number) => void): void {
  world.autoSwing = autoSwing;
  world.advance(dt, doc.layers, beforeStep);
  swing.applySwing(world, doc);
  swing.showBase(dt, world, doc); // ライブ表示の画像全体のずれ(applySwing の後)
}
