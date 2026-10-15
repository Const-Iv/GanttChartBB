# GanttBB guarded braces

This is a local source fork of **micromatch/braces 3.0.3**, distributed under the
unaltered MIT license in `LICENSE`. Original author: Jon Schlinkert.

- Upstream repository: https://github.com/micromatch/braces
- Exact source archive: https://registry.npmjs.org/braces/-/braces-3.0.3.tgz
- Archive integrity from the original lockfile:
  `sha512-yQbXgO/OSZVD2IsiLlro+7Hf6Q18EJrKSEsdoMzKePKXct3gvD8oLcOQdIzGupr5Fj+EDe8gO/lxc1BzfMpxvA==`
- Security advisory: https://github.com/advisories/GHSA-vfj7-8cjw-p6xm

`lib/constants.js`, `lib/utils.js` and the license are unchanged upstream
sources. `index.js` only adds a lint pragma preserving CommonJS. `lib/parse.js`, `lib/compile.js`, `lib/expand.js` and
`lib/stringify.js` add the shared guard in `lib/validate.js`. This package has no
dependency on unpatched `braces` code or an alias of it.

The callable API, `create`, `parse`, `compile`, `expand`, `stringify`, existing
options, ranges, escaping and AST node/subtree support retain upstream behavior
for accepted input. Each parser push is bounded before parser-internal
stringification or unbalanced-input cleanup. Iterative entry validation precedes
the recursive compile/expand/stringify walkers; their recursive calls do not
revalidate the whole tree. It allows at most 128 AST edge levels and 65,536 node
visits, rejects child and parent cycles, and bounds expansion's parent walks.
Normal parser `parent`/`prev` backreferences remain supported. Limits are fixed
and cannot be disabled through options. Rejection throws a descriptive
`RangeError` with `ERR_BRACES_AST_DEPTH`, `ERR_BRACES_AST_NODES` or
`ERR_BRACES_AST_CYCLE`; malformed AST nodes throw `TypeError`.

These limits guard recursion, not the size of every possible Cartesian-product
expansion. Existing upstream `rangeLimit` remains unchanged. Replace this fork
with an official patched release after reviewing its advisory fix and passing
`scripts/braces-safe.test.ts`, glob-caller compatibility, clean-install graph
checks and the full project QA gates.
