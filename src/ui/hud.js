import { SETTINGS } from '../settings.js';

export function createHud(cameraController) {
  const speedEl = document.getElementById('speed');
  const speedFill = document.getElementById('speed-fill');
  const gearEl = document.getElementById('gear');
  const cameraName = document.getElementById('camera-name');
  const distanceEl = document.getElementById('distance');
  const distanceFill = document.getElementById('mission-progress-fill');
  const fuelFill = document.getElementById('fuel-fill');
  const fuelValue = document.getElementById('fuel-value');
  const fpsEl = document.getElementById('fps');
  const finish = document.getElementById('finish-screen');
  const finishTitle = document.getElementById('finish-title');
  const finishTime = document.getElementById('finish-time');
  const finishTopSpeed = document.getElementById('finish-top-speed');
  const pauseScreen = document.getElementById('pause-screen');
  const pauseButton = document.getElementById('pause-button');
  const audioButton = document.getElementById('audio-toggle');
  const touchControls = document.querySelector('.touch-controls');
  if (!SETTINGS.ui.showFPS) fpsEl.style.display = 'none';
  if (!SETTINGS.ui.showTouchControls) touchControls.style.display = 'none';

  let shownFinish = false;
  let isPaused = false;

  function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
  }

  return {
    update(speedMps, _carPosition, fps, mission, vehicleState = null) {
      const kmh = Math.abs(speedMps) * 3.6;
      speedEl.textContent = Math.round(kmh).toString().padStart(3, '0');
      speedFill.style.width = `${Math.min(100, kmh / 230 * 100)}%`;
      gearEl.textContent = vehicleState?.gear < 0 ? 'R'
        : vehicleState?.gear > 0 ? String(vehicleState.gear)
          : (speedMps < -0.5 ? 'R' : kmh < 1 ? 'N' : String(Math.min(6, Math.max(1, Math.floor(kmh / 34) + 1))));
      cameraName.textContent = cameraController.getModeLabel();

      const remainingKm = mission.distanceRemaining / 1000;
      distanceEl.textContent = `${remainingKm.toFixed(2)} km`;
      distanceFill.style.width = `${Math.min(100, mission.distanceTravelled / SETTINGS.mission.distanceMetres * 100)}%`;
      fuelFill.style.width = `${mission.fuel}%`;
      fuelValue.textContent = `${Math.ceil(mission.fuel)}%`;
      fuelFill.classList.toggle('fuel-low', mission.fuel < 22);
      fuelValue.classList.toggle('fuel-value-low', mission.fuel < 22);

      if (SETTINGS.ui.showFPS && Number.isFinite(fps)) fpsEl.textContent = `${Math.round(fps)} FPS`;

      if (mission.status !== 'running' && !shownFinish) {
        shownFinish = true;
        finish.classList.add('is-visible');
        finishTitle.textContent = mission.status === 'won' ? 'PUMP REACHED' : 'OUT OF FUEL';
        finish.querySelector('.finish-kicker').textContent = mission.status === 'won' ? 'MISSION COMPLETE' : 'MISSION FAILED';
        finishTime.textContent = formatTime(mission.elapsed);
        finishTopSpeed.textContent = `${Math.round(mission.topSpeed)} km/h`;
      }
      if (mission.status === 'running' && shownFinish) {
        shownFinish = false;
        finish.classList.remove('is-visible');
      }
    },
    setPaused(value) {
      isPaused = Boolean(value);
      pauseScreen.classList.toggle('is-visible', isPaused);
      pauseButton.textContent = isPaused ? 'RESUME' : 'PAUSE';
      pauseButton.setAttribute('aria-label', isPaused ? 'Resume driving' : 'Pause driving');
    },
    setAudioMuted(value) {
      const muted = Boolean(value);
      audioButton.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
      audioButton.setAttribute('aria-pressed', String(!muted));
      audioButton.setAttribute('aria-label', muted ? 'Enable game audio' : 'Mute game audio');
      audioButton.classList.toggle('is-muted', muted);
    },
    isPaused: () => isPaused,
  };
}
