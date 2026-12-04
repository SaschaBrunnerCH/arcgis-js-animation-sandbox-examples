import "./style.css";
import { watch } from "@arcgis/core/core/reactiveUtils.js";
import { bookmarks } from "./bookmarks.ts";
import type { Dimension, Shot } from "./bookmarks.ts";
import { config } from "./configuration.ts";
import { EffectPlayer } from "./effect-player.ts";
import { jump, navigateWithin, NavigationTimeout, waitForView } from "./jump.ts";
import { effectIds, effects, isEffectId } from "./presets.ts";
import type { EffectId } from "./presets.ts";
import { openView } from "./views.ts";
import type { BookmarkView } from "./views.ts";

function required<T extends HTMLElement>(id: string, type: { new(): T }): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) throw new Error(`Missing #${id}.`);
  return element;
}

const byId = (id: string) => required(id, HTMLElement);
const stage = byId("view");
const frames = required("frames", HTMLDivElement);
const fieldset = required("settings", HTMLFieldSetElement);
const effect = required("effect", HTMLSelectElement);
const dimension = required("dimension", HTMLSelectElement);
const duration = required("duration", HTMLInputElement);
const status = byId("status");
const viewWait = byId("view-wait");
const actions = byId("actions");
const effectPlayer = new EffectPlayer(frames);
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const views = new Map<Dimension, BookmarkView>();
const settleTimeout = { "2d": 5000, "3d": 15000 };
const starting: Shot = { dimension: config.dimension, place: config.initial };
let current = starting;
let activeView: BookmarkView;
let creditWatch: ReturnType<typeof watch> | undefined;
let running = false;
let mounted = false;

document.title = config.title;
byId("title").textContent = config.title;
byId("eyebrow").textContent = config.eyebrow;
byId("description").textContent = config.description;
byId("dimension-control").hidden = config.mode !== "lab";
byId("duration-control").hidden = config.mode !== "lab";
byId("glitch-note").hidden = config.mode !== "lab";
byId("landmark").hidden = config.mode !== "handoff";

const allowed: EffectId[] = config.mode === "lab" ? effectIds : ["cut", "crossfade", "tiles"];
const families = new Map<string, HTMLOptGroupElement>();
for (const id of allowed) {
  const { label, family } = effects[id];
  if (!families.has(family)) {
    const group = document.createElement("optgroup");
    group.label = family;
    effect.append(group);
    families.set(family, group);
  }
  families.get(family)?.append(new Option(label, id));
}
effect.value = "crossfade";
duration.addEventListener("input", () => { byId("seconds").textContent = `${Number(duration.value).toFixed(2)} s`; });

const nextLabPlace = () => current.place === "lepelenburg" ? "domplein" : "lepelenburg";
const labJumpLabel = () => `Play ${bookmarks[current.place].label} → ${bookmarks[nextLabPlace()].label}`;

function refresh() {
  const { place, dimension: mode } = current;
  stage.dataset.place = place;
  stage.dataset.dimension = mode;
  byId("place").textContent = bookmarks[place].label;
  byId("view-mode").textContent = mode === "2d" ? "2D map" : "3D scene";
  dimension.value = mode;
  for (const button of actions.querySelectorAll<HTMLButtonElement>("button[data-place]")) {
    button.setAttribute("aria-pressed", String(button.dataset.place === place));
  }
  if (config.mode === "handoff") {
    const toggle = byId("handoff");
    toggle.textContent = mode === "2d" ? "Reveal Domplein in 3D" : "Return to the 2D map";
  }
  if (config.mode === "lab") byId("replay").textContent = labJumpLabel();
}

function watchCredits({ view }: BookmarkView, mode: Dimension) {
  creditWatch?.remove();
  const footer = byId("credits");
  creditWatch = watch(() => {
    const credits = view.attributionItems.map(item => item.text.trim()).filter(Boolean);
    if (mode === "3d") credits.unshift("Utrecht mesh: Kavel10 and Esri Nederland");
    return [...new Set(credits)].join(" · ") || "Basemap: Esri and contributors";
  }, (text) => { footer.textContent = text; }, { initial: true });
}

function reportError(error: unknown) {
  console.error("Could not complete the viewpoint jump.", error);
  status.textContent = mounted ? "Could not load the requested view. Try again."
    : "Could not open the preview. Check your connection and reload.";
  stage.dataset.phase = "error";
}

function selectView(shot: Shot) {
  return navigateWithin(settleTimeout[shot.dimension], async signal => {
    const host = required(shot.dimension, HTMLDivElement);
    const mountedView = views.get(shot.dimension);
    let pending: HTMLElement | undefined;
    const discard = () => pending?.remove();
    signal.addEventListener("abort", discard, { once: true });
    try {
      const next = mountedView ?? await openView(shot.dimension, element => {
        signal.throwIfAborted();
        pending = element;
        pending.inert = true;
        host.append(pending);
      }, signal);
      signal.throwIfAborted();
      await next.show(shot.place, signal);
      signal.throwIfAborted();
      const changed = activeView !== next;
      activeView = next;
      current = shot;
      if (mounted) stage.dataset.live = shot.dimension;
      if (changed) watchCredits(next, shot.dimension);
      views.set(shot.dimension, next);
      return next;
    } catch (error) {
      discard();
      throw error;
    } finally {
      signal.removeEventListener("abort", discard);
    }
  });
}

