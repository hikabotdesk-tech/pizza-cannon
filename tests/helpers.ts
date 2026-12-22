import { Sim, type Input } from '../src/sim/sim.ts';
import type { Stage } from '../src/core/stages.ts';
import { steerAround } from '../src/sim/autopilot.ts';
import { judge } from '../src/core/scoring.ts';

/** offset: 予測着地点がマットの何m手前に来たら CANNON するか。null なら CANNON しない */
export function autopilot(offset: number | null): (sim: Sim) => Input {
  return (sim) => {
    const landing = offset !== null && sim.remaining < 60 ? sim.predictLanding() : null;
    return {
      steer: steerAround(sim),
      boost: false,
      bail: landing !== null && !landing.over && landing.s >= sim.stage.matS + offset!,
    };
  };
}

/** 玄関から before m 手前の地点で CANNON する */
export function bailAt(before: number): (sim: Sim) => Input {
  return (sim) => ({ steer: steerAround(sim), boost: false, bail: sim.remaining <= before });
}

/** 予測リングが緑(delivered)か赤(bullseye)か */
export function ringIsHot(sim: Sim): boolean {
  const { zone } = sim.predictLanding();
  return zone === 'bullseye' || zone === 'delivered';
}

/** CANNON せずに走り、リングが緑/赤になる残り距離を集める */
export function hotDistances(stage: Stage, boost: boolean): number[] {
  const sim = new Sim(stage, 1);
  const out: number[] = [];
  while (sim.phase === 'riding') {
    sim.step(1 / 60, { steer: steerAround(sim), boost: boost && sim.remaining < 120, bail: false });
    if (sim.phase === 'riding' && sim.remaining > 0 && sim.remaining < 75 && ringIsHot(sim)) out.push(sim.remaining);
  }
  return out;
}

/** 残り before m を切ってから、リングが緑/赤の瞬間に CANNON する */
export function bailOnHot(before: number, boost = false): (sim: Sim) => Input {
  return (sim) => ({
    steer: steerAround(sim),
    boost: boost && sim.remaining < 120,
    bail: sim.phase === 'riding' && sim.remaining <= before && ringIsHot(sim),
  });
}

export function runToEnd(stage: Stage, seed: number, control: (sim: Sim) => Input) {
  const sim = new Sim(stage, seed);
  for (let i = 0; i < 60 * 60 && sim.phase !== 'settled'; i++) {
    sim.step(1 / 60, control(sim));
    sim.drainEvents();
  }
  const result = judge({
    boxes: sim.landings(),
    tricks: sim.tricks,
    crashed: sim.crashed,
    riderOnRoof: sim.riderOnRoof,
    shocked: sim.shocked,
    time: sim.time,
    parTime: stage.parTime,
  });
  const boxes = sim.pizzas.map((p) => (p ? (-p.position.z - stage.matS).toFixed(1) : '-')).join(',');
  const summary = `bailS=${sim.bailS.toFixed(1)} t=${sim.time.toFixed(1)} boxes=${boxes}`;
  return { sim, result, summary };
}
