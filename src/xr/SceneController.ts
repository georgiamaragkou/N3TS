import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { soundEngine } from '../audio/soundEngine';
import { createFoldingNet, drawNetThumbnailCanvas } from '../geometry/netFactory';
import { getSolidMeta, NETS_BY_SOLID, SOLIDS_CATALOG } from '../geometry/solidsCatalog';
import {
  AppScreen,
  AppSnapshot,
  FlowStep,
  FoldingNetInstance,
  NetProgressRecord,
  PredictionChoice,
  SolidId,
  XRSessionModeType,
} from '../geometry/types';
import { ClassroomEnvironment, createClassroomEnvironment } from './classroomEnv';
import {
  SpatialBanner,
  SpatialButton,
  SpatialInteractive,
  SpatialSlider,
  SpatialSolidMenuCard,
} from './SpatialUI';

const PROGRESS_STORAGE_KEY = 'anaptygmata_stereon_progress_v1';
const AUTO_FOLD_DURATION_SEC = 2.5; // Smooth 2.5s default fold animation
const SKY_BG_COLOR = 0xedf4fa;

// Stage-only scale bounds so zoomed nets never collide with flanking spatial panels or tray
const MIN_STAGE_SCALE = 0.65;
const MAX_STAGE_SCALE = 1.45;

// Reusable math helpers outside animation loop (zero GC)
const _tempMatrix = new THREE.Matrix4();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _localPoint = new THREE.Vector3();
const _handPos0 = new THREE.Vector3();
const _handPos1 = new THREE.Vector3();
const _camOffset = new THREE.Vector3();

interface TrayTileHandle {
  index: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  texture: THREE.CanvasTexture;
  geo: THREE.PlaneGeometry;
  mat: THREE.MeshBasicMaterial;
  baseY: number;
  interactive: SpatialInteractive;
}

export class SceneController {
  private container: HTMLElement;
  private onStateChange: (snapshot: AppSnapshot) => void;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private classroom: ClassroomEnvironment;
  private isSoftwareGl: boolean;

  private deskAnchor = new THREE.Group();
  private menuGroup = new THREE.Group();
  private exploreGroup = new THREE.Group();
  private stagePivot = new THREE.Group();
  private trayGroup = new THREE.Group();

  // 3D Spatial Menu (all 6 solids in a 3x2 curved grid with fast Lambert 3D previews)
  private menuBanner: SpatialBanner;
  private menuCards: SpatialSolidMenuCard[] = [];

  // 3D Spatial Explore UI
  private statusBanner: SpatialBanner;
  private predictPanelGroup = new THREE.Group();
  private btnPredictValid: SpatialButton;
  private btnPredictInvalid: SpatialButton;

  private foldPanelGroup = new THREE.Group();
  private btnAutoFold: SpatialButton;
  private btnReplay: SpatialButton;
  private foldSlider: SpatialSlider;

  private toolsPanelGroup = new THREE.Group();
  private btnZoomIn: SpatialButton;
  private btnZoomOut: SpatialButton;
  private btnRotate: SpatialButton;
  private btnReset: SpatialButton;
  private btnNextNet: SpatialButton;
  private btnMainMenu: SpatialButton;

  // Active on-demand folding net & 4 desk tray tiles
  private activeNet: FoldingNetInstance | null = null;
  private trayTiles: TrayTileHandle[] = [];

  // Raycasting & interaction state
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private hoveredItem: SpatialInteractive | null = null;
  private draggingSlider: SpatialSlider | null = null;
  private lastHoverRaycastTime = 0;

  // XR controllers & hand tracking
  private xrControllers: THREE.XRTargetRaySpace[] = [];
  private xrHands: THREE.XRHandSpace[] = [];
  private activeXRSliderController: THREE.Object3D | null = null;
  private pinchScalingActive = false;
  private pinchStartDist = 0;
  private pinchStartScale = 1;

  // Application state
  private screen: AppScreen = 'menu';
  private activeSolidId: SolidId | null = null;
  private activeNetIndex: number | null = null;
  private step: FlowStep = 'select';
  private prediction: PredictionChoice = null;
  private foldProgress = 0;
  private autoFoldElapsed = 0;
  private lastEmittedFoldPct = -1;
  private isAutoPlaying = false;
  private isAutoRotating = false;
  private scaleFactor = 1.0;
  private targetScaleFactor = 1.0;
  private feedbackTriggeredForCurrentNet = false;

  private xrMode: XRSessionModeType = 'inline';
  private xrSupport = { ar: false, vr: false };
  private xrStatusNotice: string | null = null;
  private currentXRSession: XRSession | null = null;
  private progress: Record<string, NetProgressRecord> = {};

  // Loop & cleanup tracking
  private clock = new THREE.Clock();
  private frameId = 0;
  private disposed = false;
  private maxAnisotropy = 2;

