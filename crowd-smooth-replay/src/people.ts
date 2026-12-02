import { maxPeople, minPeople } from "./tracks.ts";

export const peopleInput = document.querySelector<HTMLInputElement>("#people")!;
const total = document.querySelector<HTMLOutputElement>("#people-count")!;

export function enablePeople(update: (count: number) => void) {
  peopleInput.min = String(minPeople);
  peopleInput.max = String(maxPeople);
  peopleInput.addEventListener("input", () => {
    const count = peopleInput.valueAsNumber;
    update(count);
    total.value = String(count);
  });
  peopleInput.disabled = false;
}