async function capture() {
  const image = new Image();
  image.alt = "";
  image.src = await activeView.capture();
  await image.decode();
  return image;
}

async function show(frame: HTMLImageElement) {
  frames.replaceChildren(frame);
  frames.hidden = false;
  // Give the browser a paint opportunity before the live camera moves.
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
}

function clear() {
  frames.hidden = true;
  frames.replaceChildren();
}

function showWait(message: string) {
  viewWait.textContent = status.textContent = message;
  viewWait.hidden = false;
}

async function blit(target: Shot, action: "jump" | "switch-view" = "jump") {
  if (!mounted || running) return;
  running = true;
  fieldset.disabled = true;
  stage.dataset.phase = "capturing";
  delete stage.dataset.result;
  const selected = effect.value;
  const motion = new AbortController();
  const stopMotion = () => {
    if (reducedMotion.matches) motion.abort();
  };
  stopMotion();
  reducedMotion.addEventListener("change", stopMotion);
  const direct = () => action === "switch-view" || selected === "cut" || motion.signal.aborted || reducedMotion.matches;
  try {
    if (!isEffectId(selected) || !allowed.includes(selected)) throw new Error("Unrecognized effect.");
    showWait(`Loading ${bookmarks[target.place].label}…`);
    const result = await jump({
      capture, show, clear, cut: direct,
      async navigate() { await selectView(target); },
      settle: () => waitForView(activeView.view, settleTimeout[target.dimension]),
      async animate(after, before) {
        if (selected === "crossfade" && config.mode !== "lab") {
          await effectPlayer.fade(after, motion.signal);
          return;
        }
        const transition = effects[selected].create();
        if (!transition) throw new Error("No transitioning effect selected.");
        await effectPlayer.play(before, after, transition, config.mode === "lab" ? Number(duration.value) : .8, motion.signal);
      },
      phase(phase) {
        stage.dataset.phase = phase;
        if (phase === "revealing") {
          viewWait.hidden = true;
          status.textContent = `Playing ${effects[selected].label}…`;
        }
      },
    });
    stage.dataset.result = result;
    status.textContent = result === "settle-timeout" ? "Destination still loading. Revealed the live view."
      : result === "snapshot-unavailable" ? "Snapshot unavailable. Revealed the live view."
      : result === "effect-unavailable" ? "Effect unavailable. Revealed the live view."
        : result === "cut" && (motion.signal.aborted || reducedMotion.matches) ? "Direct cut · reduced motion." : "Ready for another jump.";
  } catch (error) {
    if (error instanceof NavigationTimeout) {
      console.warn("Timed out opening the requested view.", error);
      stage.dataset.result = "navigation-timeout";
      status.textContent = "The destination took too long to open. Kept the previous view. Try again.";
    } else {
      reportError(error);
    }
  } finally {
    reducedMotion.removeEventListener("change", stopMotion);
    viewWait.hidden = true;
    refresh();
    if (stage.dataset.phase !== "error") stage.dataset.phase = "ready";
    running = false;
    fieldset.disabled = false;
  }
}

function addButton(label: string, action: () => void) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", action);
  actions.append(button);
  return button;
}

if (config.mode === "jump") {
  for (const place of ["overview", "domplein", "lepelenburg"] as const) {
    const button = addButton(bookmarks[place].label, () => {
      if (current.place !== place) void blit({ place, dimension: current.dimension });
    });
    button.dataset.place = place;
  }
} else if (config.mode === "handoff") {
  addButton("Reveal Domplein in 3D", () => void blit({ place: "domplein",
    dimension: current.dimension === "2d" ? "3d" : "2d" })).id = "handoff";
} else {
  addButton(labJumpLabel(), () => void blit({ place: nextLabPlace(), dimension: current.dimension })).id = "replay";
  dimension.addEventListener("change", () => {
    const mode = dimension.value;
    if ((mode === "2d" || mode === "3d") && mode !== current.dimension) {
      void blit({ place: current.place, dimension: mode }, "switch-view");
    }
  });
}

window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  creditWatch?.remove();
  effectPlayer.destroy();
});

async function start() {
  stage.dataset.phase = "loading";
  try {
    const first = await selectView(starting);
    const stable = await waitForView(first.view, settleTimeout[starting.dimension]);
    stage.dataset.live = starting.dimension;
    mounted = true;
    refresh();
    status.textContent = stable ? "Choose a jump to begin." : "The view is still loading.";
    stage.dataset.phase = "ready";
    fieldset.disabled = false;
  } catch (error) {
    reportError(error);
  } finally {
    viewWait.hidden = true;
  }
}

void start();
