export async function finishFixture(close, checks, primaryError) {
  const errors = [];
  for (const step of [close, ...checks]) {
    try {
      await step();
    } catch (error) {
      errors.push(error);
    }
  }
  if (!errors.length) return;
  if (primaryError) {
    console.error("Additional fixture failures:", ...errors);
    return;
  }
  throw new AggregateError(errors, "Fixture cleanup or diagnostic checks failed");
}
