export type TextCase =
  | "uppercase"
  | "lowercase"
  | "title"
  | "sentence"
  | "camel"
  | "snake"
  | "kebab";

export function convertTextCase(text: string, mode: TextCase): string {
  const lowercase = text.toLowerCase();
  switch (mode) {
    case "uppercase":
      return text.toUpperCase();
    case "lowercase":
      return lowercase;
    case "title":
      return lowercase.replace(/(?:^|\s)\S/g, (character) => character.toUpperCase());
    case "sentence":
      return lowercase.replace(
        /(^\s*|[.!?]\s+)(\p{L})/gu,
        (_, prefix, letter: string) => prefix + letter.toUpperCase(),
      );
    default: {
      const words =
        text
          .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
          .toLowerCase()
          .match(/[\p{L}\p{N}]+/gu) ?? [];
      if (mode === "snake") return words.join("_");
      if (mode === "kebab") return words.join("-");
      return words
        .map((word, index) => (index === 0 ? word : word[0].toUpperCase() + word.slice(1)))
        .join("");
    }
  }
}
