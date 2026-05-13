// 取り消し（Undo）管理
const UndoManager = (() => {
  const MAX = 20;
  const stack = [];
  let _onUpdate = null;

  function setOnUpdate(fn) { _onUpdate = fn; }

  function push(undoFn) {
    stack.push(undoFn);
    if (stack.length > MAX) stack.shift();
    _onUpdate?.();
  }

  function undo() {
    if (!stack.length) return;
    stack.pop()();
    _onUpdate?.();
  }

  function clear() { stack.length = 0; _onUpdate?.(); }
  function canUndo() { return stack.length > 0; }

  return { setOnUpdate, push, undo, clear, canUndo };
})();
