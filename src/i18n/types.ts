export type Locale = "en" | "zh";

type Join<K extends string, P extends string> = `${K}.${P}`;

export type DotPaths<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : T[K] extends Record<string, unknown>
      ? Join<K, DotPaths<T[K]>>
      : never;
}[keyof T & string];

export type TranslateFn<T> = <K extends DotPaths<T>>(
  key: K,
  params?: Record<string, string | number>,
) => string;
