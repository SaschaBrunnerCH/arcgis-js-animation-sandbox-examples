import { effects, isEffectId } from "./presets.ts";
import thumbnails from "./effect-thumbnails.json";
import type { EffectId } from "./presets.ts";

const previews: Partial<Record<EffectId, string>> = thumbnails;

export function mountEffectPicker(select: HTMLSelectElement, trigger: HTMLButtonElement, list: HTMLElement) {
  if (typeof list.showPopover !== "function") return;
  const label = select.labels?.[0];
  const value = trigger.querySelector("span");
  if (!label || !value) throw new Error("Missing effect picker label.");

  const rows: HTMLDivElement[] = [];
  for (const optgroup of select.querySelectorAll("optgroup")) {
    const group = document.createElement("div");
    const heading = document.createElement("div");
    heading.className = "effect-group-label";
    heading.id = `effect-group-${list.childElementCount}`;
    heading.textContent = optgroup.label;
    group.setAttribute("role", "group");
    group.setAttribute("aria-labelledby", heading.id);
    group.append(heading);
    for (const option of optgroup.querySelectorAll("option")) {
      if (!isEffectId(option.value)) throw new Error(`Unknown effect: ${option.value}.`);
      const row = document.createElement("div");
      row.id = `effect-option-${option.value}`;
      row.className = "effect-option";
      row.dataset.value = option.value;
      row.setAttribute("role", "option");
      const preview = previews[option.value];
      if (preview) {
        const thumbnail = document.createElement("span");
        thumbnail.className = "effect-thumbnail";
        thumbnail.setAttribute("aria-hidden", "true");
        thumbnail.style.backgroundImage = `url("data:image/webp;base64,${preview}")`;
        row.append(thumbnail);
      }
      const content = document.createElement("span");
      const title = document.createElement("strong");
      title.textContent = option.label;
      const summary = document.createElement("small");
      summary.textContent = effects[option.value].description;
      content.append(title, summary);
      row.append(content);
      group.append(row);
      rows.push(row);
    }
    list.append(group);
  }

  let active: HTMLDivElement | undefined;
  let search = "";
  let typedAt = 0;
  const isOpen = () => list.matches(":popover-open");
  const close = () => { if (isOpen()) list.hidePopover(); };

  const updateSelection = () => {
    value.textContent = select.value === "jpeg" ? "JPEG Glitch" : select.selectedOptions[0].label;
    for (const row of rows) row.setAttribute("aria-selected", String(row.dataset.value === select.value));
  };

  function highlight(row: HTMLDivElement, scroll: boolean) {
    if (active !== row) {
      active?.removeAttribute("data-active");
      row.dataset.active = "";
      active = row;
      trigger.setAttribute("aria-activedescendant", row.id);
    }
    if (scroll) {
      const item = row.getBoundingClientRect();
      const panel = list.getBoundingClientRect();
      if (item.top < panel.top + 6) list.scrollTop += item.top - panel.top - 6;
      if (item.bottom > panel.bottom - 6) list.scrollTop += item.bottom - panel.bottom + 6;
    }
  }

  function position() {
    if (!isOpen()) return;
    const { left, top, bottom } = trigger.getBoundingClientRect();
    const viewportHeight = window.innerHeight;
    if (bottom < 0 || top > viewportHeight) {
      close();
      return;
    }
    const width = Math.min(384, window.innerWidth - 16);
    const above = top > 8 && top > viewportHeight - bottom;
    const edge = above ? top - 4 : bottom + 4;
    list.style.width = `${width}px`;
    list.style.left = `${Math.max(8, Math.min(left, window.innerWidth - 8 - width))}px`;
    list.style.top = above ? "auto" : `${edge}px`;
    list.style.bottom = above ? `${viewportHeight - edge}px` : "auto";
    list.style.maxHeight = `${Math.max(0, Math.min(400, (above ? edge : viewportHeight - edge) - 8))}px`;
  }

  function choose(row: HTMLDivElement) {
    if (!row.dataset.value || select.matches(":disabled")) return;
    if (select.value !== row.dataset.value) {
      select.value = row.dataset.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    close();
    trigger.focus();
  }

  function eventRow(event: Event) {
    const node = event.target;
    return node instanceof Element ? rows.find(row => row.contains(node)) : undefined;
  }

  trigger.addEventListener("keydown", event => {
    const { key } = event;
    if (!isOpen()) {
      if (["ArrowDown", "ArrowUp"].includes(key)) {
        event.preventDefault();
        trigger.click();
      }
      return;
    }
    if (key === "Tab") {
      close();
      return;
    }
    const index = active ? rows.indexOf(active) : 0;
    let target: HTMLDivElement | undefined;
    if (key === "ArrowDown") target = rows[Math.min(index + 1, rows.length - 1)];
    else if (key === "ArrowUp") target = rows[Math.max(index - 1, 0)];
    else if (key === "Home") target = rows[0];
    else if (key === "End") target = rows.at(-1);
    else if (key === "Escape") close();
    else if (key === "Enter" || key === " ") {
      if (active) choose(active);
    } else if (key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const now = performance.now();
      search = (now - typedAt < 600 ? search : "") + key.toLowerCase();
      typedAt = now;
      const start = search.length === 1 ? index + 1 : index;
      target = [...rows.slice(start), ...rows.slice(0, start)].find(row =>
        row.querySelector("strong")?.textContent?.toLowerCase().startsWith(search));
    } else return;
    event.preventDefault();
    if (target) highlight(target, true);
  });
  list.addEventListener("pointermove", event => {
    const row = eventRow(event);
    if (row && event.pointerType !== "touch") highlight(row, false);
  });
  list.addEventListener("click", event => {
    const row = eventRow(event);
    if (row) choose(row);
  });
  list.addEventListener("beforetoggle", event => {
    if (event.newState === "open") {
      if (select.matches(":disabled")) {
        event.preventDefault();
        return;
      }
      trigger.setAttribute("aria-expanded", "true");
      const selected = rows.find(row => row.dataset.value === select.value) ?? rows[0];
      highlight(selected, false);
      return;
    }
    trigger.setAttribute("aria-expanded", "false");
    trigger.removeAttribute("aria-activedescendant");
    active?.removeAttribute("data-active");
    active = undefined;
    search = "";
  });
  list.addEventListener("toggle", () => {
    position();
    if (isOpen() && active) highlight(active, true);
  });
  window.addEventListener("resize", position);
  window.addEventListener("scroll", position, { passive: true });
  select.addEventListener("change", updateSelection);
  updateSelection();
  label.htmlFor = trigger.id;
  select.hidden = true;
  trigger.hidden = false;
  return close;
}
