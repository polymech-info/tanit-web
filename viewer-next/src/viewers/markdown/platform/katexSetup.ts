/**
 * Register KaTeX chemistry macros (`\ce`, `\pu`) before rehype-katex or MathBlock render.
 * Must be a side-effect import — not lazy/async.
 */
import "katex/contrib/mhchem";
