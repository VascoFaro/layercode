export interface ViewAttr {
  name: string;
  /** null renders a boolean attribute. */
  value: string | null;
  /** 'static' values are escaped; 'binding' values are generator-built Angular expressions. */
  kind: 'static' | 'binding';
}

export interface ViewElement {
  type: 'element';
  tag: string;
  irId: string;
  classes: string[];
  attrs: ViewAttr[];
  children: ViewNode[];
  /** Renders as a void element (e.g. input, img, hr). */
  void: boolean;
}

export interface ViewText {
  type: 'text';
  text: string;
}

export interface ViewInterpolation {
  type: 'interp';
  expr: string;
}

export interface ViewBreak {
  type: 'br';
}

export interface ViewRepeat {
  type: 'repeat';
  itemVar: string;
  listExpr: string;
  /** Tracking expression for control-flow blocks: `$index` or `row.field`. */
  track: string;
  /** Name of the tracking method used by `*ngFor`; absent when tracking by index. */
  trackFn?: string;
  /** Template variable that is true on odd rows, for alternating row styles. */
  oddVar?: string;
  children: ViewNode[];
}

export type ViewNode = ViewElement | ViewText | ViewInterpolation | ViewBreak | ViewRepeat;

export type Decl = [property: string, value: string];

export interface StyleRule {
  /** Class name without the dot. */
  className: string;
  /** Optional pseudo-element/state suffix, e.g. "::placeholder". */
  suffix: string;
  decls: Decl[];
}
