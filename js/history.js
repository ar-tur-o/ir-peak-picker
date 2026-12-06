// Undo / redo for one piece of state.
//
// A History watches something it can read and write as a JSON string. Whenever a change
// has finished (a drag ended, typing paused), the app calls commit(): the state as it was
// before the change goes on the undo stack. Undo and redo just swap snapshots around.

const { reactive } = window.Vue;

export class History {
  constructor({ read, write, limit = 200 }) {
    this.read = read;
    this.write = write;
    this.limit = limit;
    this.stacks = reactive({ undo: [], redo: [] }); // reactive so buttons can enable/disable
    this.current = read();
  }

  get canUndo() { return this.stacks.undo.length > 0; }
  get canRedo() { return this.stacks.redo.length > 0; }

  /** Record a finished change. Does nothing if the state is unchanged. */
  commit() {
    const now = this.read();
    if (now === this.current) return;
    this.stacks.undo.push(this.current);
    if (this.stacks.undo.length > this.limit) this.stacks.undo.shift();
    this.stacks.redo.length = 0;
    this.current = now;
  }

  undo() {
    this.commit();
    if (!this.canUndo) return;
    this.stacks.redo.push(this.current);
    this.restore(this.stacks.undo.pop());
  }

  redo() {
    this.commit();
    if (!this.canRedo) return;
    this.stacks.undo.push(this.current);
    this.restore(this.stacks.redo.pop());
  }

  /** Forget everything, e.g. when a new image is loaded. */
  reset() {
    this.stacks.undo.length = 0;
    this.stacks.redo.length = 0;
    this.current = this.read();
  }

  restore(snapshot) {
    this.current = snapshot;
    this.write(snapshot);
  }
}
