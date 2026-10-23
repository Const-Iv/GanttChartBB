'use strict';

const MAX_AST_DEPTH = 128;
const MAX_AST_NODES = 65536;

const fail = (kind, detail) => {
  const error = new RangeError(`braces: AST ${detail}`);
  error.code = `ERR_BRACES_AST_${kind}`;
  throw error;
};

const checkDepth = depth => {
  if (depth > MAX_AST_DEPTH) fail('DEPTH', `depth exceeds ${MAX_AST_DEPTH}`);
};

const checkNodes = count => {
  if (count > MAX_AST_NODES) fail('NODES', `node count exceeds ${MAX_AST_NODES}`);
};

// Follow child edges only: parsed parent/prev links normally point back into the tree.
const validate = ast => {
  const stack = [{ node: ast, depth: 0, exit: false }];
  const active = new Set();
  let count = 1;

  while (stack.length > 0) {
    const { node, depth, exit } = stack.pop();
    if (exit) {
      active.delete(node);
      continue;
    }
    if (!node || typeof node !== 'object') {
      throw new TypeError('braces: AST nodes must be objects');
    }
    if (node.value !== undefined && typeof node.value !== 'string') {
      throw new TypeError('braces: AST node value must be a string');
    }
    checkDepth(depth);
    if (active.has(node)) fail('CYCLE', 'child cycle detected');
    active.add(node);
    stack.push({ node, depth, exit: true });

    // expand also walks parent links, including caller-supplied links outside this subtree.
    const parents = new Set([node]);
    let parent = node.parent;
    let parentDepth = 0;
    while (parent) {
      if (parents.has(parent)) fail('CYCLE', 'parent cycle detected');
      parents.add(parent);
      checkDepth(++parentDepth);
      parent = parent.parent;
    }

    if (node.nodes) {
      if (!Array.isArray(node.nodes)) throw new TypeError('braces: AST nodes must be arrays');
      count += node.nodes.length;
      checkNodes(count);
      for (let index = node.nodes.length - 1; index >= 0; index--) {
        stack.push({ node: node.nodes[index], depth: depth + 1, exit: false });
      }
    }
  }
};

module.exports = { validate, checkDepth, checkNodes };
