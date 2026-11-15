// The phone's back gesture leaves the app when the page has no history to go back
// through. So every open sheet, and being on any tab but the first, puts one entry in
// the history, and "back" undoes the newest of them. One more entry sits under those:
// going back past it only warns, and it is the back after that which leaves.

type Layer = { close: () => void };

const layers: Layer[] = [];
// How many of our own entries are below the page's current place in the history
let depth = 0;
let guarded = false;
// history.back() from the app itself (a sheet closed by its own button) fires popstate
// too; these are the ones that are not the person going back
let ownPops = 0;
let started = false;
let onLastBack: () => void = () => {};

function push() {
  depth += 1;
  history.pushState({ alsDepth: depth }, '');
}

function armGuard() {
  if (guarded) return;
  guarded = true;
  push();
}

function onPopState(event: PopStateEvent) {
  if (ownPops > 0) {
    ownPops -= 1;
    return;
  }
  const target = Number((event.state as { alsDepth?: number } | null)?.alsDepth) || 0;
  if (target > depth) {
    // Forward, into a sheet that is already closed: there is nothing to show, step back
    ownPops += 1;
    history.go(depth - target);
    return;
  }
  for (; depth > target; depth -= 1) {
    const top = layers.pop();
    if (top) top.close();
    else if (guarded) {
      guarded = false;
      onLastBack();
      // Carrying on with the app puts the guard back. The entry has to be added from a
      // touch: Chrome skips history entries that a page adds on its own.
      window.addEventListener('pointerdown', armGuard, { once: true, capture: true });
    }
  }
}

// lastBack runs when a back finds nothing left to undo. The history is set up on the
// first call only, so React running the effect twice in development changes nothing.
export function watchBack(lastBack: () => void): () => void {
  onLastBack = lastBack;
  if (!started) {
    started = true;
    // The app places its own scroll; a restored one would jump the page under a sheet
    history.scrollRestoration = 'manual';
    // A reload keeps the history, so the page can already be standing on one of our
    // entries. If a sheet was open at the time, step down to the entry under them all.
    depth = Number((history.state as { alsDepth?: number } | null)?.alsDepth) || 0;
    guarded = depth > 0;
    if (depth > 1) {
      ownPops += 1;
      history.go(1 - depth);
      depth = 1;
    }
    armGuard();
  }
  window.addEventListener('popstate', onPopState);
  return () => window.removeEventListener('popstate', onPopState);
}

// Registers something back should undo. The returned function is for when it was
// undone some other way (the sheet's own close button), and gives the entry back.
export function pushBackLayer(close: () => void): () => void {
  const layer: Layer = { close };
  layers.push(layer);
  push();
  return () => {
    const index = layers.indexOf(layer);
    if (index === -1) return; // back already took it
    layers.splice(index, 1);
    depth -= 1;
    ownPops += 1;
    history.back();
  };
}
