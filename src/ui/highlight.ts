export type TokenClass =
  'tag' | 'attr' | 'str' | 'num' | 'kw' | 'com' | 'type' | 'prop' | 'punc' | 'var' | 'plain';
export interface Token {
  text: string;
  cls: TokenClass;
}
export type Language = 'html' | 'scss' | 'css' | 'typescript';

type Rule = [RegExp, TokenClass];

const RULES: Record<Language, Rule[]> = {
  html: [
    [/<!--[\s\S]*?-->/y, 'com'],
    [/\{\{[\s\S]*?\}\}/y, 'var'],
    [/<\/?[A-Za-z][\w-]*/y, 'tag'],
    [/\/?>/y, 'tag'],
    [/@(?:for|if|else|switch|case|default|empty)\b/y, 'kw'],
    [/"[^"]*"|'[^']*'/y, 'str'],
    [/[*[(]?[A-Za-z][\w-]*[\])]?(?==)/y, 'attr'],
    [/[=]/y, 'punc'],
  ],
  typescript: [
    [/\/\/[^\n]*|\/\*[\s\S]*?\*\//y, 'com'],
    [/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/y, 'str'],
    [/@[A-Za-z]\w*/y, 'attr'],
    [
      /\b(?:import|from|export|class|interface|readonly|const|let|new|implements|extends|standalone|true|false|void|null|undefined|async|await|return|if|else|private|public|protected)\b/y,
      'kw',
    ],
    [/\b(?:string|number|boolean|unknown|any)\b/y, 'type'],
    [/\b[A-Z][A-Za-z0-9]*\b/y, 'type'],
    [/\b\d+(?:\.\d+)?\b/y, 'num'],
    [/[{}()[\];:,.<>=]/y, 'punc'],
  ],
  scss: [
    [/\/\/[^\n]*|\/\*[\s\S]*?\*\//y, 'com'],
    [/'[^']*'|"[^"]*"/y, 'str'],
    [/--[\w-]+/y, 'var'],
    [/#[0-9a-fA-F]{3,8}\b/y, 'num'],
    [/-?\d*\.?\d+(?:px|rem|em|%|deg|fr)?\b/y, 'num'],
    [/\b(?:var|rgba?|linear-gradient|radial-gradient|repeat|calc)(?=\()/y, 'kw'],
    [/[a-z-]+(?=\s*:(?!:))(?=[^{}]*;)/y, 'prop'],
    [/[.&][\w&-]*(?:::?[\w-]+)?|:host|\*(?:::\w+)?/y, 'tag'],
    [/[{}();:,]/y, 'punc'],
  ],
  css: [],
};
RULES.css = RULES.scss;

/** Splits source into lines of tokens. Output is rendered with textContent only. */
export function highlight(source: string, language: Language): Token[][] {
  const rules = RULES[language];
  const lines: Token[][] = [[]];
  const push = (text: string, cls: TokenClass): void => {
    const parts = text.split('\n');
    parts.forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) {
        const line = lines[lines.length - 1] as Token[];
        const last = line[line.length - 1];
        if (last && last.cls === cls) last.text += part;
        else line.push({ text: part, cls });
      }
    });
  };
  let pos = 0;
  while (pos < source.length) {
    let matched = false;
    for (const [re, cls] of rules) {
      re.lastIndex = pos;
      const m = re.exec(source);
      if (m && m[0].length > 0) {
        push(m[0], cls);
        pos += m[0].length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      push(source.charAt(pos), 'plain');
      pos += 1;
    }
  }
  if (lines.length > 1 && (lines[lines.length - 1] as Token[]).length === 0) lines.pop();
  return lines;
}
