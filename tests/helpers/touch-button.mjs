export async function touchButton(locator, distance = 0) {
  await locator.waitFor({ state: "visible" });
  return locator.evaluate((button, dx) => {
    for (const type of ["touchstart", "touchend"]) {
      const touch = { clientX: type === "touchend" ? dx : 0, clientY: 0 };
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperties(event, {
        touches: { value: type === "touchend" ? [] : [touch] },
        changedTouches: { value: [touch] },
      });
      button.dispatchEvent(event);
    }
  }, distance);
}
