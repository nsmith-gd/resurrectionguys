// VR for the night plot (WebXR, three.js r160 core: renderer.xr). One build: the same page as Play.
//   - an "Enter VR" button on the night plot. A browser only starts VR from a click, so it's a button.
//     No WebXR or no headset: the button says so, a message explains, and the flat plot carries on.
//   - in the headset you stand where the crew body stands, at its eye height (BODY.eye), whatever your
//     real height ('local' reference space: the headset's start pose is the crew's eyes).
//   - left stick walks where you look (head-relative, through the game's own walking and collisions),
//     right stick snap-turns 30 degrees about your head.
//   - fps / frame ms floats over the left wrist.
// ?vrsim: no headset needed. The same rig drawn twice, one view per eye side by side (a stereo
// mirror), with the left wrist raised into view, for checks and captures.
import * as THREE from 'three';

const SNAP = THREE.MathUtils.degToRad(30);
const IPD = 0.064;
const DEAD = 0.15;

export function setupVR({ renderer, scene, camera, player, eyeHeight, sim = false }) {
  const dolly = new THREE.Group(); // the crew's head: player position at eye height, turned by snap turns
  dolly.name = 'VRDolly';
  scene.add(dolly);
  const head = new THREE.PerspectiveCamera(72, 1, 0.05, 200); // three.js poses the eyes relative to its parent
  dolly.add(head);
  const vr = { presenting: false, sim, turn: player.yaw, stick: { f: 0, r: 0 }, ms: 0, fps: 0, status: '', dolly, head };

  // Hands: small blocks where the controllers are, and the wrist readout on the left one.
  const handMat = new THREE.MeshLambertMaterial({ color: 0xc8b89a, flatShading: true });
  const hands = {};
  for (const side of ['left', 'right']) {
    const g = new THREE.Group(); g.name = `VRHand-${side}`; g.visible = false;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.09, 0.11), handMat); m.position.z = 0.03; g.add(m);
    hands[side] = g;
  }
  const wc = document.createElement('canvas'); wc.width = 256; wc.height = 128;
  const wctx = wc.getContext('2d'), wtex = new THREE.CanvasTexture(wc);
  wtex.colorSpace = THREE.SRGBColorSpace;
  const wrist = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.06), new THREE.MeshBasicMaterial({ map: wtex, transparent: true, depthTest: false, fog: false }));
  wrist.name = 'WristReadout'; wrist.renderOrder = 10;
  wrist.position.set(0, 0.06, 0.04); wrist.rotation.x = -1.0; // over the back of the wrist, tilted toward the eyes
  hands.left.add(wrist);
  vr.wrist = wrist;
  function drawWrist() {
    const over = vr.ms > 1000 / 72;
    wctx.clearRect(0, 0, 256, 128);
    wctx.fillStyle = 'rgba(11,16,38,0.78)'; wctx.fillRect(0, 0, 256, 128);
    wctx.fillStyle = over ? '#ffb070' : '#e8f0ff'; wctx.font = 'bold 44px monospace';
    wctx.fillText(`${Math.round(vr.fps)} fps`, 12, 52);
    wctx.font = '30px monospace'; wctx.fillText(`${vr.ms.toFixed(1)} ms`, 12, 100);
    wtex.needsUpdate = true;
  }
  drawWrist();

  // Message line and the Enter VR button.
  const msg = Object.assign(document.createElement('div'), { id: 'vrmsg' });
  Object.assign(msg.style, { position: 'fixed', left: '50%', top: '120px', transform: 'translateX(-50%)', zIndex: 21, maxWidth: '640px', textAlign: 'center',
    color: '#fff', font: '600 16px system-ui, sans-serif', textShadow: '0 1px 3px #000', pointerEvents: 'none' });
  document.body.append(msg);
  let msgTimer = 0;
  function say(text, secs = 8) { msg.textContent = text; clearTimeout(msgTimer); msgTimer = setTimeout(() => { if (msg.textContent === text) msg.textContent = ''; }, secs * 1000); }
  vr.say = say;
  const btn = Object.assign(document.createElement('button'), { id: 'entervr', textContent: 'Enter VR' });
  Object.assign(btn.style, { position: 'fixed', left: '50%', bottom: '28px', transform: 'translateX(-50%)', zIndex: 21, padding: '10px 26px',
    font: 'bold 18px system-ui, sans-serif', color: '#0b1026', background: '#f2a144', border: '0', borderRadius: '4px', cursor: 'pointer' });
  document.body.append(btn);
  const noVR = (why) => { btn.textContent = 'VR: no headset'; btn.style.background = '#6b6f80'; btn.dataset.state = 'none'; vr.status = 'no headset'; btn.title = why; };

  // Head-relative walking: the plot's own step() reads player.stick and walks along player.yaw.
  function headYaw() {
    const d = new THREE.Vector3(); (vr.presenting ? renderer.xr.getCamera() : camera).getWorldDirection(d);
    return Math.atan2(-d.x, -d.z);
  }
  function snapTurn(dir) { // about the head: the view doesn't swing round the room
    const hp = new THREE.Vector3(); head.getWorldPosition(hp);
    vr.turn += dir * SNAP; dolly.rotation.y = vr.turn; dolly.updateMatrixWorld(true);
    const np = new THREE.Vector3(); head.getWorldPosition(np);
    player.pos.x -= np.x - hp.x; player.pos.z -= np.z - hp.z;
  }
  vr.snapTurn = snapTurn;

  let snapped = false, lastT = 0, readT = 0;
  // Called every frame by the plot before it steps the game. Sticks -> player.stick and yaw; frame time.
  vr.beforeStep = (now) => {
    if (!vr.presenting && !vr.sim) return;
    const ms = lastT ? now - lastT : 16.7; lastT = now;
    vr.ms = vr.ms ? vr.ms + (ms - vr.ms) * 0.1 : ms; vr.fps = 1000 / vr.ms;
    if (now - readT > 250) { readT = now; drawWrist(); }
    if (!vr.presenting) return;
    let mx = 0, my = 0, tx = 0;
    for (const src of renderer.xr.getSession()?.inputSources ?? []) {
      const a = src.gamepad?.axes; if (!a) continue;
      const x = a.length >= 4 ? a[2] : a[0], y = a.length >= 4 ? a[3] : a[1];
      if (src.handedness === 'left') { mx = x; my = y; } else if (src.handedness === 'right') tx = x;
    }
    player.stick = Math.hypot(mx, my) > DEAD ? { f: -my, r: mx } : null;
    if (Math.abs(tx) > 0.6 && !snapped) { snapped = true; snapTurn(-Math.sign(tx)); } else if (Math.abs(tx) < 0.3) snapped = false;
    player.yaw = headYaw(); // walking and the crew body follow where you look
  };
  // After the game step: the dolly follows the crew's feet at eye height.
  vr.afterStep = () => {
    if (!vr.presenting) return;
    dolly.position.set(player.pos.x, player.pos.y + eyeHeight, player.pos.z);
    dolly.rotation.y = vr.turn;
  };

  // Controllers: three.js gives grips by index; which hand each is comes with 'connected'.
  for (let i = 0; i < 2; i++) {
    const grip = renderer.xr.getControllerGrip(i);
    grip.addEventListener('connected', (e) => { const h = hands[e.data.handedness]; if (h) { grip.add(h); h.visible = true; } });
    grip.addEventListener('disconnected', () => { for (const c of [...grip.children]) grip.remove(c); });
    dolly.add(grip);
  }

  async function enter() {
    if (btn.dataset.state !== 'ready') { say(btn.title || 'No VR headset found, so you\'re in the normal flat plot.'); return; }
    try {
      const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] });
      renderer.xr.enabled = true;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the flat view's look (its pixel pass shows the colours unconverted)
      renderer.xr.setReferenceSpaceType('local'); // start pose = the crew's eyes
      await renderer.xr.setSession(session);
      vr.presenting = true; vr.turn = player.yaw; vr.afterStep();
      document.exitPointerLock?.();
      btn.textContent = 'Exit VR';
      session.addEventListener('end', () => {
        vr.presenting = false; renderer.xr.enabled = false; player.stick = null; renderer.outputColorSpace = THREE.SRGBColorSpace;
        btn.textContent = 'Enter VR'; vr.onExit?.(); say('VR ended: back in the flat plot.');
      });
      vr.onEnter?.();
    } catch (err) {
      say(`Couldn't start VR (${err.message || err}), so you're in the normal flat plot.`, 12);
    }
  }
  btn.addEventListener('click', (e) => {
    e.stopPropagation(); e.preventDefault();
    if (vr.presenting) renderer.xr.getSession()?.end(); else enter();
  });
  btn.addEventListener('mousedown', (e) => e.stopPropagation());

  if (sim) {
    btn.textContent = 'VR sim (no headset)'; btn.dataset.state = 'sim'; vr.status = 'sim';
    scene.add(camera); // the wrist rides on the flat camera so it shows in both eyes
    camera.add(hands.left); hands.left.visible = true;
    hands.left.position.set(-0.11, -0.17, -0.4); hands.left.rotation.set(0.9, 0.35, 0.15);
    say('VR sim (no headset): one view per eye, side by side, wrist readout raised into view.');
  } else if (!navigator.xr) {
    noVR('This browser has no WebXR.');
    say('No VR here: this browser has no WebXR. Open this page in a VR headset\'s browser (e.g. Meta Quest Browser) or in Chrome/Edge on a PC with a headset and its runtime running. The flat plot works as usual.', 12);
  } else {
    btn.dataset.state = 'checking'; btn.textContent = 'Enter VR…';
    navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
      if (ok) { btn.dataset.state = 'ready'; btn.textContent = 'Enter VR'; vr.status = 'ready'; }
      else { noVR('The browser found no VR headset.'); say('No VR headset found, so you\'re in the normal flat plot. Connect a headset (and start its runtime), then reload.', 12); }
    }).catch(() => noVR('The browser couldn\'t check for a headset.'));
  }

  // Stereo sim: two views from the flat camera, half the IPD each side, side by side.
  const eyeCam = new THREE.PerspectiveCamera();
  vr.renderSim = () => {
    const w = renderer.domElement.width, h = renderer.domElement.height, half = Math.floor(w / 2);
    renderer.setRenderTarget(null); renderer.setScissorTest(true);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // match the flat view, as in the headset
    renderer.setClearColor(0x000000); renderer.clear();
    for (let i = 0; i < 2; i++) {
      eyeCam.copy(camera, false); eyeCam.aspect = half / h; eyeCam.updateProjectionMatrix();
      eyeCam.position.copy(camera.position); eyeCam.quaternion.copy(camera.quaternion); eyeCam.translateX((i - 0.5) * IPD);
      eyeCam.updateMatrixWorld(true);
      renderer.setViewport(i * half, 0, half, h); renderer.setScissor(i * half, 0, half, h);
      renderer.render(scene, eyeCam);
    }
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
  };
  return vr;
}