  constructor(container: HTMLElement, onStateChange: (snapshot: AppSnapshot) => void) {
    this.container = container;
    this.onStateChange = onStateChange;
    this.progress = this.loadProgress();

    this.isSoftwareGl = (() => {
      try {
        const probeCanvas = document.createElement('canvas');
        const gl = probeCanvas.getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    // Cap pixel ratio to 1.5 for smooth 60fps fill rate
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = false;
    this.renderer.xr.enabled = true;
    this.maxAnisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy() || 2);

    container.appendChild(this.renderer.domElement);

    // Lightweight scene (no fog, no PMREM envMap, pure fast Lambert lighting)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY_BG_COLOR);

    const hemiLight = new THREE.HemisphereLight(0xf8fbff, 0xd8c8b0, 1.15);
    this.scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 0.85);
    keyLight.position.set(1.2, 2.2, 1.5);
    this.scene.add(keyLight);

    // Camera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.05, 25);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;

    this.scene.add(this.deskAnchor);

    // Lightweight classroom desk & AR mat
    this.classroom = createClassroomEnvironment();
    this.deskAnchor.add(this.classroom.vrGroup);
    this.deskAnchor.add(this.classroom.arMatGroup);
    this.deskAnchor.add(this.classroom.contactShadow);

    this.stagePivot.position.set(0, 0, -0.02);
    this.exploreGroup.add(this.stagePivot);
    this.exploreGroup.add(this.trayGroup);

    this.deskAnchor.add(this.menuGroup);
    this.deskAnchor.add(this.exploreGroup);

    // 3D Spatial Main Menu (all 6 solids in a clean 3x2 curved grid)
    this.menuBanner = new SpatialBanner(0.68, 0.115, this.maxAnisotropy);
    this.menuBanner.group.position.set(0, 0.525, -0.16);
    this.menuBanner.setContent({
      kicker: 'Διαδραστικό Εργαστήριο Γεωμετρίας',
      title: 'Αναπτύγματα Στερεών',
      subtitle: 'Διάλεξε ένα από τα 6 στερεά για να εξερευνήσεις τα 4 αναπτύγματά του!',
      tone: 'neutral',
    });
    this.menuGroup.add(this.menuBanner.group);
    this.buildSpatialMainMenu();

    // 3D Spatial Workspace Controls
    this.statusBanner = new SpatialBanner(0.60, 0.115, this.maxAnisotropy);
    this.statusBanner.group.position.set(0, 0.335, -0.24);
    this.exploreGroup.add(this.statusBanner.group);

    // Predict Panel (Left-back, cleanly within desk framing)
    this.predictPanelGroup.position.set(-0.395, 0.185, -0.13);
    this.predictPanelGroup.rotation.y = 0.32;
    this.exploreGroup.add(this.predictPanelGroup);

    this.btnPredictValid = new SpatialButton({
      label: '✓ Φτιάχνει το στερεό',
      width: 0.23,
      height: 0.082,
      bgColor: '#10B981',
      hoverBgColor: '#059669',
      textColor: '#FFFFFF',
      borderColor: '#047857',
      fontSizePx: 20,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.makePrediction('valid'),
    });
    this.btnPredictValid.setBasePosition(0, 0.048, 0);
    this.predictPanelGroup.add(this.btnPredictValid.group);

    this.btnPredictInvalid = new SpatialButton({
      label: '✕ Δεν το φτιάχνει',
      width: 0.23,
      height: 0.082,
      bgColor: '#F59E0B',
      hoverBgColor: '#D97706',
      textColor: '#FFFFFF',
      borderColor: '#B45309',
      fontSizePx: 20,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.makePrediction('invalid'),
    });
    this.btnPredictInvalid.setBasePosition(0, -0.048, 0);
    this.predictPanelGroup.add(this.btnPredictInvalid.group);

    // Fold Panel (Left-back, shown after prediction)
    this.foldPanelGroup.position.set(-0.395, 0.185, -0.13);
    this.foldPanelGroup.rotation.y = 0.32;
    this.foldPanelGroup.visible = false;
    this.exploreGroup.add(this.foldPanelGroup);

    this.btnAutoFold = new SpatialButton({
      label: '▶ Αυτόματη Αργή Δίπλωση',
      width: 0.24,
      height: 0.068,
      bgColor: '#2563EB',
      hoverBgColor: '#1D4ED8',
      textColor: '#FFFFFF',
      borderColor: '#1E40AF',
      fontSizePx: 17,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.toggleAutoFold(),
    });
    this.btnAutoFold.setBasePosition(0, 0.082, 0);
    this.foldPanelGroup.add(this.btnAutoFold.group);

    this.btnReplay = new SpatialButton({
      label: '↺ Επανάληψη',
      width: 0.24,
      height: 0.054,
      bgColor: '#FFFFFF',
      hoverBgColor: '#EFF6FF',
      textColor: '#1E293B',
      borderColor: '#94A3B8',
      fontSizePx: 18,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.replayAutoFold(),
    });
    this.btnReplay.setBasePosition(0, 0.012, 0);
    this.foldPanelGroup.add(this.btnReplay.group);

    this.foldSlider = new SpatialSlider(
      0.24,
      0.08,
      (val) => this.setManualFold(val),
      this.maxAnisotropy
    );
    this.foldSlider.group.position.set(0, -0.068, 0);
    this.foldPanelGroup.add(this.foldSlider.group);

    // Spatial Tools Panel (Right-back, all 6 core tools kept intact & unclipped)
    this.toolsPanelGroup.position.set(0.395, 0.195, -0.13);
    this.toolsPanelGroup.rotation.y = -0.32;
    this.exploreGroup.add(this.toolsPanelGroup);

    const toolW = 0.21;
    const toolH = 0.046;
    const gap = 0.053;

    this.btnZoomIn = new SpatialButton({
      label: 'Μεγέθυνση (+)',
      width: toolW,
      height: toolH,
      fontSizePx: 16,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.adjustScale(0.15),
    });
    this.btnZoomIn.setBasePosition(0, gap * 2.5, 0);
    this.toolsPanelGroup.add(this.btnZoomIn.group);

    this.btnZoomOut = new SpatialButton({
      label: 'Σμίκρυνση (−)',
      width: toolW,
      height: toolH,
      fontSizePx: 16,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.adjustScale(-0.15),
    });
    this.btnZoomOut.setBasePosition(0, gap * 1.5, 0);
    this.toolsPanelGroup.add(this.btnZoomOut.group);

    this.btnRotate = new SpatialButton({
      label: '↻ Περιστροφή',
      width: toolW,
      height: toolH,
      fontSizePx: 16,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.toggleAutoRotate(),
    });
    this.btnRotate.setBasePosition(0, gap * 0.5, 0);
    this.toolsPanelGroup.add(this.btnRotate.group);

    this.btnReset = new SpatialButton({
      label: 'Επαναφορά',
      width: toolW,
      height: toolH,
      fontSizePx: 16,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.resetViewAndFold(),
    });
    this.btnReset.setBasePosition(0, -gap * 0.5, 0);
    this.toolsPanelGroup.add(this.btnReset.group);

    this.btnNextNet = new SpatialButton({
      label: 'Επόμενο Ανάπτυγμα →',
      width: toolW,
      height: toolH,
      bgColor: '#EFF6FF',
      hoverBgColor: '#DBEAFE',
      textColor: '#1D4ED8',
      borderColor: '#93C5FD',
      fontSizePx: 15,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.nextNet(),
    });
    this.btnNextNet.setBasePosition(0, -gap * 1.5, 0);
    this.toolsPanelGroup.add(this.btnNextNet.group);

    this.btnMainMenu = new SpatialButton({
      label: '⌂ Αρχικό Μενού',
      width: toolW,
      height: toolH,
      bgColor: '#F1F5F9',
      hoverBgColor: '#E2E8F0',
      textColor: '#0F172A',
      borderColor: '#94A3B8',
      fontSizePx: 16,
      maxAnisotropy: this.maxAnisotropy,
      onClick: () => this.goToMainMenu(),
    });
    this.btnMainMenu.setBasePosition(0, -gap * 2.5, 0);
    this.toolsPanelGroup.add(this.btnMainMenu.group);

    this.menuGroup.visible = true;
    this.exploreGroup.visible = false;
    this.classroom.contactShadow.visible = false;

    this.applyViewportSafeFraming(true);
    this.setupWebXRInputs();
    this.checkXRSupport();
    this.bindEvents();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (!this.disposed) this.redrawAllSpatialTextures();
      });
    }

    this.emitState();
    this.startLoop();
  }

  /**
   * Aspect-aware & zoom-safe camera framing:
   * Computes exact distance from vertical & horizontal FOV + safe HUD margins
   * so all 6 menu cards, the 4-net tray, and side spatial panels NEVER clip or go off-screen.
   */
  private applyViewportSafeFraming(snapCamera: boolean) {
    if (this.renderer.xr.isPresenting) return;

    const vFovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const tanHalfV = Math.tan(vFovRad / 2);
    const aspect = Math.max(0.55, this.camera.aspect);
    const tanHalfH = tanHalfV * aspect;

    if (this.screen === 'menu') {
      // Encloses menuBanner (y=0.58) down to bottom row cards (y=0.04) and width ±0.43m
      const boxW = 0.88;
      const boxH = 0.57;
      const safeHFraction = 0.63; // Leaves clean breathing room for top header & bottom solid strip
      const safeWFraction = 0.88;

      const distH = boxH / 2 / (tanHalfV * safeHFraction);
      const distW = boxW / 2 / (tanHalfH * safeWFraction);
      const baseDist = Math.max(distH, distW) + 0.10;

      // Target slightly below geometric center so cards sit comfortably above the bottom dock
      const targetX = 0;
      const targetY = 0.27;
      const targetZ = -0.14;

      this.controls.minDistance = baseDist * 0.84;
      this.controls.maxDistance = baseDist * 1.24;
      this.controls.minAzimuthAngle = -0.34;
      this.controls.maxAzimuthAngle = 0.34;
      this.controls.minPolarAngle = Math.PI * 0.34;
      this.controls.maxPolarAngle = Math.PI * 0.50;

      if (snapCamera) {
        this.controls.target.set(targetX, targetY, targetZ);
        this.camera.position.set(targetX, targetY + baseDist * 0.14, targetZ + baseDist);
        this.controls.update();
      } else {
        this.clampCameraDistanceToControls();
      }
    } else {
      // Encloses flanking spatial panels (±0.51m), statusBanner (y=0.39), and 4-net tray (z=+0.31)
      const boxW = 1.04;
      const boxH = 0.45;
      const safeHFraction = 0.62; // Keeps statusBanner below header and 4-net tray above bottom dock
      const safeWFraction = 0.88;

      const distH = boxH / 2 / (tanHalfV * safeHFraction);
      const distW = boxW / 2 / (tanHalfH * safeWFraction);
      const baseDist = Math.max(distH, distW) + 0.22;

      const targetX = 0;
      const targetY = 0.075;
      const targetZ = -0.02;

      this.controls.minDistance = Math.max(0.46, baseDist * 0.60);
      this.controls.maxDistance = baseDist * 1.28;
      this.controls.minAzimuthAngle = -Infinity;
      this.controls.maxAzimuthAngle = Infinity;
      this.controls.minPolarAngle = 0.12;
      this.controls.maxPolarAngle = Math.PI * 0.485;

      if (snapCamera) {
        this.controls.target.set(targetX, targetY, targetZ);
        this.camera.position.set(
          targetX,
          targetY + baseDist * 0.44,
          targetZ + baseDist * 0.89
        );
        this.controls.update();
      } else {
        this.clampCameraDistanceToControls();
      }
    }
  }

  private clampCameraDistanceToControls() {
    _camOffset.subVectors(this.camera.position, this.controls.target);
    const dist = _camOffset.length();
    if (dist > 1e-4) {
      const clamped = THREE.MathUtils.clamp(
        dist,
        this.controls.minDistance,
        this.controls.maxDistance
      );
      if (Math.abs(clamped - dist) > 1e-3) {
        _camOffset.setLength(clamped);
        this.camera.position.copy(this.controls.target).add(_camOffset);
      }
    }
    this.controls.update();
  }

  private buildSpatialMainMenu() {
    const spacingX = 0.28;
    SOLIDS_CATALOG.forEach((solid, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = (col - 1) * spacingX;
      const y = row === 0 ? 0.345 : 0.14;
      const z = -0.15 + Math.abs(col - 1) * 0.032;

      const card = new SpatialSolidMenuCard(
        solid,
        this.getSolidCompletedCount(solid.id),
        () => this.selectSolid(solid.id),
        this.maxAnisotropy
      );
      card.setBasePosition(x, y, z);
      card.group.rotation.y = -(col - 1) * 0.13;
      this.menuGroup.add(card.group);
      this.menuCards.push(card);
    });
  }

  private getSolidCompletedCount(solidId: SolidId): number {
    const nets = NETS_BY_SOLID[solidId];
    return nets.filter((n) => this.progress[n.id]?.completed).length;
  }

  private updateMenuCardCounts() {
    SOLIDS_CATALOG.forEach((solid, idx) => {
      const card = this.menuCards[idx];
      if (card) card.setCompletedCount(this.getSolidCompletedCount(solid.id));
    });
  }

  // ---------------------------------------------------------------------------
  // Navigation & Workflow Actions
  // ---------------------------------------------------------------------------

  public goToMainMenu() {
    soundEngine.playTap();
    this.isAutoPlaying = false;
    this.isAutoRotating = false;
    this.disposeActiveNet();
    this.disposeTrayTiles();

    this.screen = 'menu';
    this.activeSolidId = null;
    this.activeNetIndex = null;
    this.step = 'select';
    this.prediction = null;
    this.foldProgress = 0;

    this.menuGroup.visible = true;
    this.exploreGroup.visible = false;
    this.classroom.contactShadow.visible = false;
    this.updateMenuCardCounts();

    this.applyViewportSafeFraming(true);
    this.emitState();
  }

  public selectSolid(solidId: SolidId) {
    soundEngine.playTap();
    this.screen = 'explore';
    this.activeSolidId = solidId;
    this.menuGroup.visible = false;
    this.exploreGroup.visible = true;
    this.classroom.contactShadow.visible = true;

    // Reset stage scale cleanly when entering a solid
    this.targetScaleFactor = 1.0;
    this.scaleFactor = 1.0;
    this.stagePivot.scale.setScalar(1.0);
    this.classroom.contactShadow.scale.setScalar(1.0);
    this.isAutoRotating = false;

    this.buildTrayForSolid(solidId);
    this.selectNet(0, false);

    this.applyViewportSafeFraming(true);
    this.emitState();
  }

  public selectNet(netIndex: number, playSound = true) {
    if (!this.activeSolidId) return;
    if (playSound) soundEngine.playTap();

    // Completely dispose previous net before instantiating new one on demand
    this.disposeActiveNet();
    this.activeNetIndex = netIndex;
    this.step = 'predict';
    this.prediction = null;
    this.foldProgress = 0;
    this.autoFoldElapsed = 0;
    this.lastEmittedFoldPct = 0;
    this.isAutoPlaying = false;
    this.feedbackTriggeredForCurrentNet = false;

    this.activeNet = createFoldingNet(this.activeSolidId, netIndex);
    this.activeNet.setFold(0);
    this.activeNet.setShowDiagnostics(false);
    this.stagePivot.rotation.y = 0;
    this.stagePivot.add(this.activeNet.root);

    this.foldSlider.setValue(0, true);
    this.syncSpatialPanels();
    this.refreshTrayVisuals();
    this.emitState();
  }

  public makePrediction(choice: 'valid' | 'invalid') {
    if (!this.activeNet) return;
    soundEngine.playTap();
    this.prediction = choice;
    this.step = 'fold';
    this.foldProgress = 0;
    this.autoFoldElapsed = 0;
    this.lastEmittedFoldPct = 0;
    this.isAutoPlaying = false;
    this.feedbackTriggeredForCurrentNet = false;
    this.activeNet.setFold(0);
    this.activeNet.setShowDiagnostics(false);
    this.foldSlider.setValue(0, true);

    this.syncSpatialPanels();
    this.emitState();
  }

  public toggleAutoFold() {
    if (!this.activeNet || this.step === 'predict') return;
    soundEngine.playTap();
    if (this.foldProgress >= 0.995) {
      this.replayAutoFold();
      return;
    }
    this.isAutoPlaying = !this.isAutoPlaying;
    if (this.isAutoPlaying) {
      this.autoFoldElapsed = this.foldProgress * AUTO_FOLD_DURATION_SEC;
    }
    this.syncSpatialPanels();
    this.emitState();
  }

  public replayAutoFold() {
    if (!this.activeNet || this.step === 'predict') return;
    soundEngine.playTap();
    this.foldProgress = 0;
    this.autoFoldElapsed = 0;
    this.lastEmittedFoldPct = 0;
    this.isAutoPlaying = true;
    this.feedbackTriggeredForCurrentNet = false;
    this.step = 'fold';
    this.activeNet.setFold(0);
    this.activeNet.setShowDiagnostics(false);
    this.foldSlider.setValue(0, true);
    this.syncSpatialPanels();
    this.emitState();
  }

  public setManualFold(t: number) {
    if (!this.activeNet || this.step === 'predict') return;
    const clamped = THREE.MathUtils.clamp(t, 0, 1);
    this.isAutoPlaying = false;
    this.foldProgress = clamped;
    this.autoFoldElapsed = clamped * AUTO_FOLD_DURATION_SEC;
    this.activeNet.setFold(clamped);
    this.foldSlider.setValue(clamped);

    if (clamped >= 0.99) {
      this.handleFoldCompleted();
    } else if (clamped < 0.90) {
      this.activeNet.setShowDiagnostics(false);
      if (this.step === 'feedback') {
        this.step = 'fold';
        this.feedbackTriggeredForCurrentNet = false;
        this.syncSpatialPanels();
      }
    }
    this.emitState();
  }

  /**
   * Applies scaling strictly to the center 3D net stage (within safe desk bounds)
   * so spatial panels, menu cards, and the 4-net tray NEVER clip or shift off-screen.
   */
  public adjustScale(delta: number) {
    soundEngine.playTap();
    this.targetScaleFactor = THREE.MathUtils.clamp(
      this.targetScaleFactor + delta,
      MIN_STAGE_SCALE,
      MAX_STAGE_SCALE
    );
    this.scaleFactor = this.targetScaleFactor;
    this.stagePivot.scale.setScalar(this.targetScaleFactor);
    this.classroom.contactShadow.scale.setScalar(this.targetScaleFactor);
    this.emitState();
  }

  public toggleAutoRotate() {
    soundEngine.playTap();
    this.isAutoRotating = !this.isAutoRotating;
    this.syncSpatialPanels();
    this.emitState();
  }

  public resetViewAndFold() {
    soundEngine.playTap();
    this.targetScaleFactor = 1.0;
    this.scaleFactor = 1.0;
    this.stagePivot.scale.setScalar(1.0);
    this.classroom.contactShadow.scale.setScalar(1.0);
    this.isAutoRotating = false;
    this.isAutoPlaying = false;
    this.stagePivot.rotation.y = 0;
    if (this.activeNet) {
      this.foldProgress = 0;
      this.autoFoldElapsed = 0;
      this.lastEmittedFoldPct = 0;
      this.feedbackTriggeredForCurrentNet = false;
      this.activeNet.setFold(0);
      this.activeNet.setShowDiagnostics(false);
      this.foldSlider.setValue(0, true);
      if (this.step === 'feedback') this.step = 'fold';
    }
    this.applyViewportSafeFraming(true);
    this.syncSpatialPanels();
    this.emitState();
  }

  public nextNet() {
    if (!this.activeSolidId) return;
    const count = NETS_BY_SOLID[this.activeSolidId].length;
    const nextIdx = ((this.activeNetIndex ?? -1) + 1) % count;
    this.selectNet(nextIdx, true);
  }

  public toggleMute() {
    soundEngine.setMuted(!soundEngine.isMuted());
    if (!soundEngine.isMuted()) soundEngine.playTap();
    this.emitState();
  }

  public clearXRNotice() {
    this.xrStatusNotice = null;
    this.emitState();
  }

  private handleFoldCompleted() {
    if (!this.activeNet || this.feedbackTriggeredForCurrentNet) return;
    this.feedbackTriggeredForCurrentNet = true;
    this.step = 'feedback';
    this.isAutoPlaying = false;
    this.foldProgress = 1;
    this.lastEmittedFoldPct = 100;
    this.activeNet.setFold(1);
    this.foldSlider.setValue(1, true);

    const isValid = this.activeNet.meta.isValid;
    const predictedCorrectly =
      (this.prediction === 'valid' && isValid) ||
      (this.prediction === 'invalid' && !isValid);

    if (isValid) {
      soundEngine.playSuccessChime();
    } else {
      soundEngine.playInvalidTone();
      this.activeNet.setShowDiagnostics(true);
    }

    this.progress[this.activeNet.meta.id] = {
      completed: true,
      predictedCorrectly,
    };
    this.saveProgress();
    this.refreshTrayVisuals();
    this.syncSpatialPanels();
    this.emitState();
  }

  // ---------------------------------------------------------------------------
  // 4-Net Desk Tray Tiles (2 Valid + 2 Invalid per active solid, on demand)
  // ---------------------------------------------------------------------------

  private buildTrayForSolid(solidId: SolidId) {
    this.disposeTrayTiles();
    const nets = NETS_BY_SOLID[solidId];
    const spacing = 0.142;
    const tileSize = 0.125;
    const halfOffset = (nets.length - 1) / 2;

    nets.forEach((netMeta, i) => {
      const group = new THREE.Group();
      const x = (i - halfOffset) * spacing;
      const baseY = 0.036;
      group.position.set(x, baseY, 0.225);
      group.rotation.x = -Math.PI * 0.36;

      const canvas = drawNetThumbnailCanvas(solidId, i, {
        selected: i === this.activeNetIndex,
        completed: Boolean(this.progress[netMeta.id]?.completed),
        isValid: netMeta.isValid,
        label: netMeta.label,
      });

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = this.maxAnisotropy;

      const geo = new THREE.PlaneGeometry(tileSize, tileSize);
      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        side: THREE.DoubleSide,
      });
      const hitMesh = new THREE.Mesh(geo, mat);
      group.add(hitMesh);

      const interactive: SpatialInteractive = {
        hitMesh,
        group,
        onClick: () => this.selectNet(i, true),
        setHovered: (hovered: boolean) => {
          group.position.y = baseY + (hovered ? 0.012 : 0);
        },
        dispose: () => {
          geo.dispose();
          mat.dispose();
          texture.dispose();
        },
      };
      hitMesh.userData.spatialInteractive = interactive;

      this.trayGroup.add(group);
      this.trayTiles.push({ index: i, group, hitMesh, texture, geo, mat, baseY, interactive });
    });
  }

  private refreshTrayVisuals() {
    if (!this.activeSolidId) return;
    const nets = NETS_BY_SOLID[this.activeSolidId];
    for (const tile of this.trayTiles) {
      const netMeta = nets[tile.index];
      const canvas = drawNetThumbnailCanvas(this.activeSolidId, tile.index, {
        selected: tile.index === this.activeNetIndex,
        completed: Boolean(this.progress[netMeta.id]?.completed),
        isValid: netMeta.isValid,
        label: netMeta.label,
      });
      tile.texture.image = canvas;
      tile.texture.needsUpdate = true;
    }
  }

  private disposeTrayTiles() {
    for (const tile of this.trayTiles) {
      this.trayGroup.remove(tile.group);
      tile.interactive.dispose();
    }
    this.trayTiles = [];
  }

  private disposeActiveNet() {
    if (!this.activeNet) return;
    this.stagePivot.remove(this.activeNet.root);
    this.activeNet.dispose();
    this.activeNet = null;
  }

  private syncSpatialPanels() {
    if (!this.activeSolidId || !this.activeNet) return;
    const solidMeta = getSolidMeta(this.activeSolidId);
    const netMeta = this.activeNet.meta;

    const showPredict = this.step === 'predict';
    this.predictPanelGroup.visible = showPredict;
    this.foldPanelGroup.visible = !showPredict;

    this.btnAutoFold.updateStyle({
      label: this.isAutoPlaying ? '❚❚ Παύση' : '▶ Αυτόματη Αργή Δίπλωση',
      bgColor: this.isAutoPlaying ? '#1E40AF' : '#2563EB',
    });

    this.btnRotate.updateStyle({
      bgColor: this.isAutoRotating ? '#DBEAFE' : '#FFFFFF',
      textColor: this.isAutoRotating ? '#1D4ED8' : '#0F172A',
      borderColor: this.isAutoRotating ? '#3B82F6' : '#CBD5E1',
    });

    if (this.step === 'predict') {
      this.statusBanner.setContent({
        kicker: `${solidMeta.name} · ${netMeta.label}`,
        title: 'Θα φτιάξει κλειστό στερεό;',
        subtitle: 'Κοίταξε καλά το ανάπτυγμα και κάνε την πρόβλεψή σου!',
        tone: 'neutral',
      });
    } else if (this.step === 'fold') {
      const predText =
        this.prediction === 'valid'
          ? 'Πρόβλεψη: Φτιάχνει το στερεό'
          : 'Πρόβλεψη: Δεν το φτιάχνει';
      this.statusBanner.setContent({
        kicker: `${solidMeta.name} · ${netMeta.label} · ${predText}`,
        title: 'Δίπλωσε το ανάπτυγμα!',
        subtitle: 'Πάτησε «Αυτόματη Αργή Δίπλωση» ή σύρε το «Δίπλωσε μόνος σου».',
        tone: 'neutral',
      });
    } else {
      const isValid = netMeta.isValid;
      const matched =
        (this.prediction === 'valid' && isValid) ||
        (this.prediction === 'invalid' && !isValid);

      if (isValid) {
        this.statusBanner.setContent({
          kicker: matched
            ? '✓ Η πρόβλεψή σου ήταν σωστή!'
            : 'Έκλεισε τελικά! Πολύ καλή δοκιμή!',
          title: 'Μπράβο! Έκλεισε σωστά!',
          subtitle: netMeta.reasonGreek,
          tone: 'success',
        });
      } else {
        this.statusBanner.setContent({
          kicker: matched
            ? '✓ Σωστή πρόβλεψη! Το εντόπισες!'
            : 'Κοίταξε τα κόκκινα σημεία!',
          title: 'Δεν έκλεισε! Γύρισε γύρω-γύρω για να δεις γιατί.',
          subtitle: netMeta.reasonGreek,
          tone: 'warning',
        });
      }
    }
  }

  private redrawAllSpatialTextures() {
    this.menuBanner.setContent({
      kicker: 'Διαδραστικό Εργαστήριο Γεωμετρίας',
      title: 'Αναπτύγματα Στερεών',
      subtitle: 'Διάλεξε ένα από τα 6 στερεά για να εξερευνήσεις τα 4 αναπτύγματά του!',
      tone: 'neutral',
    });
    this.menuCards.forEach((c) => c.redraw());
    this.btnPredictValid.redraw();
    this.btnPredictInvalid.redraw();
    this.btnAutoFold.redraw();
    this.btnReplay.redraw();
    this.foldSlider.redraw();
    this.btnZoomIn.redraw();
    this.btnZoomOut.redraw();
    this.btnRotate.redraw();
    this.btnReset.redraw();
    this.btnNextNet.redraw();
    this.btnMainMenu.redraw();
    this.refreshTrayVisuals();
    this.syncSpatialPanels();
  }

  // ---------------------------------------------------------------------------
  // WebXR Setup: Meta Quest 3 Mixed Reality (AR) + VR + Hand Tracking + Controllers
  // ---------------------------------------------------------------------------

  private async checkXRSupport() {
    const xr = navigator.xr;
    if (!xr || typeof xr.isSessionSupported !== 'function') {
      this.xrSupport = { ar: false, vr: false };
      this.emitState();
      return;
    }
    try {
      const [ar, vr] = await Promise.all([
        xr.isSessionSupported('immersive-ar').catch(() => false),
        xr.isSessionSupported('immersive-vr').catch(() => false),
      ]);
      this.xrSupport = { ar, vr };
      this.emitState();
    } catch {
      this.xrSupport = { ar: false, vr: false };
      this.emitState();
    }
  }

  public async toggleXRMode(mode: 'immersive-ar' | 'immersive-vr') {
    soundEngine.playTap();
    if (this.currentXRSession) {
      await this.currentXRSession.end().catch(() => {});
      return;
    }

    const xr = navigator.xr;
    if (!xr) {
      this.xrStatusNotice =
        'Για λειτουργία AR/VR άνοιξε την εφαρμογή από το Meta Quest Browser.';
      this.emitState();
      return;
    }

    const supported = await xr.isSessionSupported(mode).catch(() => false);
    if (!supported) {
      this.xrStatusNotice =
        mode === 'immersive-ar'
          ? 'Η λειτουργία AR Passthrough απαιτεί συσκευή όπως το Meta Quest 3.'
          : 'Η λειτουργία VR απαιτεί συνδεδεμένο headset WebXR.';
      this.emitState();
      return;
    }

    try {
      const session = await xr.requestSession(mode, {
        optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking', 'hit-test'],
      });
      this.currentXRSession = session;
      this.xrMode = mode;
      this.xrStatusNotice = null;

      session.addEventListener('end', () => {
        this.currentXRSession = null;
        this.xrMode = 'inline';
        this.applyEnvironmentForMode('inline');
        this.applyViewportSafeFraming(true);
        this.emitState();
      });

      this.renderer.xr.setReferenceSpaceType('local-floor');
      await this.renderer.xr.setSession(session);
      this.applyEnvironmentForMode(mode);
      this.emitState();
    } catch {
      this.xrStatusNotice = 'Δεν ήταν δυνατή η εκκίνηση της συνεδρίας WebXR.';
      this.emitState();
    }
  }

  private applyEnvironmentForMode(mode: XRSessionModeType) {
    const isAR = mode === 'immersive-ar';
    this.classroom.setARMode(isAR);

    if (isAR) {
      this.scene.background = null;
      this.renderer.setClearColor(0x000000, 0);
      this.deskAnchor.position.set(0, 0.74, -0.52);
    } else if (mode === 'immersive-vr') {
      this.scene.background = new THREE.Color(SKY_BG_COLOR);
      this.renderer.setClearColor(SKY_BG_COLOR, 1);
      this.deskAnchor.position.set(0, 0.74, -0.52);
    } else {
      this.scene.background = new THREE.Color(SKY_BG_COLOR);
      this.renderer.setClearColor(SKY_BG_COLOR, 1);
      this.deskAnchor.position.set(0, 0, 0);
    }
  }

  private setupWebXRInputs() {
    const controllerModelFactory = new XRControllerModelFactory();
    const handModelFactory = new XRHandModelFactory();

    const rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -2.0),
    ]);
    const rayMat = new THREE.LineBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.75,
    });

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      const rayLine = new THREE.Line(rayGeo, rayMat);
      controller.add(rayLine);
      controller.addEventListener('selectstart', () => this.onXRSelectStart(controller));
      controller.addEventListener('selectend', () => this.onXRSelectEnd(controller));
      this.scene.add(controller);
      this.xrControllers.push(controller);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(controllerModelFactory.createControllerModel(grip));
      this.scene.add(grip);

      const hand = this.renderer.xr.getHand(i);
      hand.add(handModelFactory.createHandModel(hand, 'mesh'));
      hand.addEventListener('pinchstart', () => this.onHandPinchChange());
      hand.addEventListener('pinchend', () => this.onHandPinchChange());
      this.scene.add(hand);
      this.xrHands.push(hand);
    }
  }

  private getInteractableHitMeshes(): THREE.Object3D[] {
    const meshes: THREE.Object3D[] = [];
    if (this.screen === 'menu') {
      for (const c of this.menuCards) meshes.push(c.hitMesh);
    } else {
      for (const t of this.trayTiles) meshes.push(t.hitMesh);
      if (this.predictPanelGroup.visible) {
        meshes.push(this.btnPredictValid.hitMesh, this.btnPredictInvalid.hitMesh);
      }
      if (this.foldPanelGroup.visible) {
        meshes.push(this.btnAutoFold.hitMesh, this.btnReplay.hitMesh, this.foldSlider.hitMesh);
      }
      meshes.push(
        this.btnZoomIn.hitMesh,
        this.btnZoomOut.hitMesh,
        this.btnRotate.hitMesh,
        this.btnReset.hitMesh,
        this.btnNextNet.hitMesh,
        this.btnMainMenu.hitMesh
      );
    }
    return meshes;
  }

  private raycastFromController(controller: THREE.Object3D) {
    _tempMatrix.identity().extractRotation(controller.matrixWorld);
    _rayOrigin.setFromMatrixPosition(controller.matrixWorld);
    _rayDir.set(0, 0, -1).applyMatrix4(_tempMatrix).normalize();
    this.raycaster.set(_rayOrigin, _rayDir);
    return this.raycaster.intersectObjects(this.getInteractableHitMeshes(), false);
  }

  private onXRSelectStart(controller: THREE.Object3D) {
    const hits = this.raycastFromController(controller);
    if (hits.length === 0) return;
    const hit = hits[0];
    const item = hit.object.userData.spatialInteractive as SpatialInteractive | undefined;
    if (!item) return;

    if (item.isSlider && item instanceof SpatialSlider) {
      this.activeXRSliderController = controller;
      this.updateSliderFromWorldHit(item, hit.point);
    } else if (item.onClick) {
      item.onClick();
    }
  }

  private onXRSelectEnd(controller: THREE.Object3D) {
    if (this.activeXRSliderController === controller) {
      this.activeXRSliderController = null;
    }
  }

  private onHandPinchChange() {
    if (this.xrHands.length < 2) return;
    const h0 = this.xrHands[0] as unknown as { joints?: Record<string, THREE.Object3D> };
    const h1 = this.xrHands[1] as unknown as { joints?: Record<string, THREE.Object3D> };
    const tip0 = h0.joints?.['index-finger-tip'];
    const thumb0 = h0.joints?.['thumb-tip'];
    const tip1 = h1.joints?.['index-finger-tip'];
    const thumb1 = h1.joints?.['thumb-tip'];

    const pinch0 = Boolean(tip0 && thumb0 && tip0.position.distanceTo(thumb0.position) < 0.032);
    const pinch1 = Boolean(tip1 && thumb1 && tip1.position.distanceTo(thumb1.position) < 0.032);

    if (pinch0 && pinch1 && tip0 && tip1) {
      tip0.getWorldPosition(_handPos0);
      tip1.getWorldPosition(_handPos1);
      this.pinchScalingActive = true;
      this.pinchStartDist = Math.max(0.05, _handPos0.distanceTo(_handPos1));
      this.pinchStartScale = this.targetScaleFactor;
    } else {
      this.pinchScalingActive = false;
    }
  }

  private updateXRInteractions() {
    if (!this.renderer.xr.isPresenting) return;

    if (this.pinchScalingActive && this.xrHands.length >= 2) {
      const h0 = this.xrHands[0] as unknown as { joints?: Record<string, THREE.Object3D> };
      const h1 = this.xrHands[1] as unknown as { joints?: Record<string, THREE.Object3D> };
      const tip0 = h0.joints?.['index-finger-tip'];
      const tip1 = h1.joints?.['index-finger-tip'];
      if (tip0 && tip1) {
        tip0.getWorldPosition(_handPos0);
        tip1.getWorldPosition(_handPos1);
        const dist = _handPos0.distanceTo(_handPos1);
        const ratio = dist / this.pinchStartDist;
        this.targetScaleFactor = THREE.MathUtils.clamp(
          this.pinchStartScale * ratio,
          MIN_STAGE_SCALE,
          MAX_STAGE_SCALE
        );
        this.scaleFactor = this.targetScaleFactor;
        this.stagePivot.scale.setScalar(this.targetScaleFactor);
        this.classroom.contactShadow.scale.setScalar(this.targetScaleFactor);
      }
    }

    if (this.activeXRSliderController) {
      const hits = this.raycastFromController(this.activeXRSliderController);
      const sliderHit = hits.find((h) => h.object === this.foldSlider.hitMesh);
      if (sliderHit) {
        this.updateSliderFromWorldHit(this.foldSlider, sliderHit.point);
      }
    }
  }

  private updateSliderFromWorldHit(slider: SpatialSlider, worldPoint: THREE.Vector3) {
    _localPoint.copy(worldPoint);
    slider.hitMesh.worldToLocal(_localPoint);
    const halfW = slider.getWidth() * 0.44;
    const norm = THREE.MathUtils.clamp((_localPoint.x + halfW) / (2 * halfW), 0, 1);
    slider.onSliderDrag(norm);
  }

  // ---------------------------------------------------------------------------
  // Desktop / Tablet Pointer Events
  // ---------------------------------------------------------------------------

  private updatePointerFromEvent(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private onPointerDown = (e: PointerEvent) => {
    if (this.renderer.xr.isPresenting) return;
    this.updatePointerFromEvent(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.getInteractableHitMeshes(), false);
    if (hits.length === 0) return;

    const hit = hits[0];
    const item = hit.object.userData.spatialInteractive as SpatialInteractive | undefined;
    if (!item) return;

    if (item.isSlider && item instanceof SpatialSlider) {
      this.draggingSlider = item;
      this.controls.enabled = false;
      this.updateSliderFromWorldHit(item, hit.point);
    } else if (item.onClick) {
      item.onClick();
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    if (this.renderer.xr.isPresenting) return;
    this.updatePointerFromEvent(e);

    if (this.draggingSlider) {
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObject(this.draggingSlider.hitMesh, false);
      if (hits.length > 0) {
        this.updateSliderFromWorldHit(this.draggingSlider, hits[0].point);
      }
      return;
    }

    // Throttle hover raycasts to 20Hz
    const now = performance.now();
    if (now - this.lastHoverRaycastTime < 50) return;
    this.lastHoverRaycastTime = now;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.getInteractableHitMeshes(), false);
    const nextHover =
      hits.length > 0
        ? ((hits[0].object.userData.spatialInteractive as SpatialInteractive | undefined) ?? null)
        : null;

    if (this.hoveredItem !== nextHover) {
      if (this.hoveredItem) this.hoveredItem.setHovered(false);
      this.hoveredItem = nextHover;
      if (this.hoveredItem) this.hoveredItem.setHovered(true);
      this.renderer.domElement.style.cursor = nextHover ? 'pointer' : 'grab';
    }
  };

  private onPointerUp = () => {
    if (this.draggingSlider) {
      this.draggingSlider = null;
      this.controls.enabled = true;
    }
  };

  private onResize = () => {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.applyViewportSafeFraming(false);
  };

  private onContextLost = (e: Event) => {
    e.preventDefault();
  };

  private onContextRestored = () => {
    this.redrawAllSpatialTextures();
  };

  private bindEvents() {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  // ---------------------------------------------------------------------------
  // High-FPS Render Loop (throttled UI sync, zero per-frame allocations)
  // ---------------------------------------------------------------------------

  private startLoop() {
    const stepFrame = () => {
      if (this.disposed) return;
      const dt = Math.min(this.clock.getDelta(), 0.05);

      // Spin lightweight Lambert 3D previews ONLY while on Main Menu
      if (this.screen === 'menu') {
        for (let i = 0; i < this.menuCards.length; i++) {
          this.menuCards[i].tickPreview(dt);
        }
      }

      // Smooth 2.5-second auto-fold animation
      if (this.isAutoPlaying && this.activeNet) {
        this.autoFoldElapsed += dt;
        const rawT = Math.min(1, this.autoFoldElapsed / AUTO_FOLD_DURATION_SEC);
        const eased =
          rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
        this.foldProgress = eased;
        this.activeNet.setFold(eased);
        this.foldSlider.setValue(eased);

        if (rawT >= 1) {
          this.handleFoldCompleted();
        } else {
          // Throttle React UI updates (~15Hz) so 3D rendering stays locked at 60fps
          const pct = Math.round(eased * 100);
          if (Math.abs(pct - this.lastEmittedFoldPct) >= 4) {
            this.lastEmittedFoldPct = pct;
            this.emitState();
          }
        }
      }

      if (this.isAutoRotating && this.screen === 'explore') {
        this.stagePivot.rotation.y += dt * 0.65;
      }

      if (!this.renderer.xr.isPresenting) {
        this.controls.update();
      } else {
        this.updateXRInteractions();
      }

      this.renderer.render(this.scene, this.camera);
    };

    if (this.isSoftwareGl) {
      const afterDraw = (cb: () => void) => {
        if (this.disposed) return;
        const gl = this.renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          const poll = () => {
            if (this.disposed) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
            if (status === gl.UNSIGNALED) {
              this.frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              this.frameId = window.setTimeout(cb, 80);
            }
          };
          this.frameId = window.setTimeout(poll, 5);
        } else {
          this.frameId = window.setTimeout(cb, 90);
        }
      };

      const softTick = () => {
        if (this.disposed) return;
        stepFrame();
        afterDraw(softTick);
      };
      softTick();
    } else {
      this.renderer.setAnimationLoop(stepFrame);
    }
  }

  // ---------------------------------------------------------------------------
  // Persistence & Cleanup
  // ---------------------------------------------------------------------------

  private loadProgress(): Record<string, NetProgressRecord> {
    try {
      const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  private saveProgress() {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(this.progress));
    } catch {
      // Ignore storage quota errors
    }
  }

  private emitState() {
    this.onStateChange({
      screen: this.screen,
      activeSolidId: this.activeSolidId,
      activeNetIndex: this.activeNetIndex,
      step: this.step,
      prediction: this.prediction,
      foldProgress: this.foldProgress,
      isAutoPlaying: this.isAutoPlaying,
      isAutoRotating: this.isAutoRotating,
      scaleFactor: this.scaleFactor,
      xrMode: this.xrMode,
      xrSupport: this.xrSupport,
      xrStatusNotice: this.xrStatusNotice,
      progress: { ...this.progress },
      soundMuted: soundEngine.isMuted(),
    });
  }

  public dispose() {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.disposeActiveNet();
    this.disposeTrayTiles();
    this.menuBanner.dispose();
    this.menuCards.forEach((c) => c.dispose());
    this.statusBanner.dispose();
    this.btnPredictValid.dispose();
    this.btnPredictInvalid.dispose();
    this.btnAutoFold.dispose();
    this.btnReplay.dispose();
    this.foldSlider.dispose();
    this.btnZoomIn.dispose();
    this.btnZoomOut.dispose();
    this.btnRotate.dispose();
    this.btnReset.dispose();
    this.btnNextNet.dispose();
    this.btnMainMenu.dispose();
    this.classroom.dispose();
    this.controls.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
