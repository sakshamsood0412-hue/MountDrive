import { SETTINGS } from '../settings.js';

export function createControls(onCameraChange, onRestart, onPause, onUserGesture) {
  const held = { forward: false, brake: false, left: false, right: false };
  const keyMap = {
    KeyW: 'forward', ArrowUp: 'forward',
    KeyS: 'brake', ArrowDown: 'brake',
    KeyA: 'left', ArrowLeft: 'left',
    KeyD: 'right', ArrowRight: 'right',
  };
  const pointerBindings = [];
  const actionBindings = [];

  function clearHeld() {
    for (const key of Object.keys(held)) held[key] = false;
    for (const { button } of pointerBindings) button.classList.remove('is-active');
  }

  function restart() {
    clearHeld();
    onUserGesture?.();
    onRestart?.();
  }

  function togglePause() {
    clearHeld();
    onUserGesture?.();
    onPause?.();
  }

  function keyDown(event) {
    const control = keyMap[event.code];
    if (control) {
      held[control] = true;
      if (!event.repeat) onUserGesture?.();
      event.preventDefault();
    }
    if (event.code === 'KeyC' && !event.repeat) {
      onCameraChange?.();
      event.preventDefault();
    }
    if (event.code === 'KeyR' && !event.repeat) {
      restart();
      event.preventDefault();
    }
    if ((event.code === 'KeyP' || event.code === 'Escape') && !event.repeat) {
      togglePause();
      event.preventDefault();
    }
  }

  function keyUp(event) {
    const control = keyMap[event.code];
    if (control) {
      held[control] = false;
      event.preventDefault();
    }
  }

  function onWindowBlur() {
    clearHeld();
  }

  window.addEventListener('keydown', keyDown, { passive: false });
  window.addEventListener('keyup', keyUp, { passive: false });
  window.addEventListener('blur', onWindowBlur);

  if (SETTINGS.ui.showTouchControls) {
    const touchMap = { accelerate: 'forward', brake: 'brake', left: 'left', right: 'right' };
    document.querySelectorAll('[data-control]').forEach((button) => {
      const action = touchMap[button.dataset.control];
      if (!action) return;
      const press = (event) => {
        event.preventDefault();
        held[action] = true;
        button.classList.add('is-active');
        onUserGesture?.();
        try { button.setPointerCapture?.(event.pointerId); } catch { /* capture is optional */ }
      };
      const release = (event) => {
        event.preventDefault();
        held[action] = false;
        button.classList.remove('is-active');
      };
      button.addEventListener('pointerdown', press);
      button.addEventListener('pointerup', release);
      button.addEventListener('pointercancel', release);
      button.addEventListener('lostpointercapture', release);
      button.addEventListener('contextmenu', preventContextMenu);
      pointerBindings.push({ button, press, release });
    });
  }

  function preventContextMenu(event) { event.preventDefault(); }

  document.querySelectorAll('[data-action]').forEach((button) => {
    const action = button.dataset.action;
    let handler;
    if (action === 'restart') handler = restart;
    else if (action === 'pause') handler = togglePause;
    else if (action === 'resume') handler = togglePause;
    else if (action === 'camera') handler = onCameraChange;
    if (!handler) return;
    button.addEventListener('click', handler);
    actionBindings.push({ button, handler });
  });

  return {
    getInput: () => ({ ...held }),
    clearHeld,
    dispose() {
      clearHeld();
      window.removeEventListener('keydown', keyDown);
      window.removeEventListener('keyup', keyUp);
      window.removeEventListener('blur', onWindowBlur);
      for (const { button, press, release } of pointerBindings) {
        button.removeEventListener('pointerdown', press);
        button.removeEventListener('pointerup', release);
        button.removeEventListener('pointercancel', release);
        button.removeEventListener('lostpointercapture', release);
        button.removeEventListener('contextmenu', preventContextMenu);
      }
      for (const { button, handler } of actionBindings) button.removeEventListener('click', handler);
    },
  };
}
