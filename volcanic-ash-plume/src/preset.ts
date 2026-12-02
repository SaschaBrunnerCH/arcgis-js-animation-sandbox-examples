import type { PlumeStyle } from "./emitter.ts";

const vent = [14.996107, 37.750804] as const;
const lavaFork = [14.998837, 37.748741] as const;
const burst = { period: 3.8, duration: 0.54 };

export const preset = {
  source: vent,
  camera: { longitude: 15.05, latitude: 37.7, height: 3250, heading: 319, tilt: 63, fov: 76 },
  style: {
    interval: 0.045,
    lifetime: 6.4,
    drift: [75, 20],
    rise: 275,
    spread: 72,
    diameter: [120, 690],
    color: [[0.28, 0.23, 0.21], [0.25, 0.25, 0.27]],
    opacity: 0.37,
  } satisfies PlumeStyle,
  ashBurst: {
    interval: 0.044,
    lifetime: 6.8,
    burst,
    drift: [110, 30],
    rise: 455,
    fall: 24,
    spread: 88,
    diameter: [220, 990],
    color: [[0.29, 0.24, 0.22], [0.23, 0.23, 0.25]],
    opacity: 0.62,
  } satisfies PlumeStyle,
  ejecta: {
    interval: 0.017,
    lifetime: 2.7,
    burst,
    drift: [27, 8],
    rise: 890,
    fall: 375,
    spread: 420,
    diameter: [74, 46],
    diameterScale: [0.38, 1.25],
    color: [[0.32, 0.23, 0.19], [0.24, 0.23, 0.23]],
    opacity: 1,
    fadeIn: false,
  } satisfies PlumeStyle,
  ventGlow: {
    interval: 0.025,
    lifetime: 0.85,
    burst,
    drift: [12, 4],
    rise: 330,
    spread: 60,
    diameter: [300, 75],
    color: [[1, 0.69, 0.20], [0.85, 0.17, 0.025]],
    opacity: 0.89,
  } satisfies PlumeStyle,
  lavaRoute: [
    vent,
    [14.996339, 37.750418],
    [14.99681, 37.750017],
    [14.997051, 37.749612],
    [14.997546, 37.749185],
    [14.998056, 37.748968],
    lavaFork,
    [14.999631, 37.748513],
    [15.000464, 37.748256],
    [15.00134, 37.74798],
    [15.002107, 37.747631],
    [15.002107, 37.746716],
    [15.002107, 37.74486],
    [15.002701, 37.743912],
    [15.002703, 37.742965],
    [15.003306, 37.741999],
    [15.003919, 37.741015],
    [15.004545, 37.740008],
    [15.00538, 37.73885],
    [15.0062, 37.73768],
    [15.00712, 37.73647],
    [15.00784, 37.73516],
    [15.00883, 37.73389],
    [15.00957, 37.73256],
    [15.01038, 37.7314],
  ] as const,
  lavaBranch: [
    lavaFork,
    [14.999837, 37.748934],
    [15.000956, 37.749435],
    [15.002689, 37.749936],
    [15.00446, 37.750443],
    [15.006281, 37.750507],
    [15.008819, 37.750616],
    [15.0101, 37.75072],
    [15.0117, 37.75091],
    [15.0133, 37.75134],
    [15.0148, 37.75198],
    [15.01648, 37.75246],
    [15.01810, 37.75275],
    [15.01978, 37.75292],
  ] as const,
};

const profiles = ["style", "ashBurst", "ventGlow", "ejecta"] as const;
type EruptionStyles = Record<(typeof profiles)[number], PlumeStyle>;

export function createEruptionStyles() {
  const styles: EruptionStyles = {
    style: { ...preset.style },
    ashBurst: { ...preset.ashBurst },
    ventGlow: { ...preset.ventGlow },
    ejecta: { ...preset.ejecta },
  };
  return {
    styles,
    setControls(height: number, power: number) {
      for (const profile of profiles) {
        const base: PlumeStyle = preset[profile];
        const style = styles[profile];
        style.rise = base.rise * height;
        if (base.fall !== undefined) style.fall = base.fall * height;
        if (profile === "style") continue;
        style.spread = base.spread * power;
        if (profile !== "ejecta") {
          const scale = 0.5 + 0.5 * power;
          style.diameter = [base.diameter[0] * scale, base.diameter[1] * scale];
        }
      }
    },
  };
}
