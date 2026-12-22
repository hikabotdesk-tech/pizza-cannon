/** タイトル画面のデモ走行とテストで使う簡易オートパイロット: 前方の車・危険物・通行人を避ける(車道だけを走る) */
import { pedestrianAt } from '../core/stages.ts';
import type { Sim } from './sim.ts';

export function steerAround(sim: Sim): number {
  let target = 0;
  const cars = sim.stage.gimmicks.filter((g) => g.type === 'car' && g.s - sim.s > -3 && g.s - sim.s < 30);
  if (cars.length > 0) {
    const lanes = [-4.4, -2.2, 0, 2.2, 4.4];
    const free = lanes.filter((l) => cars.every((c) => Math.abs(l - c.x) > 2.0));
    free.sort((a, b) => Math.abs(a - sim.x) - Math.abs(b - sim.x));
    target = free[0] ?? 0;
  }
  if (sim.remaining < 45) target = sim.stage.matX;
  // 進路上に危険物があるときだけ、空いている車線へ逃げる
  const ahead = sim.stage.gimmicks.filter((g) => (g.type === 'car' || g.type === 'barrel') && g.s - sim.s > -3 && g.s - sim.s < 30);
  const blocked = (lane: number) => ahead.some((g) => Math.abs(lane - g.x) <= 2.0);
  if (ahead.some((g) => g.type === 'barrel') && blocked(target)) {
    const free = [-4.4, -2.2, 0, 2.2, 4.4].filter((l) => !blocked(l));
    free.sort((a, b) => Math.abs(a - sim.x) - Math.abs(b - sim.x));
    target = free[0] ?? target;
  }
  // 到着する頃に通行人がいる場所を避ける
  const walkers = sim.pedestrians
    .filter((p) => p.s - sim.s > -2 && p.s - sim.s < 26)
    .map((p) => ({ now: p, then: pedestrianAt(p.spec, sim.pedClock + Math.max(0, p.s - sim.s) / Math.max(8, sim.speed)) }));
  const gap = (lane: number) =>
    Math.min(
      9,
      ...walkers.map((w) => Math.min(Math.abs(lane - w.then.x), Math.abs(lane - w.now.x) + 0.6)),
      ...ahead.map((g) => Math.abs(lane - g.x) - 0.4),
    );
  if (walkers.length > 0 && gap(target) < 2) {
    const lanes = [-5.4, -4.4, -2.2, 0, 2.2, 4.4, 5.4];
    const free = lanes.filter((l) => gap(l) >= 2).sort((a, b) => Math.abs(a - sim.x) - Math.abs(b - sim.x));
    target = free[0] ?? lanes.sort((a, b) => gap(b) - gap(a))[0]!;
  }
  return Math.max(-1, Math.min(1, (target - sim.x) * 0.6));
}
