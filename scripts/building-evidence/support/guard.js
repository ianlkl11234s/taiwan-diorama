// An unstable pitch intersection must discard the entire procedural mesh,
// never emit only the strips completed before the failed boolean operation.
export function optionalPitch(generate, report) {
  try {
    return generate();
  } catch (error) {
    if (!/^Unable to complete output ring/.test(error?.message)) throw error;
    report(error.message);
    return null;
  }
}
