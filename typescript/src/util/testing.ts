// TODO: what type is t?
export function multilineEqual(
  t: { match: (expected: string[], actual: string[]) => void },
  expected: string,
  actual: string,
) {
  t.match(
    expected
      .trim()
      .split('\n')
      .map((line) => line.trim()),
    actual
      .trim()
      .split('\n')
      .map((line) => line.trim()),
  );
}
