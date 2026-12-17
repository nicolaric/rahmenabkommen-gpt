/**
 * The shape another language's resources must have: exactly the keys of the
 * source language (`typeof en`), with a string at every leaf. Use as
 * `export default { … } satisfies Translations<typeof en>` so a missing or
 * extra key fails type-checking.
 */
export type Translations<T> = {
  [K in keyof T]: T[K] extends string ? string : Translations<T[K]>;
};

/**
 * `Translations<T>` for a language with the CLDR `many` plural category
 * (French, Italian, Spanish: 1 000 000). i18next does not fall back from
 * `_many` to `_other`, so every `_other` key needs a `_many` sibling.
 */
export type TranslationsWithMany<T> = {
  [K in keyof T]: T[K] extends string ? string : TranslationsWithMany<T[K]>;
} & {
  [K in keyof T as K extends `${infer Base}_other`
    ? `${Base}_many`
    : never]: string;
};
